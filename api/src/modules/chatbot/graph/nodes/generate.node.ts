import type { Runnable, RunnableConfig } from '@langchain/core/runnables';
import type { BaseMessageLike } from '@langchain/core/messages';
import { buildRagAnswerMessages } from '../prompts/rag-answer.prompt';
import type { ChatGraphStateType } from '../chat-graph.state';
import type { RagAnswerLlm } from '../schemas/rag-answer.schema';

/**
 * Builds the LangGraph node that generates the final RAG answer from the
 * retrieved context.
 *
 * @param ragAnswerRunnable - Structured-output runnable (built elsewhere
 *   from `chatModel.withStructuredOutput(RagAnswerLlmSchema, ...)`) that
 *   turns RAG-answer messages into a `RagAnswerLlm`.
 * @returns A LangGraph node function resolving to the generated answer.
 *   Unlike `classify`, a failure here is deliberately left to propagate:
 *   there is no narrower fallback than "answering failed", so the caller
 *   streaming the graph is the right place to turn it into an SSE error
 *   chunk, matching the retired BAML-era behavior.
 */
export function createGenerateNode(
  ragAnswerRunnable: Runnable<BaseMessageLike[], RagAnswerLlm>,
) {
  return async (
    state: ChatGraphStateType,
    config?: RunnableConfig,
  ): Promise<Partial<ChatGraphStateType>> => {
    const messages = buildRagAnswerMessages(state);
    const answer = await ragAnswerRunnable.invoke(messages, config);
    return { answer };
  };
}
