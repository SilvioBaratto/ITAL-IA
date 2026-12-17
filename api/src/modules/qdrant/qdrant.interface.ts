import type { ItaliaKBPayload } from './schemas/italia-kb-payload.schema';

/** One ranked Qdrant hit, payload validated against `ItaliaKBPayloadSchema`. */
export interface SearchResult {
  score: number;
  payload: ItaliaKBPayload;
}

/** Per-call narrowing and cancellation knobs for `IQdrantService.search`. */
export interface SearchOptions {
  /** Max hits to return; omit to use the configured `QDRANT_SEARCH_LIMIT` default. */
  limit?: number;
  /** Exact-match region-slug filter. */
  region?: string;
  /** OR-matched category filter; omit (or pass an empty array) for no category filter. */
  categories?: string[];
  /** Exact-match comune-name filter. */
  comuneName?: string;
  /** Aborts the embedding call early, e.g. on a client disconnect. */
  signal?: AbortSignal;
}

/**
 * Public surface of the Qdrant-backed retrieval service, substitutable via
 * the `QDRANT_SERVICE` DI token so consumers — and their tests — depend on
 * this contract rather than the concrete `QdrantService` and its
 * `@qdrant/js-client-rest` wiring.
 */
export interface IQdrantService {
  /**
   * Embeds `query`, searches the configured collection, and returns the
   * ranked hits whose payload matches the knowledge-base shape.
   *
   * @param query - Natural-language text to embed and search with.
   * @param options - Narrowing filters, result limit, and an optional
   *   abort signal.
   * @returns Ranked hits at or above the configured score floor. A hit
   *   whose payload fails schema validation is skipped (and logged)
   *   rather than failing the whole call.
   */
  search(query: string, options?: SearchOptions): Promise<SearchResult[]>;

  /**
   * Embeds `text` via the configured OpenAI embeddings model.
   *
   * @param text - Text to embed.
   * @param signal - Aborts the call early, e.g. on a client disconnect.
   * @returns The embedding vector.
   */
  embed(text: string, signal?: AbortSignal): Promise<number[]>;

  /**
   * Checks whether the configured Qdrant collection is reachable.
   *
   * @returns `true` when the collection responds; `false` otherwise. The
   *   underlying error is logged rather than thrown.
   */
  isHealthy(): Promise<boolean>;
}
