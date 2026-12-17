import { Annotation } from '@langchain/langgraph';
import type { IQdrantService } from '../../qdrant/qdrant.interface';
import { QueryClassification } from './schemas/query-classification.schema';
import { RagAnswerLlm } from './schemas/rag-answer.schema';

/**
 * A single retrieved-chunk result as returned by {@link IQdrantService.search}.
 * Derived from the method's own return type so the graph state can never
 * drift from the service it is fed by.
 */
export type RetrievedChunk = Awaited<ReturnType<IQdrantService['search']>>[number];

/**
 * Shared state threaded through every node of the chat LangGraph. Each field
 * is written wholesale by exactly one node (classification, retrieval,
 * answer generation, ...), so none of them need reducer/accumulation
 * semantics — last-write-wins is correct for all of them.
 */
export const ChatGraphState = Annotation.Root({
  question: Annotation<string>,
  regionSlug: Annotation<string>,
  regionDisplay: Annotation<string>,
  requestDatetime: Annotation<string>,
  conversationHistory: Annotation<string[]>,
  userLocation: Annotation<string | null>,
  requestComune: Annotation<string | null>,
  classification: Annotation<QueryClassification>,
  effectiveComune: Annotation<string | null>,
  chunks: Annotation<RetrievedChunk[]>,
  relaxed: Annotation<boolean>,
  answer: Annotation<RagAnswerLlm | null>,
});

export type ChatGraphStateType = typeof ChatGraphState.State;

/**
 * Names of the chat graph's nodes, shared between `ChatGraphService`'s
 * `addNode` calls, its streamed-event filter (matched against
 * `messages`-mode metadata) and `shouldRelax`'s conditional-edge return
 * value. A single source avoids a silently broken stream if one of these
 * literals is ever renamed in only one of those three places.
 */
export const CHAT_GRAPH_NODES = {
  CLASSIFY: 'classify',
  RETRIEVE: 'retrieve',
  RETRIEVE_RELAXED: 'retrieve_relaxed',
  GENERATE: 'generate',
} as const;
