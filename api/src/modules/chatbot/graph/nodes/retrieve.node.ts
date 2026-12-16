import type { RunnableConfig } from '@langchain/core/runnables';
import type { QdrantService } from '../../../qdrant/qdrant.service';
import { CHAT_GRAPH_NODES, type ChatGraphStateType } from '../chat-graph.state';

/**
 * Builds the LangGraph node that performs the first, filtered Qdrant
 * retrieval: narrowed by region, the category filter from classification
 * (when any category was classified), and a comune (classifier's own, or
 * the request's, when the classifier found none).
 *
 * @param qdrant - Service used to embed the question and search Qdrant.
 * @returns A LangGraph node function resolving to the retrieved chunks, the
 *   comune filter actually applied, and `relaxed: false` to mark this as
 *   the unrelaxed attempt.
 */
export function createRetrieveNode(qdrant: QdrantService) {
  return async (
    state: ChatGraphStateType,
    _config?: RunnableConfig,
  ): Promise<Partial<ChatGraphStateType>> => {
    // A whitespace-only classifier comune (e.g. "   ") must not be treated as a
    // real filter — trim() then the falsy check folds that case into the same
    // fallback path as a genuine `null` from the classifier.
    const effectiveComune = resolveEffectiveComune(
      state.classification.comune,
      state.requestComune,
    );
    const categoryFilter = state.classification.categories.length
      ? state.classification.categories
      : undefined;

    const chunks = await qdrant.search(
      state.question,
      // Omitted, not a hardcoded top-K: `QdrantService.search()`'s own
      // default parameter already resolves this from `QDRANT_SEARCH_LIMIT`,
      // which must stay the single source of truth for this value.
      undefined,
      state.regionSlug,
      categoryFilter,
      // QdrantService.search declares this parameter as `string | undefined`,
      // predating the `string | null` classifier/request comune fields it is
      // fed from here; null is treated identically to undefined at runtime
      // (both skip the comune filter), so the assertion is safe.
      effectiveComune as string | undefined,
    );

    return { effectiveComune, chunks, relaxed: false };
  };
}

/**
 * Builds the LangGraph node that re-runs retrieval with every narrowing
 * filter dropped, keeping only the region. Used as the fallback edge when
 * the filtered {@link createRetrieveNode} attempt returns no chunks.
 *
 * @param qdrant - Service used to embed the question and search Qdrant.
 * @returns A LangGraph node function resolving to the unfiltered chunks and
 *   `relaxed: true` to mark this as the relaxed attempt.
 */
export function createRetrieveRelaxedNode(qdrant: QdrantService) {
  return async (
    state: ChatGraphStateType,
    _config?: RunnableConfig,
  ): Promise<Partial<ChatGraphStateType>> => {
    const chunks = await qdrant.search(
      state.question,
      // See the comment in `createRetrieveNode` above: let the default
      // parameter apply the `QDRANT_SEARCH_LIMIT`-derived limit.
      undefined,
      state.regionSlug,
      undefined,
      undefined,
    );

    return { chunks, relaxed: true };
  };
}

/**
 * Conditional-edge function deciding whether the filtered retrieval needs a
 * relaxed retry. Relaxation is only useful when a filter actually narrowed
 * the search and starved it of results — an empty, unfiltered search is
 * already the broadest possible query, so retrying it would just repeat it.
 *
 * @param state - Graph state after the filtered {@link createRetrieveNode} ran.
 * @returns `'retrieve_relaxed'` when the filtered search returned nothing
 *   and a category or comune filter was applied; otherwise `'generate'`.
 */
export function shouldRelax(
  state: ChatGraphStateType,
): typeof CHAT_GRAPH_NODES.RETRIEVE_RELAXED | typeof CHAT_GRAPH_NODES.GENERATE {
  const aFilterWasApplied =
    state.classification.categories.length > 0 || !!state.effectiveComune;

  return state.chunks.length === 0 && aFilterWasApplied
    ? CHAT_GRAPH_NODES.RETRIEVE_RELAXED
    : CHAT_GRAPH_NODES.GENERATE;
}

/**
 * Resolves the comune to filter retrieval by: the classifier's comune when
 * it named one, falling back to the comune carried on the request otherwise.
 *
 * @param classifierComune - Comune the query-classification step extracted
 *   from the question, or `null`/whitespace when it named none.
 * @param requestComune - Comune carried on the inbound chat request, or
 *   `null` when none was supplied.
 * @returns The comune to filter by, or `null` when neither source has one.
 */
function resolveEffectiveComune(
  classifierComune: string | null,
  requestComune: string | null,
): string | null {
  return classifierComune?.trim() || requestComune;
}
