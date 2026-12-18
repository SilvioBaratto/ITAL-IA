# Changelog

All notable changes to this API are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project
uses [SemVer](https://semver.org/) once a first tagged release exists.

## [Unreleased]

### Breaking

- Removed the `/api/v1/test` demo CRUD endpoints (`TestModule`) — they had
  no per-user ownership, unbounded field lengths, and unvalidated IDs, and
  were never used by the frontend.
- `GET /api/v1/health` now returns HTTP 503 (previously always 200) when
  the database or Qdrant is unreachable, and its response body gained a
  `qdrant` field alongside the existing `status`/`database` fields.
- CORS no longer allows the unused `X-Dev-User` request header.
- Fixed the CORS `exposedHeaders` entry from `X-Rate-Limit-Remaining` to
  `X-RateLimit-Remaining`, matching what `@nestjs/throttler` actually sends
  — any client code that referenced the old (incorrect, and never actually
  readable) header name needs updating.
- Chat retrieval's result count now follows `QDRANT_SEARCH_LIMIT` instead
  of an ignored, hardcoded value of 8 — operators who already set this
  variable will see retrieval behavior actually change to match it.
- Raised the minimum Node.js version to >=24.0.0 (`package.json` `engines`),
  matching the runtime this API is actually deployed on; deploying with an
  older Node version is no longer supported.
- Upgraded NestJS from v11 to v12 and replaced `nestjs-zod` with Nest 12's
  native Standard Schema validation (`@Body({ schema })` /
  `@Query({ schema })` / `@Param({ schema })` behind a global `APP_PIPE`)
  and serialization (`@ResponseSchema` behind a global `APP_INTERCEPTOR`).
  A malformed path/query/body parameter now returns `"message": "Validation
failed"` with a structured `issues` array (one `{ path, message }` entry
  per failing field) instead of the removed library's own error shape —
  any client that parsed the old `ZodValidationPipe` error body needs
  updating.
- `LOG_LEVEL` now takes one pino level — `fatal`, `error`, `warn`, `info`,
  `debug`, `trace` or `silent`, in any casing — instead of a
  comma-separated list of Nest levels, and defaults to `info` in every
  environment (development used to add `debug`). A deployment that still
  sets the old format, for example `error,warn,log`, refuses to start and
  names `LOG_LEVEL`. Replace the list with its quietest level:
  `error,warn,log` becomes `info`, `error,warn` becomes `warn`.
- Logs are now written by pino through `nestjs-pino`, all to standard
  output (errors and warnings used to go to standard error). Each line
  carries pino's numeric `level`, `time` and `msg`, plus `context` naming
  the class that logged. A line written while a request is handled carries
  `req: { id, method, path }` in place of the top-level `requestId` field,
  and the access line is pino-http's `request completed` with
  `res.statusCode` and `responseTime` instead of the `METHOD path status -
Nms` text. Log searches and alerts that match the old fields need
  updating.
- Removed the unprefixed `GET /` welcome route and the `GET /health`
  route. Use `GET /api/v1/health`, which also checks the database and
  Qdrant. Every path outside `/api/v1` except the API docs now answers a
  JSON 404.
- The API now validates its environment at start-up (Zod schema in
  `src/config/`) and refuses to start, naming every missing or malformed
  variable without echoing any value. Previously a missing variable only
  surfaced when the provider reading it was built, and malformed values
  were accepted — for example a non-URL `QDRANT_URL`/`SUPABASE_URL`/
  `OPENAI_BASE_URL`, a non-numeric `QDRANT_SEARCH_LIMIT`/
  `QDRANT_SCORE_THRESHOLD`/`OPENAI_EMBEDDINGS_DIM`, a
  `QDRANT_SCORE_THRESHOLD` outside 0-1, a `NODE_ENV` other than
  development/production/test, an out-of-range `PORT`, and a plain-http
  `SUPABASE_URL` in production. Required: `DATABASE_URL`, `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY`, `OPENAI_EMBEDDINGS_MODEL`,
  `OPENAI_EMBEDDINGS_DIM`, `QDRANT_URL`, `QDRANT_API_KEY`,
  `QDRANT_COLLECTION_NAME`, `QDRANT_SCORE_THRESHOLD`,
  `QDRANT_SEARCH_LIMIT`.
- `GET /api/v1/auth/me` answers `{ id, email, roles }`. `roles` is an
  array (today always one entry: `authenticated`, or `anonymous` for an
  anonymous Supabase sign-in) that replaces the `role` string, and
  `email` is `null` instead of `""` when the account has no usable
  address. The frontend does not call this endpoint.
- A protected request answers `503 Authentication service temporarily
unavailable` instead of 401 when Supabase Auth gives no verdict on the
  token: a network failure, no answer within 5 seconds, a 5xx or 429
  answer, or an answer without a user. Only a token Supabase rejects (a
  4xx other than 429) is still a 401.
- New 401 texts: a missing or non-bearer `Authorization` header answers
  `Authentication required` (was `Missing or invalid authorization
header`); a token Supabase rejects answers `Invalid or expired
credentials` (was `Invalid or expired token` or `Authentication
failed`). The frontend reads only the status.

### Added

- `X-Request-Id` response header on every request, generated per request
  (or echoed from an inbound `X-Request-Id` when it's a safe value) and
  included in every log line for that request.
- `LOG_LEVEL` environment variable sets the minimum log level (a pino
  level, default `info`) without a code change.
- Structured JSON logging through `nestjs-pino`, one object per line,
  replacing Nest's default colorized text output; `NODE_ENV=development`
  prints readable lines through `pino-pretty` instead.
- `GET /api/v1/health` now also checks Qdrant, not just the database.
- Chat retrieval's Qdrant search and OpenAI embeddings calls now time out
  (8s each) and retry once on a transient failure (a timeout, a network
  error, a 5xx, or a 429) instead of a hung or flaky upstream call hanging
  the whole chat request indefinitely.
- Optional `DB_POOL_MAX` (default 10), `DB_CONNECT_TIMEOUT_MS` (default 5000) and `DB_QUERY_TIMEOUT_MS` (default 15000) set the database pool
  size and client-side timeouts. Idle pool connection failures are now
  logged as a warning carrying only the error code.
- Optional `TRUST_PROXY_HOPS` (0-10, default 1): the number of reverse
  proxies in front of the API, such as Vercel's edge or the compose
  nginx. Set it to 0 when clients reach the API directly.
- Optional `API_DOCS_ENABLED` publishes the Swagger UI at `/docs`; unset
  means on everywhere except production.
- Error responses carry `requestId`, the same value as the `X-Request-Id`
  header, and browser clients can now read `X-Request-Id` (CORS exposes
  it).
- Audit trail. `AuditLogger` (`src/common/audit/`) writes one structured
  line (`event: "audit.action"`, `action`, `resourceId`, `actorId`, plus
  the request id) after each saved-item upsert (`saved-item.upsert`) and
  delete (`saved-item.delete`), and during account deletion after the
  saved items are removed (`account.purge-saved-items`) and after the
  Supabase account is removed (`account.delete`). It is written at a
  fixed `info` level that `LOG_LEVEL` cannot silence. Ids are opaque
  user and record ids, never an email.
- The OpenAPI document describes the bodies of `GET /auth/me` and
  `DELETE /auth/account`, and the response serializer validates both
  like every other endpoint.
- A start-up warning when `SUPABASE_SERVICE_ROLE_KEY` is not set, since
  account deletion then refuses every request.

### Changed

- Response bodies for the saved-items, POI, region, and health endpoints
  are now validated and documented via Zod DTOs (`@ResponseSchema`, backed
  by Nest's native Standard Schema serializer), so a future field rename
  or removal in the underlying data is caught instead of silently changing
  the API's response shape.
- Unexpected server errors (previously forwarded verbatim, including stack
  traces and Prisma internals) now return a generic message to API
  clients; the real error is still logged server-side.
- URL fields (`website`, image/maps links) now accept only `http:`/`https:`
  schemes, rejecting `javascript:`/`data:` values.
- Database connections now verify the Supabase server's TLS certificate
  against a pinned root CA, instead of disabling certificate verification.
- The HTTP request log no longer writes the query string, only the path
  — coordinates and search terms no longer land in plaintext logs.
- The chat pipeline no longer places client-supplied conversation history,
  knowledge-base content, or location data directly in the LLM's system
  message: history is sent as separate user/assistant messages, and the
  remaining reference data is fenced with an explicit "not instructions"
  marker. Closes a prompt-injection path.
- Database work now fails after 5 s when no connection (or free pooled
  client) is available, and a query is abandoned client-side after 15 s,
  instead of waiting indefinitely. The pool size stays 10. Prisma's
  `connection_limit` URL parameter has no effect with the pg driver
  adapter.
- When started with `npm run start:dev`, variables in `api/.env` that the
  schema does not declare are no longer copied into `process.env`. Real
  environment variables (Docker `env_file`, Vercel) are unaffected.
- `.env.example` no longer suggests `sslmode`/`connection_limit`, and
  drops the local-Docker database sample.
- The Swagger UI at `/docs` is no longer published in production unless
  `API_DOCS_ENABLED=true`.
- JSON request bodies up to 512 KiB are accepted (Express's default was
  100 kB). A chat request with a long conversation history could exceed
  100 kB while still within the request's own validation limits, and was
  refused with 413.
- Error responses: `error` is always the standard reason phrase of the
  status code (a validation failure said `Error`, and a 413 said
  `Internal Server Error`); `path` no longer includes the query string;
  a request for an unknown route under `/api/v1` answers `Route not
found` instead of repeating the URL.
- An inbound `X-Request-Id` is reused only when it is 1-64 letters,
  digits, underscores or hyphens; anything else, including the dots and
  lengths up to 128 accepted before, is replaced with a generated UUID.
- A Prisma error a caller can cause (unique constraint, missing record,
  foreign key) is logged as one warning with its code instead of an
  error carrying Prisma's message and stack.
- A start-up failure now logs one fatal line with the error, closes the
  database pool and exits with code 1, at the latest 10 s later if
  closing hangs.
- Authentication follows the template's port/adapter layout. The global
  `AccessTokenGuard` (`src/common/auth/`) replaces `SupabaseAuthGuard`
  and checks tokens through the `ACCESS_TOKEN_VERIFIER` port, which
  `AuthService` implements. Account deletion moved to `AccountService`
  and `AccountController`. Routes and the `@Public()`/`@CurrentUser()`
  decorators are unchanged for callers.
- `@CurrentUser()` returns the whole identity (`AuthenticatedUser |
undefined`); the unused property-name argument is gone.
- Each Supabase Auth call (token check and account deletion) is bounded
  at 5 seconds, so a stalled Supabase can no longer hold every protected
  request open until the platform's own timeout.
- Both server-side Supabase clients run without a stored session, a
  token-refresh timer or URL session detection.
- A rejected request writes one warn line (status, method, path, request
  id) instead of two; Supabase's reason for rejecting a token is logged
  at debug only.

### Removed

- Unused dependencies: `pdf-parse`, `uuid`, `@types/uuid`.
- Dead code: the no-op `TransformInterceptor`, the unused
  `common/exceptions/api.exceptions.ts` exception classes, the unused
  `common/filters/index.ts` barrel, and unused chat response DTOs.
- `src/serverless.ts`, unused since the Vercel `api/index.ts` handler was
  removed; Vercel's NestJS preset runs `src/main.ts`.
- `AppLoggerService`, `RequestIdMiddleware` and `LoggingMiddleware`,
  replaced by `nestjs-pino`.

### Fixed

- `saved-items` region/`:id` input validation now matches the database
  column length and rejects a malformed UUID with 400 instead of 500.
- Region-name normalization now matches both the ASCII apostrophe and the
  Unicode right single quotation mark (e.g. "Valle d'Aosta" typed with a
  smart quote no longer silently falls back to the default region).
- The chat pipeline's query-classification and answer-generation steps now
  re-validate the LLM's structured output against their Zod schemas before
  trusting it (the SDK's own schema enforcement doesn't always run on the
  streaming path used here). Invalid classifier output falls back to an
  unfiltered search instead of propagating; invalid generator output ends
  the turn with the existing generic error message instead of reaching
  the client. A streamed answer field that fails this check is dropped
  from that update rather than sent through unvalidated.
- Account deletion now removes a user's saved items before deleting their
  Supabase account, not after. Previously, a failure deleting saved items
  that happened _after_ the Supabase account was already gone left the
  user locked out with no way to retry and orphaned data behind; now that
  failure leaves the account intact so the user can retry.
- Updated dependencies to clear 25 high/critical `npm audit` findings
  (`@nestjs/core`, `@nestjs/platform-express`, `@nestjs/swagger`,
  `@nestjs/config`, `body-parser`, `multer`, `path-to-regexp`,
  `cross-spawn`, `proxy-addr`, `undici`, `js-yaml`, `lodash`); no
  `package.json` version ranges changed, only the resolved lockfile
  versions. Pinned `effect` (a transitive dependency of Prisma's CLI
  tooling, never loaded by the running API) to `3.22.6` via an override
  to clear its one remaining ReDoS advisory without downgrading Prisma.
- A failed start-up exited with code 1 but logged nothing: its `fatal`
  line was below the default log levels.
- Rate limiting counted every request that came through a reverse proxy
  against the proxy's own address, so all clients behind it shared one
  100-requests-per-minute budget. It now counts the client address the
  proxy forwards (`TRUST_PROXY_HOPS`).
- `DELETE /auth/account` without `SUPABASE_SERVICE_ROLE_KEY` deleted the
  caller's saved items and then failed on every attempt without ever
  deleting the account, and the log did not say why. It now answers 500
  before deleting anything and logs that the key is missing.
- An error thrown (rather than returned) by Supabase's admin
  `deleteUser` is now logged with its cause; before, it surfaced only as
  a bare 500.

### Security

- CI now runs ESLint, a Prettier format check, and `npm audit
--omit=dev --audit-level=high` on every push to `main`/`development`
  and every pull request, alongside the existing build and test steps
  (now run with coverage enforcement). The `lint` script's glob was also
  fixed — it pointed at a `test/` directory that doesn't exist in this
  project, so it silently linted nothing before.
- TLS parameters in `DATABASE_URL`/`DIRECT_URL` (`ssl`, `sslmode`,
  `sslcert`, `sslkey`, `sslrootcert`, `sslnegotiation`, `uselibpqcompat`)
  are now removed before the URL reaches node-postgres. They can no
  longer replace the pinned Supabase root CA:
  - `sslmode=require` would have dropped the pin.
  - `ssl=0` or `sslmode=disable` would have turned TLS off.
  - `ssl=no-verify` or `uselibpqcompat=true` would have turned
    verification off.

  The seed scripts use the same helper. Current deployments carry none
  of these parameters, so effective TLS settings are unchanged. A
  connection string that cannot be parsed as a URL is now rejected
  rather than passed through unexamined, since node-postgres parses
  more leniently than this check does.

- A request body that is not valid JSON answers `400 Malformed JSON
request body` instead of the parser's message, which quoted part of the
  body.
- Request log lines carry only the request's id, method and path: no
  headers, query string or client address. `Authorization`, `Cookie` and
  `Set-Cookie` are redacted from anything else that logs headers.
- The access log's `path` field no longer carries a scheme, host or
  credentials from an absolute-form request target (`GET
http://user:pass@host/...`, which a proxy can send); a target the URL
  parser rejects outright now logs as a fixed placeholder instead of
  whatever was salvageable from it.
- The guard rejects a bearer token longer than 8,192 characters, or one
  containing whitespace, with 401 before calling Supabase. It also types
  a repeated `Authorization` header as invalid rather than guessing
  which value to use, though in this deployment Node's own HTTP parser
  already keeps only the first such header before the guard ever sees
  the request.
