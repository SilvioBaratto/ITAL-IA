import { Annotation } from '@langchain/langgraph';
import { QdrantService } from '../../qdrant/qdrant.service';
import { QueryClassification } from './schemas/query-classification.schema';
import { RagAnswerLlm } from './schemas/rag-answer.schema';

/**
 * A single retrieved-chunk result as returned by {@link QdrantService.search}.
 * Derived from the method's own return type so the graph state can never
 * drift from the service it is fed by.
 */
export type RetrievedChunk = Awaited<
  ReturnType<QdrantService['search']>
>[number];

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
