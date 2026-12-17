import { Inject, Injectable, Logger } from '@nestjs/common';
import { StateGraph, START, END } from '@langchain/langgraph';
import type { ChatOpenAI } from '@langchain/openai';
import { CHAT_MODEL } from '../../llm/llm.tokens';
import type { IQdrantService } from '../../qdrant/qdrant.interface';
import { QDRANT_SERVICE } from '../../qdrant/qdrant.tokens';
import { CHAT_GRAPH_NODES, ChatGraphState } from './chat-graph.state';
import { QueryClassificationSchema } from './schemas/query-classification.schema';
import { RagAnswerLlmSchema, type RagAnswerLlm } from './schemas/rag-answer.schema';
import { createClassifyNode } from './nodes/classify.node';
import { createRetrieveNode, createRetrieveRelaxedNode, shouldRelax } from './nodes/retrieve.node';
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
 * Shared `withStructuredOutput` options for both runnables. `method:
 * 'jsonSchema'` is load-bearing, not stylistic: it is the only method
 * confirmed to stream token-level text inside a LangGraph node — the
 * default risks resolving to function-calling internally, which does not.
 */
const STRUCTURED_OUTPUT_OPTIONS = { method: 'jsonSchema', strict: true } as const;

/**
 * Names passed to `withStructuredOutput`, shared with the test fakes that
 * route a scripted response by this same string, so production and tests
 * can't silently drift apart.
 */
export const STRUCTURED_OUTPUT_NAMES = {
  CLASSIFICATION: 'query_classification',
  RAG_ANSWER: 'rich_chat_response',
} as const;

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
    @Inject(QDRANT_SERVICE) qdrant: IQdrantService,
  ) {
    this.graph = ChatGraphService.buildGraph(chatModel, qdrant, this.logger);
  }

  /**
   * Builds and compiles the chat graph: classify, then retrieve (with a
   * relaxed-retrieval retry on the conditional edge), then generate. `static`
   * so its return type can name {@link graph}'s field type without the
   * whole builder chain's inferred type being duplicated there by hand.
   */
  private static buildGraph(chatModel: ChatOpenAI, qdrant: IQdrantService, logger: Logger) {
    const classifierRunnable = chatModel.withStructuredOutput(QueryClassificationSchema, {
      name: STRUCTURED_OUTPUT_NAMES.CLASSIFICATION,
      ...STRUCTURED_OUTPUT_OPTIONS,
    });
    const ragAnswerRunnable = chatModel.withStructuredOutput(RagAnswerLlmSchema, {
      name: STRUCTURED_OUTPUT_NAMES.RAG_ANSWER,
      ...STRUCTURED_OUTPUT_OPTIONS,
    });

    return new StateGraph(ChatGraphState)
      .addNode(CHAT_GRAPH_NODES.CLASSIFY, createClassifyNode(classifierRunnable, logger))
      .addNode(CHAT_GRAPH_NODES.RETRIEVE, createRetrieveNode(qdrant))
      .addNode(CHAT_GRAPH_NODES.RETRIEVE_RELAXED, createRetrieveRelaxedNode(qdrant))
      .addNode(CHAT_GRAPH_NODES.GENERATE, createGenerateNode(ragAnswerRunnable))
      .addEdge(START, CHAT_GRAPH_NODES.CLASSIFY)
      .addEdge(CHAT_GRAPH_NODES.CLASSIFY, CHAT_GRAPH_NODES.RETRIEVE)
      .addConditionalEdges(CHAT_GRAPH_NODES.RETRIEVE, shouldRelax)
      .addEdge(CHAT_GRAPH_NODES.RETRIEVE_RELAXED, CHAT_GRAPH_NODES.GENERATE)
      .addEdge(CHAT_GRAPH_NODES.GENERATE, END)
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
        if (metadata.langgraph_node !== CHAT_GRAPH_NODES.GENERATE) {
          continue;
        }
        yield* assembler.push(chunk.text);
      } else {
        const generateUpdate = streamEvent[1][CHAT_GRAPH_NODES.GENERATE];
        if (generateUpdate?.answer) {
          yield { kind: 'answer', answer: generateUpdate.answer };
        }
      }
    }
  }
}
