# CLAUDE.md

This file provides guidance to Claude Code when working with this NestJS API.

## Build and run

```bash
npm install
npm run start:dev                # Dev server on :3005
npm run start:debug              # Dev with debugger
npm run build                    # Production build (nest build)
npm test                         # Jest unit tests
npm run test:watch               # Watch mode
npm run test:cov                 # Coverage report
npx prisma generate              # Regenerate Prisma client
npx prisma studio                # Visual DB editor
```

Migrations are hand-written SQL applied with `prisma db execute`, not `prisma migrate dev`/`deploy` — see root `CLAUDE.md`'s "Database migrations" section for the procedure and why.

## Architecture

NestJS 12 app with one entry point, `main.ts` (port 3005 locally; Vercel's NestJS preset runs it too). HTTP wiring lives in `app.setup.ts`.

### Request pipeline

Helmet -> CORS -> JSON body parser (512 KiB; malformed JSON -> 400) -> `/api/v1` prefix -> `nestjs-pino` request logger (assigns `X-Request-Id`; every log line in the request carries `req.id`) -> ThrottlerGuard (100 req/60s, keyed on the client address behind `TRUST_PROXY_HOPS` proxies) -> AccessTokenGuard (global; checks the bearer token through the `ACCESS_TOKEN_VERIFIER` port: 401 for a rejected token, 503 when Supabase Auth is unreachable; bypass with `@Public()`) -> native Standard Schema validation pipe (`createSchemaValidationPipe`, global `APP_PIPE`) -> route handler -> native Standard Schema serializer (`StandardSchemaSerializerInterceptor`, global `APP_INTERCEPTOR`) -> HttpExceptionFilter + PrismaClientExceptionFilter. Any other path outside `/api/v1` except `/docs` answers a JSON 404.

### Modules

`auth`, `chatbot`, `region`, `poi`, `saved-items`, `qdrant`, `health`. See root `CLAUDE.md` for details on each.

### Key patterns

- **Database**: PrismaService (extends PrismaClient with PrismaPg adapter for Supabase pooling), built from a typed `ConfigService<BaseEnv, true>` — `DB_POOL_MAX`/`DB_CONNECT_TIMEOUT_MS`/`DB_QUERY_TIMEOUT_MS` set the pool size and client-side timeouts, and TLS is always the pinned Supabase root CA regardless of what the connection URL asks for (`src/prisma/prisma-ssl.util.ts`). PrismaModule is `@Global()`.
- **Models**: `prisma/schema.prisma` — Region, PointOfInterest, SavedItem, Comune. Regenerate with `npx prisma generate`.
- **DTOs**: `Create<Entity>Dto` / `Update<Entity>Dto` / `<Entity>ResponseDto`. Zod schemas, validated and serialized via Nest 12's native Standard Schema support (`@Body({schema})`/`@ResponseSchema`); no `nestjs-zod`.
- **LangChain/LangGraph**: `src/modules/llm/chat-model.factory.ts` builds every runtime and ingestion `ChatOpenAI` (`gpt-5.2`). The runtime chat pipeline lives in `src/modules/chatbot/graph/` as a LangGraph `StateGraph` (classify -> retrieve -> generate), with Zod schemas for the classification and generation structured-output calls.
- **Configuration**: `src/config/env.base.ts` holds the keys shared by every variant and `createEnvValidator`; `src/config/env.validation.ts` holds this API's own keys, its `validate` function and the `Env` type. Validated at boot (`ConfigModule.forRoot({ validate })`); a variable not declared in that schema is not loaded from `.env`.
- **Logging**: `nestjs-pino`, configured in `src/config/logger.config.ts`. Keep logging through `new Logger(Class.name)` from `@nestjs/common`: inside a request every line carries `req.id` (the `X-Request-Id` value) without passing it around. Pass an error as `{ err }` in the first argument; a second argument that is not a stack string is dropped.
- **Path aliases**: `@/*` -> `src/*`, `@generated/prisma`, `@generated/zod`.
- **Auth**: one global guard, `AccessTokenGuard` in `src/common/auth/`; opt a route out with `@Public()`. `@CurrentUser()` returns `AuthenticatedUser | undefined`: a protected handler that needs the user throws 401 on `undefined` instead of assuming it (see `CurrentUserController`). There is no role-based authorization: access to user data is scoped by owner id in the service queries.
- **Audit trail**: `AuditLogger.record(action, resourceId, actorId)` from `src/common/audit/` (import `AuditModule`). Call it after a state change on user data has succeeded, never before; pass ids only, never an email. The line is pinned at `info`, so `LOG_LEVEL` cannot silence it. Actions in use: `saved-item.upsert`, `saved-item.delete`, `account.purge-saved-items`, `account.delete`.
