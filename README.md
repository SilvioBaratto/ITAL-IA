# ITAL-IA

**Live:** [italia.silviobaratto.com](https://italia.silviobaratto.com)

A chatbot that knows about Italian regions. You ask it about food, events, places to visit, or local culture, and it answers using a scraped knowledge base for that region. Responses stream in real time via SSE.

Currently covers Friuli Venezia Giulia. More regions to come.

## What it does

- Chat with a RAG assistant that pulls from a per-region knowledge base (researched, chunked, stored in Qdrant)
- Supabase Auth handles login, JWT validation, token refresh
- Works on mobile and desktop (tested with Playwright on both viewports)

## Tech Stack

| Layer          | Technology                             |
| -------------- | -------------------------------------- |
| Backend        | NestJS 11, Prisma ORM, Zod validation  |
| Frontend       | Angular 22, Angular Material 3, Signals |
| Database       | Supabase (PostgreSQL)                  |
| Vector Search  | Qdrant (`italia-kb` collection)        |
| AI/LLM         | LangChain/LangGraph, OpenAI chat and embeddings |
| Infrastructure | Docker, Vercel, GitHub Actions CI/CD   |

## Getting Started

### Prerequisites

- Node.js 24
- Docker & Docker Compose (optional, for containerized development)
- A [Supabase](https://supabase.com) project
- API keys: OpenAI, Qdrant

### Setup

1. **Clone the repository**

```bash
git clone https://github.com/SilvioBaratto/italia.git
cd italia
```

2. **Configure environment variables**

```bash
cp api/.env.example api/.env
```

Fill in the required values:

| Variable                   | Description                       |
| -------------------------- | --------------------------------- |
| `DATABASE_URL`             | Supabase pooled connection string |
| `DIRECT_URL`               | Supabase direct connection string |
| `SUPABASE_URL`             | Supabase project URL              |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase anon/public key          |
| `OPENAI_API_KEY`           | OpenAI API key (chat, embeddings) |
| `QDRANT_URL`               | Qdrant instance URL               |
| `QDRANT_API_KEY`           | Qdrant API key                    |

3. **Run with Docker** (recommended)

```bash
docker compose up -d --build
```

Or **run each service locally**:

```bash
# Backend
cd api
npm install
npx prisma generate
npm run start:dev          # http://localhost:3005

# Frontend (in a separate terminal)
cd frontend
npm install --legacy-peer-deps
npm start                  # http://localhost:4200
```

4. **Apply database migrations**

```bash
cd api
npx prisma migrate deploy
```

### Services

| Service            | URL                        |
| ------------------ | -------------------------- |
| Frontend           | http://localhost:4200      |
| API                | http://localhost:3005      |
| API Docs (Swagger) | http://localhost:3005/docs |

With Docker Compose the API is published on port 50993 instead of 3005; the frontend container
proxies `/api/` to it.

## Architecture

```
italia/
├── api/                           # NestJS backend
│   ├── src/
│   │   ├── modules/
│   │   │   ├── auth/              # Supabase JWT guard (global), /auth/me, account deletion
│   │   │   ├── chatbot/           # RAG pipeline (LangGraph) + SSE streaming
│   │   │   ├── llm/               # Shared chat model factory
│   │   │   ├── region/            # Region list endpoint (cached)
│   │   │   ├── comune/            # Comune list and nearest comune
│   │   │   ├── poi/               # Points of interest lookup
│   │   │   ├── saved-items/       # Bookmarks with async POI linking
│   │   │   ├── qdrant/            # Vector similarity search wrapper
│   │   │   └── health/            # Health check
│   │   ├── prisma/                # Global PrismaService (PrismaPg adapter for Supabase)
│   │   ├── common/                # @Public(), @CurrentUser(), exception filters, logging
│   │   └── serverless.ts          # Vercel entry point (singleton Express across cold starts)
│   ├── prisma/schema.prisma       # Region, PointOfInterest, SavedItem, Comune
│   └── scripts/                   # KB ingestion: chunk-kb.ts, upload-to-qdrant.ts, seed-comuni.ts
├── frontend/                      # Angular SPA
│   ├── src/
│   │   ├── app/
│   │   │   ├── auth/              # Sign-in, forgotten and new password
│   │   │   ├── pages/
│   │   │   │   ├── chatbot/       # Main chat page (streaming, bookmarks, follow-up suggestions)
│   │   │   │   ├── italiapedia/   # Regions, places by category, place detail
│   │   │   │   ├── saved/         # Saved items with filters, detail in a sheet or dialog
│   │   │   │   ├── profile/       # User info, account deletion
│   │   │   │   └── not-found/     # 404
│   │   │   ├── services/          # account, auth, chat (SSE), chat-actions, explore, geolocation,
│   │   │   │                      # italiapedia, region, saved-items, theme, toast
│   │   │   ├── guards/            # authGuard, guestGuard
│   │   │   ├── interceptors/      # Bearer token injection, 401 refresh + retry
│   │   │   ├── models/            # TypeScript interfaces
│   │   │   └── shared/            # layout, navigation, sidebar, pickers, cards, pipes
│   │   ├── assets/explore/        # Per-region quick-prompt JSON files
│   │   ├── styles/                # SCSS partials
│   │   └── theme.scss             # Angular Material 3 theme
│   └── e2e/                       # Playwright tests (desktop + mobile)
├── kb/                            # Offline knowledge base; kept in a private repository, gitignored
└── docker-compose.yml             # api:50993 + frontend:4200 (nginx proxy)
```

### How the chat works

All routes sit behind `/api/v1` and require a Supabase JWT unless marked `@Public()`.

Request flow: Helmet -> CORS -> ThrottlerGuard (100 req/60s) -> SupabaseAuthGuard -> ZodValidationPipe -> route handler -> exception filters

Chat flow, a LangGraph `StateGraph`: user query -> classify (picks POI categories + optional comune) -> retrieve (OpenAI embedding, then Qdrant cosine search on `italia-kb`, top 5, score-thresholded, filtered by region + classified categories + optional comune) -> generate (structured answer) -> SSE stream to client

The frontend reads the SSE stream with a raw `fetch` + `ReadableStream` (not HttpClient). On 401 it refreshes the token and retries once.

### Knowledge base ingestion

Offline, two-step pipeline:

```
kb/run-deep-research.py -> kb/{region}/{CATEGORY}/.comuni/{comune}.md (one per comune)
  -> api/scripts/chunk-kb.ts -> chunkPage -> kb/chunked/{region}/{category}/{comune}.json
                              -> kb/chunked/all-chunks.json
  -> api/scripts/upload-to-qdrant.ts -> OpenAI embeddings (batches of 16)
                                      -> Qdrant upsert (italia-kb, cosine,
                                         region + category + comune_name filterable)
```

### Database

Prisma models: `Region` (20 Italian regions with `hasKb` flag), `PointOfInterest` (canonical places linked to a region), `SavedItem` (user bookmarks with best-effort POI linking) and `Comune`. Chat history lives only in the open session and is not stored.

## Development

### Backend

```bash
cd api
npm run start:dev              # Dev server with hot reload
npm test                       # Run Jest tests
npm run test:cov               # Coverage report
npx prisma migrate dev         # Create + apply migration
npx prisma studio              # Visual database editor
```

### Frontend

```bash
cd frontend
npm start                                       # Dev server on :4200
npm test -- --watch=false                       # Unit tests (Vitest)
npm run build -- --configuration=production
npm run format                                  # Prettier
npx playwright test                             # E2E tests (desktop + mobile)
```

The browser tests fake the API and Supabase, so they need no backend or account. Set `E2E_PORT` to
run them on another port than 4200, which is necessary when another checkout already serves it. Set
`SHOTS_SET` to a folder name to have `e2e/visual.spec.ts` write screenshots into
`frontend/e2e-screenshots/<name>/`. More in [frontend/README.md](frontend/README.md).

### Knowledge Base

```bash
# 1. Generate per-comune research (run from repo root)
python kb/run-deep-research.py --region friuli-venezia-giulia --category RESTAURANT --per-comune

# 2. Chunk with the LLM
cd api && npx ts-node -r tsconfig-paths/register scripts/chunk-kb.ts

# 3. Embed + upload to Qdrant
npx ts-node -r tsconfig-paths/register scripts/upload-to-qdrant.ts
```

## Deployment

Deploys to Vercel via GitHub Actions. Pushing to `main` deploys both the API and frontend automatically.

## License

MIT
