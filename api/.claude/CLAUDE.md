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

NestJS 12 app with two entry points: `main.ts` (local, port 3005) and `serverless.ts` (Vercel, singleton Express).

### Request pipeline

Helmet -> CORS -> `/api/v1` prefix -> RequestIdMiddleware -> LoggingMiddleware -> ThrottlerGuard (100 req/60s) -> SupabaseAuthGuard (global, bypass with `@Public()`) -> native Standard Schema validation pipe (`createSchemaValidationPipe`, global `APP_PIPE`) -> route handler -> native Standard Schema serializer (`StandardSchemaSerializerInterceptor`, global `APP_INTERCEPTOR`) -> HttpExceptionFilter + PrismaClientExceptionFilter

### Modules

`auth`, `chatbot`, `region`, `poi`, `saved-items`, `qdrant`, `health`. See root `CLAUDE.md` for details on each.

### Key patterns

- **Database**: PrismaService (extends PrismaClient with PrismaPg adapter for Supabase pooling). PrismaModule is `@Global()`.
- **Models**: `prisma/schema.prisma` — Region, PointOfInterest, SavedItem, Comune. Regenerate with `npx prisma generate`.
- **DTOs**: `Create<Entity>Dto` / `Update<Entity>Dto` / `<Entity>ResponseDto`. Zod schemas, validated and serialized via Nest 12's native Standard Schema support (`@Body({schema})`/`@ResponseSchema`); no `nestjs-zod`.
- **LangChain/LangGraph**: `src/modules/llm/chat-model.factory.ts` builds every runtime and ingestion `ChatOpenAI` (`gpt-5.2`). The runtime chat pipeline lives in `src/modules/chatbot/graph/` as a LangGraph `StateGraph` (classify -> retrieve -> generate), with Zod schemas for the classification and generation structured-output calls.
- **Path aliases**: `@/*` -> `src/*`, `@generated/prisma`, `@generated/zod`.
