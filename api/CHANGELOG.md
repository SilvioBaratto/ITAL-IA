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

### Changed

- Response bodies for the saved-items, POI, region, and health endpoints
  are now validated and documented via Zod DTOs (`@ZodResponse`), so a
  future field rename or removal in the underlying data is caught instead
  of silently changing the API's response shape.
- Unexpected server errors (previously forwarded verbatim, including stack
  traces and Prisma internals) now return a generic message to API
  clients; the real error is still logged server-side.
- URL fields (`website`, image/maps links) now accept only `http:`/`https:`
  schemes, rejecting `javascript:`/`data:` values.
- Database connections now verify the Supabase server's TLS certificate
  against a pinned root CA, instead of disabling certificate verification.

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
