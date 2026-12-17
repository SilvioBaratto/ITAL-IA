import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  QdrantClient,
  QdrantClientResourceExhaustedError,
  QdrantClientTimeoutError,
  QdrantClientUnexpectedResponseError,
} from '@qdrant/js-client-rest';
import { EmbeddingsClientService } from './embeddings-client.service';
import type { IQdrantService, SearchOptions, SearchResult } from './qdrant.interface';
import { ItaliaKBPayloadSchema } from './schemas/italia-kb-payload.schema';
import { withTransientRetry } from './transient-retry.util';

/**
 * Bound on how long one `QdrantClient` request may run before the SDK
 * aborts it (and, if the failure is transient, this service tries once
 * more). Passed to the SDK's own constructor-level `timeout` — see its
 * use below for why that, rather than a per-call signal, is the lever
 * available here. Matches `EMBEDDINGS_REQUEST_TIMEOUT_MS` so a chat turn's
 * two sequential network calls can't together hang far longer than a user
 * will wait on a chat response.
 */
export const QDRANT_REQUEST_TIMEOUT_MS = 8_000;

const QDRANT_SEARCH_MAX_ATTEMPTS = 2; // 1 retry
const QDRANT_SEARCH_RETRY_DELAY_MS = 300;

// `QdrantClientUnexpectedResponseError`'s message is built from this exact
// literal in the SDK (see `QdrantClientUnexpectedResponseError.forResponse`);
// there is no structured `status` field on the error itself to read instead.
const UNEXPECTED_RESPONSE_STATUS_PATTERN = /^Unexpected Response: (\d{3})/;

/**
 * Decides whether a failed `QdrantClient.search()` call is worth retrying.
 * A client-side timeout or a 429 rate limit is transient by nature. An
 * "unexpected response" is retried only when its status is 5xx (or
 * unparseable, erring toward retrying) — a definite non-429 4xx (a bad
 * filter, a missing collection, ...) will fail identically again. A real
 * non-ok HTTP response from the SDK's underlying fetcher is, in practice,
 * its own `ApiError` class (from `@qdrant/openapi-typescript-fetch`, a
 * transitive dependency this project doesn't import directly) rather than
 * `QdrantClientUnexpectedResponseError` — detected here structurally via
 * its numeric `status` field instead of an `instanceof` on an unexported
 * class. Any other thrown error is treated as a network-level failure and
 * retried.
 */
function isRetryableQdrantError(error: unknown): boolean {
  if (
    error instanceof QdrantClientTimeoutError ||
    error instanceof QdrantClientResourceExhaustedError
  ) {
    return true;
  }
  if (error instanceof QdrantClientUnexpectedResponseError) {
    const status = Number(error.message.match(UNEXPECTED_RESPONSE_STATUS_PATTERN)?.[1]);
    return Number.isNaN(status) || status >= 500;
  }
  if (hasHttpStatus(error)) {
    return error.status >= 500 || error.status === 429;
  }
  return true;
}

function hasHttpStatus(error: unknown): error is { status: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number'
  );
}

/**
 * Wraps `@qdrant/js-client-rest` for the knowledge-base collection:
 * embedding a query (via `EmbeddingsClientService`), searching with a
 * timeout and transient-failure retry, and validating each hit's payload
 * before handing results back.
 */
@Injectable()
export class QdrantService implements IQdrantService, OnModuleInit {
  private readonly logger = new Logger(QdrantService.name);
  private readonly client: QdrantClient;
  private readonly collectionName: string;
  /**
   * Low "garbage" floor passed to Qdrant as `score_threshold` — NOT a relevance
   * gate. Relevance is decided by top-K rank (the `limit`), because
   * text-embedding-3-* cosine scores are not separable by an absolute cutoff
   * (relevant matches land ~0.5-0.6). Env name kept as QDRANT_SCORE_THRESHOLD.
   */
  private readonly scoreFloor: number;
  private readonly defaultSearchLimit: number;

  constructor(
    config: ConfigService,
    private readonly embeddingsClient: EmbeddingsClientService,
  ) {
    this.client = new QdrantClient({
      url: config.getOrThrow<string>('QDRANT_URL'),
      apiKey: config.getOrThrow<string>('QDRANT_API_KEY'),
      // Milliseconds: the SDK passes this straight to `setTimeout` for its
      // internal AbortController (see api-client.js), not to the server as
      // a request-body `timeout` field (that one's docstrings do say
      // seconds, but it's a different option on a different call). This is
      // the only timeout lever `QdrantClient.search()` exposes — its
      // per-call options don't accept a signal — so it's set here instead
      // of at each call site.
      timeout: QDRANT_REQUEST_TIMEOUT_MS,
    });

    this.collectionName = config.getOrThrow<string>('QDRANT_COLLECTION_NAME');
    this.scoreFloor = parseFloat(config.getOrThrow<string>('QDRANT_SCORE_THRESHOLD'));
    this.defaultSearchLimit = parseInt(config.getOrThrow<string>('QDRANT_SEARCH_LIMIT'), 10);

    if (Number.isNaN(this.scoreFloor)) {
      throw new Error('QDRANT_SCORE_THRESHOLD must be a number');
    }
    if (Number.isNaN(this.defaultSearchLimit)) {
      throw new Error('QDRANT_SEARCH_LIMIT must be an integer');
    }
  }

  async onModuleInit() {
    try {
      const info = await this.client.getCollection(this.collectionName);
      this.logger.log(
        `Qdrant connected — collection "${this.collectionName}" has ${info.points_count} points`,
      );
    } catch (error) {
      this.logger.warn(`Qdrant collection check failed: ${error}`);
    }
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.client.getCollection(this.collectionName);
      return true;
    } catch (error) {
      // Logged here, not just reflected in the boolean return, so an outage
      // leaves a record of its actual cause for whoever checks later.
      this.logger.error(
        `Qdrant health check failed: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      return false;
    }
  }

  async embed(text: string, signal?: AbortSignal): Promise<number[]> {
    return this.embeddingsClient.embed(text, signal);
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    const vector = await this.embed(query, options.signal);

    // Build filter incrementally. An empty must[] means no filter at all;
    // Qdrant treats a missing `filter` field differently from `filter: { must: [] }`,
    // so we only attach the filter object when there's actually something to constrain.
    const must: Record<string, unknown>[] = [];
    if (options.region) {
      must.push({ key: 'region', match: { value: options.region } });
    }
    if (options.categories && options.categories.length > 0) {
      // `match: { any: [...] }` is the OR-over-values form for keyword fields.
      must.push({ key: 'category', match: { any: options.categories } });
    }
    if (options.comuneName) {
      must.push({ key: 'comune_name', match: { value: options.comuneName } });
    }

    const filter = must.length > 0 ? { must } : undefined;
    const limit = options.limit ?? this.defaultSearchLimit;

    const rawResults = await withTransientRetry(
      () =>
        this.client.search(this.collectionName, {
          vector,
          limit,
          score_threshold: this.scoreFloor,
          with_payload: true,
          filter,
        }),
      {
        maxAttempts: QDRANT_SEARCH_MAX_ATTEMPTS,
        delayMs: QDRANT_SEARCH_RETRY_DELAY_MS,
        isRetryable: isRetryableQdrantError,
        onRetry: (error, attempt) =>
          this.logger.warn(
            `Qdrant search failed on attempt ${attempt}, retrying: ${String(error)}`,
          ),
      },
    );

    return rawResults.flatMap((result) => {
      const parseResult = ItaliaKBPayloadSchema.safeParse(result.payload);
      if (!parseResult.success) {
        // A single malformed chunk (stale index, partial re-ingestion, a
        // manual edit) shouldn't fail retrieval for every other hit in
        // this search — it's dropped and logged instead.
        this.logger.warn(
          `Skipping a Qdrant hit with a payload that failed schema validation: ${JSON.stringify(parseResult.error.issues)}`,
        );
        return [];
      }
      return [{ score: result.score, payload: parseResult.data }];
    });
  }
}
