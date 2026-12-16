import type { Runnable, RunnableConfig } from '@langchain/core/runnables';
import type { BaseMessageLike } from '@langchain/core/messages';
import { buildRagAnswerMessages } from '../prompts/rag-answer.prompt';
import type { ChatGraphStateType } from '../chat-graph.state';
import { RagAnswerLlmSchema, type RagAnswerLlm } from '../schemas/rag-answer.schema';

/**
 * Builds the LangGraph node that generates the final RAG answer from the
 * retrieved context.
 *
 * @param ragAnswerRunnable - Structured-output runnable (built elsewhere
 *   from `chatModel.withStructuredOutput(RagAnswerLlmSchema, ...)`) that
 *   turns RAG-answer messages into a `RagAnswerLlm`.
 * @returns A LangGraph node function resolving to the generated answer.
 *   Unlike `classify`, a failure here is deliberately left to propagate —
 *   both a rejected call and a structurally-invalid result: there is no
 *   narrower fallback than "answering failed", so the caller streaming the
 *   graph is the right place to turn it into an SSE error chunk, matching
 *   the retired BAML-era behavior. `withStructuredOutput`'s streaming path
 *   does not itself run `RagAnswerLlmSchema` as a runtime validator (it
 *   parses the model's raw JSON text and hands it back as-is), so this
 *   node re-validates before trusting the result — otherwise a
 *   misbehaving model/gateway could hand unvalidated content (e.g. a
 *   disallowed URL scheme) straight to the SSE stream.
 */
export function createGenerateNode(
  ragAnswerRunnable: Runnable<BaseMessageLike[], RagAnswerLlm>,
) {
  return async (
    state: ChatGraphStateType,
    config?: RunnableConfig,
  ): Promise<Partial<ChatGraphStateType>> => {
    const messages = buildRagAnswerMessages(state);
    const rawAnswer = await ragAnswerRunnable.invoke(messages, config);
    const parseResult = RagAnswerLlmSchema.safeParse(rawAnswer);
    if (!parseResult.success) {
      // `.issues` never carries the invalid value itself (just path/
      // expected-shape metadata), keeping this in line with the
      // data-minimization discipline the `classify` node follows.
      throw new Error(
        `RAG answer failed schema validation: ${JSON.stringify(parseResult.error.issues)}`,
      );
    }
    return { answer: parseResult.data };
  };
}
