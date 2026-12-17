import { z } from 'zod';
import { DEFAULT_LOG_LEVEL, LOG_LEVELS, normalizeLogLevel } from './logger.config';

/** Runtime modes the application recognises. */
export const NODE_ENVS = ['development', 'production', 'test'] as const;

/** One of {@link NODE_ENVS}. */
export type NodeEnv = (typeof NODE_ENVS)[number];

/** The mode Vercel and the production container run under. */
export const PRODUCTION_NODE_ENV: NodeEnv = 'production';

/** The mode local development runs under; turns on verbose and pretty-printed output. */
export const DEVELOPMENT_NODE_ENV: NodeEnv = 'development';

const MIN_TCP_PORT = 1;
const MAX_TCP_PORT = 65_535;
const MIN_TRUST_PROXY_HOPS = 0;
const MAX_TRUST_PROXY_HOPS = 10;

const ENV_DEFAULTS = {
  PORT: 3005,
  DB_CONNECT_TIMEOUT_MS: 5_000,
  DB_QUERY_TIMEOUT_MS: 15_000,
  // node-postgres' own pool default, so leaving the key unset keeps the pool size unchanged.
  DB_POOL_MAX: 10,
  TRUST_PROXY_HOPS: 1,
} as const;

const ENV_ERROR_PREFIX = 'Invalid environment variables:';
const ROOT_PATH_LABEL = '(root)';

/**
 * Turns an empty string into `undefined`, for `z.preprocess` on keys that are left blank in a
 * generated `.env` file to mean "not set".
 *
 * @param value - The raw environment value.
 * @returns `undefined` for `''`; every other value unchanged, so a bad value still fails later.
 */
export function blankToUndefined(value: unknown): unknown {
  return value === '' ? undefined : value;
}

/**
 * Makes a key optional; a blank value counts as unset.
 *
 * @param schema - Rule a present, non-blank value must pass.
 * @returns A schema yielding `undefined` for a missing or blank key.
 */
export function optionalEnv<T extends z.ZodType>(schema: T) {
  return z.preprocess(blankToUndefined, schema.optional());
}

const portSchema = z.coerce.number().pipe(z.int().min(MIN_TCP_PORT).max(MAX_TCP_PORT));
const positiveIntegerSchema = z.coerce.number().pipe(z.int().positive());
const postgresUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });
const trustProxyHopsSchema = z.coerce
  .number()
  .pipe(z.int().min(MIN_TRUST_PROXY_HOPS).max(MAX_TRUST_PROXY_HOPS));
// Normalisation lives in logger.config so the vocabulary and the casing rule stay together.
const logLevelSchema = z
  .string()
  .default(DEFAULT_LOG_LEVEL)
  .transform(normalizeLogLevel)
  .pipe(z.enum(LOG_LEVELS));

/**
 * Keys every variant needs, as a plain shape so an overlay can spread it next to its own keys.
 *
 * - `DATABASE_URL`: required — every provider that touches the database is built from it.
 * - `DIRECT_URL`: optional, because only the Prisma CLI and the seed scripts read it; the running
 *   API never does.
 * - `PORT`: TCP port, 1 to 65535.
 * - `NODE_ENV`: no default, so an unset mode stays distinguishable from `development`. The
 *   production container sets no `NODE_ENV` and installs no dev dependencies; a `development`
 *   default would switch on `pino-pretty` there and stop start-up.
 * - `CORS_ORIGINS`: passes through verbatim. `configureApp` parses it from `process.env` directly,
 *   and `ConfigModule` copies only the keys declared here from `.env` into `process.env`, so it
 *   still needs to be declared to reach that reader at all.
 * - `LOG_LEVEL`: one pino level in any casing, validated lowercase; blank or unset means `info`.
 * - `TRUST_PROXY_HOPS`: reverse proxies between the client and this process (0 to 10). The client
 *   address the rate limiter keys on is read that many entries from the right of
 *   `X-Forwarded-For`. Use 0 when the API is exposed directly, otherwise a client can spoof the
 *   header.
 * - `API_DOCS_ENABLED`: publishes the OpenAPI UI at `/docs`; unset means on everywhere except
 *   production.
 * - `DB_*`: the pool size and the client-side connect/query timeouts, in milliseconds.
 */
export const baseEnvShape = {
  DATABASE_URL: postgresUrlSchema,
  DIRECT_URL: optionalEnv(postgresUrlSchema),
  PORT: portSchema.default(ENV_DEFAULTS.PORT),
  NODE_ENV: optionalEnv(z.enum(NODE_ENVS)),
  CORS_ORIGINS: z.string().optional(),
  LOG_LEVEL: z.preprocess(blankToUndefined, logLevelSchema),
  TRUST_PROXY_HOPS: z.preprocess(
    blankToUndefined,
    trustProxyHopsSchema.default(ENV_DEFAULTS.TRUST_PROXY_HOPS),
  ),
  API_DOCS_ENABLED: optionalEnv(z.stringbool()),
  DB_CONNECT_TIMEOUT_MS: positiveIntegerSchema.default(ENV_DEFAULTS.DB_CONNECT_TIMEOUT_MS),
  DB_QUERY_TIMEOUT_MS: positiveIntegerSchema.default(ENV_DEFAULTS.DB_QUERY_TIMEOUT_MS),
  DB_POOL_MAX: positiveIntegerSchema.default(ENV_DEFAULTS.DB_POOL_MAX),
};

/** Schema of the keys every variant needs. Unknown keys are dropped from the validated result. */
export const baseEnvSchema = z.object(baseEnvShape);

/** Validated base configuration, as `ConfigService<BaseEnv, true>` returns it. */
export type BaseEnv = z.output<typeof baseEnvSchema>;

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map((segment) => String(segment)).join('.');
      return `${path || ROOT_PATH_LABEL}: ${issue.message}`;
    })
    .join('; ');
}

/**
 * Creates the `validate` function `ConfigModule.forRoot` calls with the raw environment, so the
 * check is written once and an overlay only supplies its own schema.
 *
 * @param schema - Object schema of every key the variant reads.
 * @returns A function that returns the parsed, defaulted configuration and throws when it is
 *   invalid. The error lists every failing key with the reason; it never repeats a value, which
 *   may be a credential.
 */
export function createEnvValidator<S extends z.ZodType<Record<string, unknown>>>(
  schema: S,
): (config: Record<string, unknown>) => z.output<S> {
  return (config) => {
    const parsed = schema.safeParse(config);
    if (!parsed.success) {
      throw new Error(`${ENV_ERROR_PREFIX} ${describeIssues(parsed.error)}`);
    }
    return parsed.data;
  };
}
