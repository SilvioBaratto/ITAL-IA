import { Inject, Injectable, Logger } from '@nestjs/common';
import { StateGraph, START, END } from '@langchain/langgraph';
import type { ChatOpenAI } from '@langchain/openai';
import { CHAT_MODEL } from '../../llm/llm.tokens';
import { QdrantService } from '../../qdrant/qdrant.service';
import { ChatGraphState } from './chat-graph.state';
import { QueryClassificationSchema } from './schemas/query-classification.schema';
import { RagAnswerLlmSchema, type RagAnswerLlm } from './schemas/rag-answer.schema';
import { createClassifyNode } from './nodes/classify.node';
import {
  createRetrieveNode,
  createRetrieveRelaxedNode,
  shouldRelax,
} from './nodes/retrieve.node';
import { createGenerateNode } from './nodes/generate.node';
import { RagAnswerStreamAssembler } from './rag-answer-stream.assembler';

/**
 * Inputs for one chat turn, carrying everything the graph's nodes need to
 * seed the fields of {@link import('./chat-graph.state').ChatGraphStateType}
 * that aren't produced by a node (classification, retrieval, the answer).
 */
export interface ChatGraphInput {
  question: string;
  regionSlug: string;
  regionDisplay: string;
  requestDatetime: string;
  conversationHistory: string[];
  userLocation: string | null;
  requestComune: string | null;
}

/**
 * One unit of output from {@link ChatGraphService.stream}: a growing prefix
 * of the answer's `text` field, a non-text field the instant its value
 * closes, or the fully parsed answer once the graph run completes.
 */
export type ChatGraphEvent =
  | { kind: 'text'; text: string }
  | { kind: 'field'; field: string; value: unknown }
  | { kind: 'answer'; answer: RagAnswerLlm };

/**
 * Assembles and drives the chat LangGraph — classify, then retrieve (with a
 * relaxed-retrieval retry when the filtered search starves), then generate —
 * surfacing the `generate` node's structured answer as it streams.
 *
 * The graph is compiled once in the constructor and reused by every call to
 * {@link stream}: it carries no checkpointer and no state of its own between
 * calls, so the compiled instance is safe to share across concurrent
 * requests. `stream()` keeps it that way by creating its own
 * `RagAnswerStreamAssembler` local to each call rather than on `this` — the
 * assembler is the one piece of per-request mutable state in this pipeline,
 * and sharing it across calls would let one request's partially-assembled
 * text leak into another's output.
 */
@Injectable()
export class ChatGraphService {
  private readonly logger = new Logger(ChatGraphService.name);
  private readonly graph: ReturnType<typeof ChatGraphService.buildGraph>;

  constructor(
    @Inject(CHAT_MODEL) chatModel: ChatOpenAI,
    qdrant: QdrantService,
  ) {
    this.graph = ChatGraphService.buildGraph(chatModel, qdrant, this.logger);
  }

  /**
   * Builds and compiles the chat graph: classify, then retrieve (with a
   * relaxed-retrieval retry on the conditional edge), then generate. `static`
   * so its return type can name {@link graph}'s field type without the
   * whole builder chain's inferred type being duplicated there by hand.
   */
  private static buildGraph(chatModel: ChatOpenAI, qdrant: QdrantService, logger: Logger) {
    const classifierRunnable = chatModel.withStructuredOutput(QueryClassificationSchema, {
      name: 'query_classification',
      method: 'jsonSchema',
      strict: true,
    });
    const ragAnswerRunnable = chatModel.withStructuredOutput(RagAnswerLlmSchema, {
      name: 'rich_chat_response',
      method: 'jsonSchema',
      strict: true,
    });

    return new StateGraph(ChatGraphState)
      .addNode('classify', createClassifyNode(classifierRunnable, logger))
      .addNode('retrieve', createRetrieveNode(qdrant))
      .addNode('retrieve_relaxed', createRetrieveRelaxedNode(qdrant))
      .addNode('generate', createGenerateNode(ragAnswerRunnable))
      .addEdge(START, 'classify')
      .addEdge('classify', 'retrieve')
      .addConditionalEdges('retrieve', shouldRelax)
      .addEdge('retrieve_relaxed', 'generate')
      .addEdge('generate', END)
      .compile();
  }

  /**
   * Runs one chat turn through the graph, yielding `text`/`field` events as
   * the `generate` node's structured answer streams token-by-token, then a
   * single trailing `answer` event with the fully parsed result.
   *
   * @param input - The question and surrounding context to seed the graph's
   *   state with.
   * @param signal - Optional abort signal threaded into the graph run (and
   *   the underlying LLM call), so a client disconnect stops the in-flight
   *   request instead of this generator running to completion unobserved.
   * @returns An async generator of {@link ChatGraphEvent}s for this turn.
   */
  async *stream(input: ChatGraphInput, signal?: AbortSignal): AsyncGenerator<ChatGraphEvent> {
    // Scoped to this call, never a field on `this` — see the class doc for
    // why that is what keeps concurrent requests from cross-contaminating.
    const assembler = new RagAnswerStreamAssembler();

    const graphStream = await this.graph.stream(input, {
      streamMode: ['messages', 'updates'],
      signal,
    });

    for await (const streamEvent of graphStream) {
      if (streamEvent[0] === 'messages') {
        const [chunk, metadata] = streamEvent[1];
        if (metadata.langgraph_node !== 'generate') {
          continue;
        }
        yield* assembler.push(chunk.text);
      } else if (streamEvent[1].generate?.answer) {
        yield { kind: 'answer', answer: streamEvent[1].generate.answer };
      }
    }
  }
}
