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

### Added

- `X-Request-Id` response header on every request, generated per request
  (or echoed from an inbound `X-Request-Id` when it's a safe value) and
  included in every log line for that request.
- `LOG_LEVEL` environment variable to configure the runtime log levels
  (`error,warn,log,debug,verbose,fatal`, comma-separated) without a code
  change; defaults to a sensible set per `NODE_ENV`.
- Structured JSON logging (one object per line: timestamp, level, message,
  context, request id) replacing Nest's default colorized text output.
- `GET /api/v1/health` now also checks Qdrant, not just the database.
- Chat retrieval's Qdrant search and OpenAI embeddings calls now time out
  (8s each) and retry once on a transient failure (a timeout, a network
  error, a 5xx, or a 429) instead of a hung or flaky upstream call hanging
  the whole chat request indefinitely.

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

### Removed

- Unused dependencies: `pdf-parse`, `uuid`, `@types/uuid`.
- Dead code: the no-op `TransformInterceptor`, the unused
  `common/exceptions/api.exceptions.ts` exception classes, the unused
  `common/filters/index.ts` barrel, and unused chat response DTOs.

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
  that happened *after* the Supabase account was already gone left the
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

### Security

- CI now runs ESLint, a Prettier format check, and `npm audit
  --omit=dev --audit-level=high` on every push to `main`/`development`
  and every pull request, alongside the existing build and test steps
  (now run with coverage enforcement). The `lint` script's glob was also
  fixed — it pointed at a `test/` directory that doesn't exist in this
  project, so it silently linted nothing before.
