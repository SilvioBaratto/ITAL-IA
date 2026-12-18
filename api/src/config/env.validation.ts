import { z } from 'zod';
import { baseEnvSchema, createEnvValidator, optionalEnv, PRODUCTION_NODE_ENV } from './env.base';

const HTTPS_PROTOCOL = 'https:';
const MIN_SCORE_THRESHOLD = 0;
const MAX_SCORE_THRESHOLD = 1;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/;
const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

const httpUrlSchema = z.url({ protocol: /^https?$/ });
const requiredTextSchema = z.string().min(1);

// Surrounding whitespace is tolerated because the consumers' parseInt/parseFloat tolerate it.
const positiveIntegerTextSchema = z
  .string()
  .refine((raw) => POSITIVE_INTEGER_PATTERN.test(raw.trim()), {
    error: 'must be a positive integer',
  });
const scoreThresholdTextSchema = z.string().refine(
  (raw) => {
    const trimmed = raw.trim();
    const value = Number(trimmed);
    return (
      DECIMAL_PATTERN.test(trimmed) && value >= MIN_SCORE_THRESHOLD && value <= MAX_SCORE_THRESHOLD
    );
  },
  { error: `must be a number from ${MIN_SCORE_THRESHOLD} to ${MAX_SCORE_THRESHOLD}` },
);

/**
 * Schema of every key the running API reads, layered on {@link baseEnvSchema}.
 *
 * Every key here is read with `getOrThrow` when the provider that needs it is built, so
 * validating them all at start-up lists every missing or malformed one at once instead of
 * failing piecemeal as each provider is constructed.
 *
 * `OPENAI_EMBEDDINGS_DIM`, `QDRANT_SCORE_THRESHOLD` and `QDRANT_SEARCH_LIMIT` are format-checked
 * here but returned as the original strings: their consumers (`QdrantService`, the chat graph)
 * parse them through an untyped `ConfigService` and must keep seeing the same string they did
 * before this schema existed.
 *
 * `SUPABASE_SERVICE_ROLE_KEY` is optional because only account deletion uses it; without it the
 * admin client is not built and `DELETE /auth/account` refuses before deleting anything. The
 * template leaves this key out on purpose because it bypasses Row Level Security; this API needs
 * it for `auth.admin.deleteUser`.
 *
 * `SUPABASE_URL` must use `https` when `NODE_ENV` is `production`, because every auth check sends
 * the caller's access token and the publishable key to it over the network.
 */
export const envSchema = baseEnvSchema
  .extend({
    SUPABASE_URL: httpUrlSchema,
    SUPABASE_PUBLISHABLE_KEY: requiredTextSchema,
    SUPABASE_SERVICE_ROLE_KEY: optionalEnv(requiredTextSchema),
    OPENAI_API_KEY: requiredTextSchema,
    OPENAI_BASE_URL: optionalEnv(httpUrlSchema),
    OPENAI_CHAT_MODEL: optionalEnv(requiredTextSchema),
    OPENAI_EMBEDDINGS_MODEL: requiredTextSchema,
    OPENAI_EMBEDDINGS_DIM: positiveIntegerTextSchema,
    QDRANT_URL: httpUrlSchema,
    QDRANT_API_KEY: requiredTextSchema,
    QDRANT_COLLECTION_NAME: requiredTextSchema,
    QDRANT_SCORE_THRESHOLD: scoreThresholdTextSchema,
    QDRANT_SEARCH_LIMIT: positiveIntegerTextSchema,
    ANTHROPIC_API_KEY: optionalEnv(requiredTextSchema),
    GOOGLE_API_KEY: optionalEnv(requiredTextSchema),
    OLLAMA_BASE_URL: optionalEnv(httpUrlSchema),
  })
  .refine(
    (env) =>
      env.NODE_ENV !== PRODUCTION_NODE_ENV ||
      // A malformed URL is already reported on its own key; without this guard new URL() throws
      // a TypeError that names no key.
      !URL.canParse(env.SUPABASE_URL) ||
      new URL(env.SUPABASE_URL).protocol === HTTPS_PROTOCOL,
    { path: ['SUPABASE_URL'], error: 'SUPABASE_URL must use https when NODE_ENV is production' },
  );

/** Validated configuration the running API reads, as `ConfigService<Env, true>` returns it. */
export type Env = z.output<typeof envSchema>;

/**
 * Validates the raw process environment against {@link envSchema}, for `ConfigModule.forRoot`'s
 * `validate` option.
 *
 * @param config - The raw environment object Nest passes in, merged from `process.env` and the
 *   loaded `.env` file.
 * @returns The parsed, defaulted configuration.
 * @throws Error naming every missing or malformed key in one message; it never echoes a value,
 *   so a credential never reaches a log.
 */
export const validate = createEnvValidator(envSchema);
