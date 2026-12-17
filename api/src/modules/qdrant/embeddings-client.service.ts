import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingsResponseSchema } from './schemas/embeddings-response.schema';
import { withTransientRetry } from './transient-retry.util';

/**
 * Bound on how long one OpenAI embeddings call may run before this service
 * gives up on it (and, if the failure is transient, tries once more).
 * Matches `QDRANT_REQUEST_TIMEOUT_MS` so a chat turn's two sequential
 * network calls (embed, then search) can't together hang far longer than a
 * user will wait on a chat response.
 */
export const EMBEDDINGS_REQUEST_TIMEOUT_MS = 8_000;

const EMBEDDINGS_MAX_ATTEMPTS = 2; // 1 retry
const EMBEDDINGS_RETRY_DELAY_MS = 300;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const ERROR_BODY_PREVIEW_LENGTH = 500;

/**
 * Thrown for a non-2xx OpenAI embeddings response. Carries the HTTP status
 * so the retry predicate can tell a transient 5xx/429 from a 4xx that will
 * fail identically on a second attempt.
 */
class EmbeddingsHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'EmbeddingsHttpError';
  }
}

/**
 * Thrown when a 2xx response doesn't match the shape this service expects.
 * Kept distinct from `EmbeddingsHttpError` because a malformed response
 * body is a permanent, deterministic failure (not worth retrying) even
 * though the HTTP call itself succeeded.
 */
class EmbeddingsResponseShapeError extends Error {}

/**
 * A 4xx other than 429 means the request itself is malformed or
 * unauthorized and will fail identically on retry. Everything else — a
 * network-level failure (the call rejecting before a response exists), a
 * timeout, a 5xx, or a 429 rate limit — is worth one retry.
 */
function isRetryableEmbeddingsError(error: unknown): boolean {
  if (error instanceof EmbeddingsHttpError) {
    return error.status >= 500 || error.status === 429;
  }
  if (error instanceof EmbeddingsResponseShapeError) {
    return false;
  }
  return true;
}

/**
 * Owns the one network call this codebase makes directly against OpenAI's
 * `/v1/embeddings` endpoint: building the request, enforcing a timeout,
 * retrying a transient failure once, and validating the response shape
 * and vector dimension before handing an embedding back to a caller.
 * Extracted out of `QdrantService` so that service's own responsibility
 * stays limited to the Qdrant SDK wrapping.
 */
@Injectable()
export class EmbeddingsClientService {
  private readonly logger = new Logger(EmbeddingsClientService.name);
  private readonly embedUrl: string;
  private readonly embedModel: string;
  private readonly openaiApiKey: string;
  private readonly vectorSize: number;

  constructor(config: ConfigService) {
    const baseUrl = (config.get<string>('OPENAI_BASE_URL') ?? DEFAULT_OPENAI_BASE_URL).replace(
      /\/+$/,
      '',
    );
    this.embedUrl = `${baseUrl}/embeddings`;
    this.embedModel = config.getOrThrow<string>('OPENAI_EMBEDDINGS_MODEL');
    this.openaiApiKey = config.getOrThrow<string>('OPENAI_API_KEY');
    this.vectorSize = parseInt(config.getOrThrow<string>('OPENAI_EMBEDDINGS_DIM'), 10);

    if (Number.isNaN(this.vectorSize)) {
      throw new Error('OPENAI_EMBEDDINGS_DIM must be an integer');
    }
  }

  /**
   * Embeds one piece of text via OpenAI's embeddings endpoint.
   *
   * @param text - Text to embed.
   * @param signal - Optional caller-supplied abort signal (e.g. a client
   *   disconnect), combined with this call's own request timeout so
   *   either one cuts the request short.
   * @returns The embedding vector, guaranteed to have
   *   `OPENAI_EMBEDDINGS_DIM` dimensions.
   * @throws When the HTTP call fails (after retrying a transient failure
   *   once), the response fails schema validation, or the returned
   *   vector's length doesn't match `OPENAI_EMBEDDINGS_DIM`.
   */
  async embed(text: string, signal?: AbortSignal): Promise<number[]> {
    const embedding = await withTransientRetry(() => this.fetchEmbedding(text, signal), {
      maxAttempts: EMBEDDINGS_MAX_ATTEMPTS,
      delayMs: EMBEDDINGS_RETRY_DELAY_MS,
      isRetryable: isRetryableEmbeddingsError,
      onRetry: (error, attempt) =>
        this.logger.warn(
          `OpenAI embeddings call failed on attempt ${attempt}, retrying: ${String(error)}`,
        ),
    });

    if (embedding.length !== this.vectorSize) {
      throw new Error(
        `Embedding dimension mismatch: got ${embedding.length}, expected ${this.vectorSize} (OPENAI_EMBEDDINGS_DIM)`,
      );
    }

    return embedding;
  }

  private async fetchEmbedding(text: string, signal?: AbortSignal): Promise<number[]> {
    const timeoutSignal = AbortSignal.timeout(EMBEDDINGS_REQUEST_TIMEOUT_MS);

    const res = await fetch(this.embedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.openaiApiKey}`,
      },
      body: JSON.stringify({ input: text, model: this.embedModel }),
      signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new EmbeddingsHttpError(
        res.status,
        `OpenAI embeddings failed (HTTP ${res.status}): ${body.slice(0, ERROR_BODY_PREVIEW_LENGTH)}`,
      );
    }

    const json: unknown = await res.json();
    const parseResult = EmbeddingsResponseSchema.safeParse(json);
    if (!parseResult.success) {
      throw new EmbeddingsResponseShapeError(
        `OpenAI embeddings response failed schema validation: ${JSON.stringify(parseResult.error.issues)}`,
      );
    }

    return parseResult.data.data[0].embedding;
  }
}
