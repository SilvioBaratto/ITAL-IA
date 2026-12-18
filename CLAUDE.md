# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Full-stack Italy regional discovery chatbot. NestJS 12 backend, Angular 21 frontend, Supabase (PostgreSQL + Auth), Qdrant vector DB, LangChain/LangGraph for LLM integration. Currently covers Friuli Venezia Giulia. No local database — everything hits hosted Supabase.

Live at [italia.silviobaratto.com](https://italia.silviobaratto.com).

## Build and run

```bash
# Full stack via Docker
docker compose up -d --build

# Or run separately:
cd api && npm run start:dev          # Backend on :3005
cd frontend && ng serve              # Frontend on :4200
```

### API commands

```bash
cd api
npm test                             # Jest unit tests
npm run test:watch                   # Watch mode
npm run test:cov                     # Coverage
npm run build                        # Production build (nest build)
npx prisma generate                  # Regenerate Prisma client
npx prisma studio                    # Visual DB editor
```

### Frontend commands

```bash
cd frontend
ng serve                             # Dev server on :4200
ng build --configuration=production
npx playwright test                  # E2E tests (desktop + mobile)
```

## Backend architecture (`api/`)

NestJS modular app. Entry point: `main.ts` (port 3005 locally; on Vercel the NestJS framework preset runs the same file as one function). `app.setup.ts` holds the HTTP wiring shared with the tests (`configureApp`, `answerUnmatchedRequests`, `setupOpenApi`).

### Request pipeline

Helmet -> CORS -> JSON body parser (512 KiB; malformed JSON -> 400) -> `/api/v1` prefix -> `nestjs-pino` request logger (assigns `X-Request-Id`; every log line in the request carries `req.id`) -> ThrottlerGuard (100 req/60s, keyed on the client address behind `TRUST_PROXY_HOPS` proxies) -> AccessTokenGuard (global; checks the bearer token through the `ACCESS_TOKEN_VERIFIER` port: 401 for a rejected token, 503 when Supabase Auth is unreachable; bypass with `@Public()`) -> native Standard Schema validation pipe (`createSchemaValidationPipe`, global `APP_PIPE`) -> route handler -> native Standard Schema serializer (`StandardSchemaSerializerInterceptor`, global `APP_INTERCEPTOR`) -> HttpExceptionFilter + PrismaClientExceptionFilter. Any other path outside `/api/v1` except `/docs` answers a JSON 404.

### Modules

- **auth** — the global `AccessTokenGuard` (`src/common/auth/`) reads the bearer token and checks it through the `ACCESS_TOKEN_VERIFIER` port, which `AuthService` implements with one `supabase.auth.getUser()` call bounded at 5 s. A token Supabase rejects is a 401; a Supabase outage (network failure, timeout, 5xx, 429) is a 503, so an outage does not log users out. The identity lands on `req.user` as `AuthenticatedUser` (`{ id, email?, roles }`); read it with `@CurrentUser()`. `GET /auth/me` returns `{ id, email | null, roles }`. `AccountService` deletes an account: it checks for the service-role client first, then removes the user's saved items, then the Supabase account last, so a missing `SUPABASE_SERVICE_ROLE_KEY` deletes nothing and a mid-failure leaves the account intact and retryable. No role-based authorization: ITAL-IA has one kind of user, and user data is scoped to its owner.
- **chatbot** — the RAG pipeline, driven by a LangGraph `StateGraph` (`graph/chat-graph.service.ts`): classify -> retrieve (Qdrant cosine search, top-k from `QDRANT_SEARCH_LIMIT` (5 in `.env.example`), score >= threshold from `QDRANT_SCORE_THRESHOLD` (0.30 in `.env.example`), `italia-kb` collection; relaxes the category filter and retries once if the filtered search starves) -> generate -> SSE stream. Classification and generation are one-shot `withStructuredOutput` calls against `ChatOpenAI` (OpenAI `gpt-5.2`, built by `llm/chat-model.factory.ts`). The generate step's structured output is a `RagAnswerLlm` (Zod schema in `graph/schemas/rag-answer.schema.ts`) with text, images, links, map_links, tables, sources, and item_categories.
- **region** — returns all 20 regions with `hasKb` flag. Cache-Control: 24hr (`s-maxage=86400`) with 7-day stale-while-revalidate.
- **poi** — points of interest lookup, filterable by region and category (20 categories). Cache-Control: 1hr (`s-maxage=3600`) with 1-day stale-while-revalidate.
- **saved-items** — user bookmarks. Upsert with async best-effort POI linking (case-insensitive name match against PointOfInterest table, non-blocking). Each successful upsert and delete writes one audit record (`saved-item.upsert` / `saved-item.delete`) through `AuditLogger` (`src/common/audit/`).
- **qdrant** — wraps `@qdrant/js-client-rest`. `embed()` POSTs to the OpenAI `/v1/embeddings` endpoint with `text-embedding-3-large` (3072-dim, via `OPENAI_API_KEY` / `OPENAI_EMBEDDINGS_MODEL`, optional `OPENAI_BASE_URL`), with a runtime guard that throws if the returned vector length != `OPENAI_EMBEDDINGS_DIM`. `search()` does cosine similarity with optional region filter.
- **health** — `@Public()`, checks the DB with `SELECT 1` and Qdrant via `isHealthy()`; returns HTTP 503 (instead of 200) when either dependency is down.

### Database (Prisma)

Models: `Region`, `PointOfInterest`, `SavedItem`, `Comune`. Chat history is ephemeral and in-session only — not persisted. PrismaService uses the PrismaPg adapter for Supabase connection pooling, reading the connection URL and pool settings via a typed `ConfigService<BaseEnv, true>` and always verifying TLS against the pinned Supabase root CA (`src/prisma/prisma-ssl.util.ts`). Zod schemas auto-generated from Prisma via `prisma-zod-generator` for DTO validation.

Path aliases in `tsconfig.json`: `@/*` -> `src/*`, `@generated/prisma`, `@generated/zod`.

### LangChain/LangGraph

- `src/modules/llm/chat-model.factory.ts` — `createChatModel()`, the shared `ChatOpenAI` factory (OpenAI `gpt-5.2`, Responses API, ZDR enabled). Every runtime and ingestion call site builds its model through this factory, not by constructing `ChatOpenAI` directly.
- `src/modules/chatbot/graph/` — the runtime chat pipeline: `chat-graph.service.ts` (the `StateGraph` wiring classify -> retrieve -> generate), `chat-graph.state.ts` (graph state + node-name constants), `nodes/` (one file per node), `prompts/` (ported prompt builders), `schemas/` (the Zod structured-output contracts for query classification and the rich chat response), and `rag-answer-stream.assembler.ts` (turns the graph's streamed events into SSE chunks).
- `scripts/llm/` — the two ingestion-time structured-output calls: `chunk-page.ts` (`chunkPage()`) and `extract-pois.ts` (`extractPois()`). Both are one-shot `withStructuredOutput` calls built on a `ChatOpenAI` from `createIngestionChatModel()` in the same folder.

## Frontend architecture (`frontend/`)

Angular 21 with standalone components, signals, OnPush change detection, zoneless (`provideZonelessChangeDetection`).

### State management

All state lives in signals. No external state library. Services hold shared state (`signal()`), components derive from it (`computed()`). The `SavedItemsService` uses a `Map<string, SavedItem>` with optimistic updates and rollback on error.

### Chat streaming

`ChatService.streamMessage()` uses raw `fetch` + `ReadableStream` to consume SSE from `/api/v1/chat/stream` (not HttpClient, because HttpClient doesn't support SSE streaming). Returns `Observable<StreamChunk>`. On 401, refreshes token and retries once.

### Key services

- **auth** — Supabase client wrapper. Signals: `isAuthenticated`, `isInitialized`, `currentUser`. Google OAuth login.
- **region** — holds 20 hardcoded regions as initial state, refreshes `hasKb` from API. Persists selected region to localStorage.
- **explore** — loads per-region quick-prompt JSON from `assets/explore/`. Falls back to `_default.json`.
- **saved-items** — signal-based store backed by API. Optimistic updates with rollback.
- **theme** — light/dark/system. Persisted to localStorage, applies `.dark` class to `<html>`.
- **mobile-chat-bridge** — decouples bottom tab bar from chatbot component. Suppresses nav auto-hide during programmatic scroll.

### Routing

Auth-protected shell (`LayoutComponent`) wraps `/` (chatbot), `/saved`, `/profile`. Guest routes: `/login`, `/auth/forgot-password`, `/auth/update-password`. Catch-all 404.

### Styling

Tailwind CSS v4, mobile-first. The `markdown.pipe.ts` transforms markdown to SafeHtml using `marked`, injecting `[N]` citation patterns as clickable `<sup>` links.

### E2E tests

Playwright in `e2e/`. Tests desktop (1280x720) and mobile (Pixel 5). Run with `npx playwright test`.

## Environment variables (`api/.env`)

Validated at start-up by `api/src/config/env.validation.ts`. The process refuses to start and names every missing or malformed key.

Required: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `OPENAI_API_KEY` (used by `createChatModel()`'s `ChatOpenAI` and by `QdrantService.embed()`), `OPENAI_EMBEDDINGS_MODEL` (`text-embedding-3-large`), `OPENAI_EMBEDDINGS_DIM` (3072), `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION_NAME`, `QDRANT_SCORE_THRESHOLD`, `QDRANT_SEARCH_LIMIT`.

Optional: `DIRECT_URL` (Supabase session pooler — needed by the Prisma CLI and `scripts/populate-pois.ts`, but not read by the running API), `SUPABASE_SERVICE_ROLE_KEY` (account deletion; without it `DELETE /auth/account` answers 500 and deletes nothing), `OPENAI_BASE_URL` (defaults to `https://api.openai.com/v1`), `OPENAI_CHAT_MODEL`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, `OLLAMA_BASE_URL`, `CORS_ORIGINS`, `LOG_LEVEL` (pino level, default `info`), `TRUST_PROXY_HOPS` (1), `API_DOCS_ENABLED` (unset: on except in production), `PORT` (3005), `NODE_ENV`, `DB_POOL_MAX` (10), `DB_CONNECT_TIMEOUT_MS` (5000), `DB_QUERY_TIMEOUT_MS` (15000).

A variable not declared in the schema is not loaded from `api/.env`; declare new ones there. Never add `sslmode`/`ssl`/other TLS query parameters to either connection URL — they are stripped before the URL reaches node-postgres, and TLS is always verified against the pinned Supabase root CA.

**`DATABASE_URL` vs `DIRECT_URL`** — runtime code uses `DATABASE_URL` (transaction pooler, port 6543) for efficient connection pooling across serverless cold starts. Prisma CLI commands (`migrate`, `db execute`) must use `DIRECT_URL` (session pooler, port 5432) because the transaction pooler hangs Prisma migrations indefinitely. See the "Database migrations" section below for the override pattern.

## Database migrations

**Do NOT use `npx prisma migrate dev`** on this project. It hangs because Supabase's pooler doesn't allow Prisma to create the shadow database it wants for diffing. The standard `migrate deploy` also targets `DATABASE_URL` (the 6543 pooler) which hangs Prisma migrations. The working pattern is to hand-write the migration SQL and apply it with `prisma db execute` against `DIRECT_URL`.

### Creating a new migration

1. **Edit `api/prisma/schema.prisma`** — add/remove/rename the fields you need.

2. **Create the migration folder and SQL file** by hand:
   ```
   api/prisma/migrations/{YYYYMMDDHHMMSS}_{short_name}/migration.sql
   ```
   Use a timestamp prefix newer than the most recent existing migration so Prisma applies it last. Write plain SQL — `ALTER TABLE`, `CREATE INDEX`, `ALTER TYPE ... ADD VALUE`, etc. Include a comment at the top explaining *why* the change is being made.

3. **Apply it to Supabase** using `DIRECT_URL` (the 5432 session pooler, NOT 6543):
   ```bash
   cd api
   DIRECT=$(grep '^DIRECT_URL=' .env | cut -d'=' -f2- | sed 's/^"//;s/"$//')
   DATABASE_URL="$DIRECT" npx prisma db execute \
     --file prisma/migrations/{folder}/migration.sql
   ```
   The `DATABASE_URL="$DIRECT"` override is load-bearing — without it, Prisma picks up the 6543 URL from `.env` via `prisma.config.ts` and hangs.

4. **Mark the migration as applied** in the `_prisma_migrations` bookkeeping table so future `prisma migrate status` runs reflect reality:
   ```bash
   DATABASE_URL="$DIRECT" npx prisma migrate resolve \
     --applied {migration_folder_name}
   ```

5. **Regenerate the Prisma client** (this one doesn't need the URL override — it doesn't talk to the DB):
   ```bash
   npx prisma generate
   ```

6. **Type-check** to catch any code that still references removed/renamed fields:
   ```bash
   npx tsc --noEmit
   ```

### Anatomy of the `api/prisma/migrations/` folder

- `migration_lock.toml` — tells Prisma this is a Postgres project. Required for any `prisma migrate diff --from-migrations` to work. Do not delete.
- `{timestamp}_{name}/migration.sql` — one folder per migration. Naming: `YYYYMMDDHHMMSS_snake_case_description`. Example: `20260409110000_remove_poi_neighborhood_latlng`.
- `_prisma_migrations` (in the database, not the folder) — Prisma's bookkeeping table listing which migrations have been applied. Updated by `migrate resolve`.

### Example: dropping columns

```sql
-- api/prisma/migrations/20260409110000_remove_poi_neighborhood_latlng/migration.sql
-- Rationale: the deep-research KB doesn't provide per-venue coordinates and
-- rarely names a quartiere. Dropping the nullable placeholders.

ALTER TABLE "points_of_interest" DROP COLUMN "neighborhood";
ALTER TABLE "points_of_interest" DROP COLUMN "latitude";
ALTER TABLE "points_of_interest" DROP COLUMN "longitude";
```

### When `prisma migrate dev` would be fine

On a local (non-Supabase) Postgres where the user has CREATE DATABASE privileges, `prisma migrate dev` works normally — it creates a shadow DB, diffs, and applies. This project doesn't have that option because all environments (dev/prod) hit hosted Supabase through the pooler. If someone ever sets up a local Postgres for offline work, they could use `migrate dev` against that one, then hand-port the generated SQL into the `api/prisma/migrations/` folder for Supabase.

## Conventions

- Angular: standalone components (don't set `standalone: true`, it's the default), `inject()` not constructor injection, `input()`/`output()` not decorators, native control flow (`@if`, `@for`, `@switch`), `ChangeDetectionStrategy.OnPush` on every component
- DTOs: `Create<Entity>Dto`, `Update<Entity>Dto`, `<Entity>ResponseDto` pattern — Zod schemas, with Nest 12's native Standard Schema validation (`@Body({schema})`/`@Query({schema})`/`@Param({schema})`) and serialization (`@ResponseSchema`); no `nestjs-zod`
- API routes: all under `/api/v1`, protected by default, opt-out with `@Public()`
- Frontend npm: use `--legacy-peer-deps` flag

## KB ingestion (offline)

```bash
cd api
# 1. Chunk the deep-research KB via LangChain (all regions + categories)
npx ts-node -r tsconfig-paths/register scripts/chunk-kb.ts
# or scope to one region/category:
npx ts-node -r tsconfig-paths/register scripts/chunk-kb.ts --region friuli-venezia-giulia --category RESTAURANT

# 2. Embed + upload to Qdrant (wipes and recreates the collection)
npx ts-node -r tsconfig-paths/register scripts/upload-to-qdrant.ts
```

Pipeline: `kb/{region-slug}/{CATEGORY}/.comuni/{comune-slug}.md` (produced by `kb/run-deep-research.py`) → `chunkPage` (`scripts/llm/chunk-page.ts`) → `kb/chunked/{region}/{category}/{comune}.json` → aggregated into `kb/chunked/all-chunks.json` → OpenAI embeddings (batches of 16) → Qdrant upsert (`italia-kb`, cosine, vector size from `OPENAI_EMBEDDINGS_DIM`). Every vector carries `region`, `category`, `comune_name`, `province` in its payload for multi-field filtering at retrieval time.

## Deployment

Vercel via GitHub Actions. Pushing to `main` deploys both API and frontend. Vercel's NestJS framework preset runs `api/src/main.ts` as one function.
