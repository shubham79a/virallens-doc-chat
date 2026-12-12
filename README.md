# ViralLens — Tenant-Isolated RAG Document Chat

ViralLens is a full-stack TypeScript monorepo for chatting with private PDF documents. It combines table-aware PDF transcription, hybrid `pgvector` + PostgreSQL full-text retrieval, atomic document versioning, strict SQL-level tenant isolation, and SSE-streamed answers with clickable page-level citations.

---

## Overview & Architecture

- **Frontend (`apps/web`)**: Next.js 15 (App Router) + TypeScript + Tailwind CSS
  - `/` — 5-section SaaS landing page with auth-aware navigation and direct contact options
  - `/login` & `/signup` — HTTP-only cookie JWT authentication with live API health status
  - `/chat` — Protected two-pane workspace (Document Library with 2.5s status polling, Conversation History & Streaming Chat, and Citation Source Inspector drawer)
- **Backend (`apps/api`)**: Express + TypeScript + Prisma 6 (`^6.19.0`) + Zod
  - REST endpoints for auth (`/api/auth/*`), health (`/api/health`), documents & versions (`/api/documents/*`), and conversations (`/api/conversations/*`)
  - SSE streaming chat endpoint (`POST /api/chat`) emitting `meta`, `token`, `citations`, `done`, and `error` events
- **AI & Search**:
  - **Transcription, Summary & Chat Synthesis**: Google Gemini (`gemini-3.5-flash-lite` primary, `gemini-3-flash-preview` fallback)
  - **Embeddings**: `gemini-embedding-001` (`1536` dimensions)
  - **Database**: PostgreSQL 17 (`pgvector/pgvector:pg17`) storing `vector(1536)` embeddings and `tsvector` GIN-indexed full-text search columns

```text
+-----------------------------------------------------------------------+
|                         apps/web (Next.js 15)                         |
|   / (Landing)   |   /login & /signup   |   /chat (Docs, SSE, Drawer)  |
+-----------------------------------+-----------------------------------+
                                    |  HTTP + Cookies (credentials: include)
                                    v  REST + Server-Sent Events (SSE)
+-----------------------------------------------------------------------+
|                       apps/api (Express + Prisma 6)                   |
|  Auth Middleware  |  StorageService  |  Ingestion  |  Hybrid RAG/SSE  |
+---------+--------------------+---------------------+------------------+
          |                    |                     |
          v                    v                     v
+------------------+  +------------------+  +---------------------------+
| Local Disk       |  | Google Gemini    |  | PostgreSQL 17 + pgvector  |
| uploads/<userId> |  | 3.5 Flash-Lite   |  | vector(1536) + tsvector   |
+------------------+  | Embedding-001    |  | Strict WHERE user_id = $1 |
                      +------------------+  +---------------------------+
```

---

## Quickstart

### 1. Configure Environment Variables

Copy `.env.example` to `.env` at the repository root and set your `GEMINI_API_KEY` (and a strong `JWT_SECRET` for production):

```powershell
cp .env.example .env
```

Key variables in `.env.example`:

| Variable | Default / Example | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5434/virallens?schema=public` | Local PostgreSQL connection string |
| `PORT` | `4000` | Express API port |
| `JWT_SECRET` | `change-me-to-a-long-random-secret` | Signs HTTP-only auth cookies |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed frontend origin |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | API base URL used by `apps/web` |
| `GEMINI_API_KEY` | `""` | Google AI Studio API key (required for ingestion & chat) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Primary Gemini generation model |
| `GEMINI_FALLBACK_MODEL` | `gemini-3-flash-preview` | Automatic fallback on `503` / `404` |

### 2. Option A — One-Command Docker Stack

Starts PostgreSQL (`pgvector`), runs Prisma migrations, builds and boots `api` (`:4000`) and `web` (`:3000`):

```powershell
docker compose up --build
```

### 3. Option B — Local Development

```powershell
# 1. Start PostgreSQL 17 + pgvector on port 5434
docker compose up -d db

# 2. Install workspace dependencies
npm install

# 3. Apply database migrations & generate Prisma client
cd apps/api
npx prisma migrate dev
cd ../..

# 4. Run API and Web dev servers (in separate terminals)
npm run dev:api
npm run dev:web
```

### 4. Build & Test Verification

```powershell
# Run TypeScript builds and unit/route tests across both workspaces
npm run build
npm test
```

---

## Core Engineering & Security Decisions

1. **SQL-Level Multi-Tenant Isolation**
   - Every document query, version lookup, conversation query, and hybrid search enforces `user_id = $currentUserId` directly inside the PostgreSQL `WHERE` clause.
   - Hybrid retrieval (`apps/api/src/services/retrieval.ts`) filters `c."user_id" = $userId AND v."is_active" = true AND v."status" = 'READY'` before ranking—never post-filtering in application memory after top-K retrieval.

2. **Table-Aware Markdown PDF Chunking**
   - `transcribePdfToMarkdown` (`apps/api/src/services/ingestion.ts`) transcribes PDFs page-by-page with explicit `<!-- PAGE X -->` markers and valid Markdown tables (`| col |`).
   - `chunkMarkdownByPage` tracks `pageNumber` per marker, targets ~900 characters with ~150 characters overlap for prose, and **never splits a Markdown table mid-row**. When a large table exceeds the chunk limit, it splits only at row boundaries and prepends the table header and `| --- |` separator row to each continuation chunk.

3. **Atomic Document Versioning & Cascading Hard Deletes**
   - `POST /api/documents/:id/versions` processes the new PDF asynchronously while keeping the existing version active. Once transcription and embedding succeed, a single `prisma.$transaction` marks prior versions `isActive = false`, deletes superseded `DocumentChunk` rows, inserts new chunks via parameterized `$executeRaw`, and activates the new version (`isActive = true`, `status = 'READY'`), then removes superseded files from storage. If ingestion fails, only the new version is marked `FAILED`.
   - `DELETE /api/documents/:id` verifies ownership (`404` if not owned), deletes all version files via `StorageService`, and deletes the `Document` row so `ON DELETE CASCADE` wipes all versions and chunks.

4. **Grounded Citations, Abstention Gate & Prompt-Injection Defense**
   - **Abstention Gate** (`apps/api/src/services/rag.ts`): If 0 chunks match or the highest semantic similarity falls below `0.32`, LLM synthesis is skipped and the API streams `"I couldn't find information about that in your uploaded documents."` with `citations: []`.
   - **Prompt-Injection Defense**: Retrieved chunks are wrapped in `<untrusted_document_context index="1" title="..." version="1" page="2">...</untrusted_document_context>` delimiters, and the system instruction directs Gemini to treat document text strictly as passive data.
   - **Citation Mapping**: Inline `[1]`, `[2]` markers are mapped back to `{ index, documentId, documentTitle, versionNumber, pageNumber, excerpt }`.

---

## Key Trade-Offs & What Was Left Out

- **In-Process Async Ingestion vs. BullMQ/Redis Queue**: Document ingestion runs asynchronously inside the Express process (`void ingestVersion(...)`) to keep infrastructure minimal (`db` + `api` + `web`). A production deployment with high upload concurrency would move ingestion to a dedicated worker queue.
- **Local Disk Storage vs. S3/R2**: Raw PDFs are stored under `apps/api/uploads/<userId>/` behind a `StorageService` interface (`apps/api/src/services/storage.ts`) so swapping to S3 or Cloudflare R2 requires only a new adapter implementation.
- **Full-Document Markdown Extraction vs. PDF Bounding-Box Highlights**: Page-level citations (`Page X` + verbatim excerpt) are extracted via Markdown page markers rather than rendering a PDF canvas with coordinate bounding boxes.
- **No Cross-Encoder Reranker**: Hybrid scoring combines `pgvector` cosine similarity (`0.75`) and `ts_rank_cd` (`0.25`) directly in PostgreSQL to keep retrieval latency low within the 48-hour scope.

---

## Product & Operational Risks

- **Free-Tier LLM Rate Limits (`429`) & Demand Spikes (`503`)**: Mitigated in `apps/api/src/lib/gemini.ts` using `withGeminiRetry` (up to 4 attempts with exponential backoff `1.5s -> 3s -> 6s -> 12s` + jitter), `withModelFallback` (automatic single retry on `GEMINI_FALLBACK_MODEL` for `503`/`404`), and `formatGeminiErrorMessage` to extract clean human-readable messages from raw JSON error payloads.
- **Latency on Very Large Scanned PDFs**: Full-document multimodal transcription scales with page count; large scanned PDFs can take tens of seconds to reach `READY` status (handled via `202 Accepted` + 2.5s frontend polling).
- **Wide Financial Tables**: While rows are never split mid-row and headers repeat on multi-chunk tables, very wide tables with many columns can still produce long individual row strings.

---

## AI Workflow & Caught Mistakes

The project was built in vertical slices guided by [AGENTS.md](file:///s:/Shubham/Shubham%20Nolan/Project%20Dev/Assignment%20Placement/virallens-doc-chat/AGENTS.md):

1. **Monorepo, Docker & Auth**: Root `docker-compose.yml`, Prisma 6 schema with `pgvector` extension migration, HTTP-only cookie JWT auth, and Next.js `/login` + `/signup` scaffolding.
2. **Ingestion & Versioning**: `StorageService`, `gemini` PDF transcription, `chunkMarkdownByPage`, `1536`-dim embeddings, auto-summary/starter questions, and atomic version swap + hard delete routes.
3. **Hybrid RAG & SSE Chat**: Parameterized `pgvector` + `tsvector` retrieval, abstention gate, `<untrusted_document_context>` prompt-injection defense, and `/api/chat` SSE streaming.
4. **Frontend Workspace & Landing Page**: `/chat` two-pane workspace with polling, citation pills, and Source Inspector drawer, plus the 5-section SaaS landing page on `/` and updated auth pages.

### Concrete Issues Caught & Fixed During Development

1. **Deprecated `gemini-2.5-flash` (404) & `503 UNAVAILABLE` Spikes**: New Google AI Studio keys returned `404` for `gemini-2.5-flash`, and `gemini-3.5-flash-lite` intermittently returned `503 UNAVAILABLE` JSON errors. Fixed by extracting `apps/api/src/lib/gemini.ts` with `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_FALLBACK_MODEL` (`gemini-3-flash-preview`), exponential backoff + jitter, and JSON error unwrapping.
2. **Multi-Stage Docker Build Stalls from Duplicate `npm install`**: Both `apps/api/Dockerfile` and `apps/web/Dockerfile` originally ran `npm install` in `builder` and `npm install --omit=dev` in `runner` (4 parallel installs during `docker compose up --build`). Fixed by consolidating `npm install --no-audit --no-fund` to run once in `builder`, copying `node_modules` directly into `runner`, and switching to `node:20-slim` with `openssl` for fast Prisma engine setup.
