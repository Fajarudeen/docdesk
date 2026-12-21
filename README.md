# DocDesk

Upload your documents, ask questions, and get answers with numbered citations that link to the exact passages.

> **Screenshot placeholder:** save a screenshot of the chat as `docs/screenshot.png`, then replace this line with `![DocDesk](docs/screenshot.png)`.

## How it works

1. **Upload.** A PDF, Markdown or text file goes to the API, which queues an ingest job.
2. **Index.** A separate worker extracts the text, splits it into overlapping chunks (about 1,200 characters), embeds each chunk locally and stores it in PostgreSQL with pgvector.
3. **Retrieve.** A question is embedded and matched two ways at once: vector similarity (meaning) and Postgres full-text search (exact words). The two scores are blended and the best 6 chunks are kept.
4. **Answer.** The chunks go to Claude as numbered sources. Claude streams its answer over Server-Sent Events and cites sources as `[1]`, `[2]`. The server maps each `[n]` back to a stored chunk, and clicking a citation in the UI shows that passage.

```mermaid
flowchart LR
  Web["Next.js web app"] -- "upload" --> API
  Web -- "question (SSE stream back)" --> API
  API["Express API"] -- "enqueue ingest job" --> Redis[("Redis + BullMQ")]
  Redis --> Worker["Ingest worker"]
  Worker -- "chunks + embeddings" --> PG[("PostgreSQL + pgvector")]
  API -- "hybrid search" --> PG
  API -- "numbered sources" --> Claude["Claude API"]
  Claude -- "streamed answer" --> API
```

## Stack

- **API:** Node.js 22, TypeScript, Express, zod for validation, `express-rate-limit`
- **Queue:** BullMQ + Redis; ingestion runs in its own worker process
- **Database:** PostgreSQL 16 with pgvector (HNSW index) and a generated `tsvector` column for full-text search
- **Embeddings:** all-MiniLM-L6-v2 (384 dimensions) through `@huggingface/transformers`, run locally: no extra API key and no per-call cost
- **LLM:** Claude API (`@anthropic-ai/sdk`) or Gemini (plain REST), chosen by `LLM_PROVIDER`; both sit behind one small interface in `api/src/lib/llm.ts`
- **Frontend:** Next.js (App Router) and Tailwind CSS
- **Tests:** Vitest. **Packaging:** Docker Compose

## Run it locally

You need Node.js 22+ and Docker Desktop. Use three terminals, one command each (from the repo root):

```bash
# 1. Database, Redis and the API
docker compose up -d && cd api && cp -n .env.example .env && npm install && npm run dev

# 2. Ingest worker
cd api && npm run worker

# 3. Web app, then open http://localhost:3000
cd web && npm install && npm run dev
```

Then add your Claude credentials (below), upload `samples/brightfield-handbook.pdf` in the UI, wait for **ready**, and ask something like "How many days of annual leave do staff get?". The first upload downloads the embedding model once.

### Model credentials

Only `POST /api/ask` calls a model; uploading, indexing and `npm run search` work without one. Pick the provider with `LLM_PROVIDER` in `api/.env` and restart `npm run dev`. Keys stay in `api/.env`, which git ignores.

- **Claude** (default, paid): `LLM_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=...` from the Claude Console, or sign in once with `ant auth login`.
- **Gemini** (free tier available, with rate limits): `LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` from aistudio.google.com. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`.

Answer quality and citation habits differ between models, so re-run the question set when you switch.

### Configuration (`api/.env`)

`api/.env.example` lists every setting:

```bash
LLM_PROVIDER=anthropic              # or gemini
ANTHROPIC_API_KEY=                  # leave empty if you used `ant auth login`
CLAUDE_MODEL=claude-opus-5-5
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
DATABASE_URL=postgres://docdesk:docdesk@localhost:5433/docdesk
REDIS_HOST=localhost
REDIS_PORT=6379
PORT=3001
ASK_LIMIT_PER_HOUR=20               # questions per IP per hour
WEB_ORIGIN=http://localhost:3000    # origin(s) allowed to call the API
# TRUST_PROXY=1                     # set behind a reverse proxy
# DEMO_MODE=true                    # turn uploads and removals off for visitors
# DEMO_PASSWORD=                    # with DEMO_MODE: let people with this password add or remove documents
```

The web app reads `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`, see `web/.env.example`).

## Using the API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | API up, database reachable, pgvector version |
| GET | `/api/config` | `{ demo, uploads: "open" \| "password" \| "disabled" }`, used by the UI |
| POST | `/api/documents` | Multipart upload (`file`: .pdf, .md or .txt, up to 10 MB). `202`, ingestion is queued |
| GET | `/api/documents` | Documents with status (queued, processing, ready, failed), error and chunk count |
| DELETE | `/api/documents/:id` | Removes a document and its chunks (`204`, or `404` if unknown). Same demo-mode check as upload. A queued job for it is skipped |
| GET | `/api/chunks/:id` | Full text of one stored passage |
| POST | `/api/ask` | `{ "question": "..." }`. SSE stream: `sources`, then `token` events, then `done` (or `error`; `notice` if a fallback model takes over) |

```bash
curl -F "file=@samples/brightfield-handbook.pdf" http://localhost:3001/api/documents
curl -N -X POST http://localhost:3001/api/ask -H "Content-Type: application/json" \
  -d '{"question":"How many days of annual leave do staff get?"}'
```

`done` carries `cited` (which `[n]` markers the answer used, mapped to chunk ids), `unknownCitations` (any number with no matching source, a sign of an invented citation) and token usage. Command-line helpers, from `api/`:

```bash
npm run search -- "question"   # top 6 chunks with vector and text scores (no Claude call, free)
npm run ask -- "question"      # the streamed answer as plain text, then its citations
npm test                       # Vitest: chunker, query builder, hybrid retrieval, idempotent ingest, demo mode
npm run eval                   # retrieval eval (see below); add -- --write to save docs/eval-results.md
```

## Design decisions

- **A separate ingest worker.** Embedding is CPU work and PDFs can be slow, so the API only enqueues a job and returns `202`. BullMQ gives retries with backoff, and a scanned PDF with no text fails at once with a clear message instead of retrying.
- **Local embeddings.** MiniLM runs on a laptop CPU, costs nothing per call and needs no second key. The trade-off is English-centric, smaller-model quality.
- **Postgres for vectors and keywords.** One datastore and one query do both searches. Vectors catch paraphrases; full-text catches exact terms such as "AED", names and codes that embeddings blur. Scores are blended 0.7 vector + 0.3 text; both sides contribute 30 candidates first.
- **Idempotent ingest.** The worker replaces a document's chunks in one transaction, so a retried job never leaves duplicates, and a failure part-way keeps the old chunks.
- **Citations by construction.** Sources are numbered, the prompt forbids citing a number that isn't listed, and the server checks every `[n]` against the sources it sent.
- **Treat documents as data.** The prompt tells Claude that source text is not instructions, as a first defence against prompt injection from an uploaded file.
- **Streaming over `fetch`, not `EventSource`.** `/api/ask` is a POST, which `EventSource` can't send. The browser reads the stream with a `ReadableStream`, and Stop aborts the request, which also aborts the Claude call so no tokens are wasted. The API listens on `res`, not `req`, for the disconnect: `req`'s `close` fires as soon as the body is read.
- **Cost and abuse controls.** zod validation (3 to 1000 characters), a 16 KB body limit, 20 questions per IP per hour, one log line per answer with token counts, and a demo mode for public deployments.

## Retrieval eval

`npm run eval` takes the 12 questions in `docs/evening3-questions.md` (each with the handbook part that holds the answer) and checks whether that part is in the top 6, hybrid versus vector-only. Latest run on the sample handbook (full table in `docs/eval-results.md`):

| Mode | Right part in top 6 | Ranked first |
|---|---|---|
| hybrid (vector + full-text) | 11/11 | 11/11 |
| vector only | 11/11 | 11/11 |

The one question that isn't in the handbook (dress code) gets a best score of 0.085, against 0.256 for the weakest answerable question.

Read this result with care: the handbook is only 4 chunks, so "top 6" always contains the right part and both modes tie. The eval shows retrieval is sound on this document, not that hybrid beats vector-only; that needs a larger document set. It also covers retrieval only. The answer and citation checks in `docs/evening3-questions.md` were run once by hand with Gemini (`gemini-3.5-flash-lite`): all 12 answers were correct, but 3 of the 11 answerable ones carried no `[n]` citation. They have not been run with Claude.

## Deploy with Docker

`docker-compose.prod.yml` builds and runs the whole stack: Postgres with pgvector, Redis, the API, the worker and the web app. The API and worker images have the embedding model baked in, so containers start fast and never download it.

```bash
cp .env.production.example .env.production      # fill in the passwords, key and public addresses
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

`NEXT_PUBLIC_API_URL` is compiled into the web app at build time, so set it to the API's public address before building. Demo mode is on by default in this file: visitors can ask questions about the documents already indexed but can't upload or remove documents unless `DEMO_PASSWORD` is set and they enter it in the UI. Index your documents first by running the stack with a password, or locally before copying the data.

## Limits and next steps

- **Text PDFs only.** Scanned PDFs need OCR first; tables and layout are flattened to text.
- **One shared library.** There are no user accounts: every document is searched for every question, and there is no delete-document endpoint yet.
- **No conversation memory.** Each question is answered on its own; follow-ups like "and the second one?" won't work.
- **The rate limit lives in memory.** It resets when the API restarts and isn't shared between several API instances; use Redis as its store to scale out.
- **Small eval.** One 4-chunk document can't separate hybrid from vector-only search. Next: a larger document set, answer-level checks (is the cited passage the one that supports the claim?), and tuning the 0.7/0.3 blend and chunk size against it.
- **Uploads pass through Redis** as base64 (10 MB cap); object storage would be the next step for bigger files.

## Troubleshooting

- **Port conflicts:** Postgres is published on host port 5433 (not 5432) so it doesn't clash with one installed on your Mac. If 5433 or 6379 is also taken, change the left side of the mapping in `docker-compose.yml` and the matching port in `api/.env`.
- **`role "docdesk" does not exist`:** the API reached a different Postgres. Check that `DATABASE_URL` uses the port from `docker-compose.yml`.
- **npm 12 warns about install scripts:** nothing needs approving on a Mac. If the worker ever fails to load the model with an onnxruntime error, run `npm install-scripts approve onnxruntime-node` and `npm install` again.
- **Embedding model download fails:** the first run fetches `Xenova/all-MiniLM-L6-v2` from huggingface.co. Check your connection or VPN, then upload again; the worker retries a failed document up to 3 times.
- **`/api/ask` returns "Could not resolve authentication method":** set `ANTHROPIC_API_KEY` in `api/.env` (or run `ant auth login`), or switch to `LLM_PROVIDER=gemini` with a `GEMINI_API_KEY`, then restart `npm run dev`.
- **`relation "documents" does not exist`:** the schema only runs on a new database volume. Reset with `docker compose down -v && docker compose up -d`, or apply `api/db/schema.sql` by hand.
- **The browser says it can't reach the API:** check `NEXT_PUBLIC_API_URL`, and that `WEB_ORIGIN` in the API's settings matches the address of the web app.

## Project layout

```
docdesk/
  api/
    src/
      server.ts           Express app, /health, /api/config, error handler
      worker.ts           BullMQ ingest worker (separate process)
      queue.ts            queue and Redis connection
      routes/             documents.ts, chunks.ts, ask.ts (retrieval + Claude over SSE)
      lib/                db, chunk, embed, ingest, retrieve, rateLimit, cors, demo, http
      scripts/            search.ts, ask.ts
    db/schema.sql         tables and indexes (run on first `docker compose up`)
    test/  eval/          Vitest tests; retrieval eval
    Dockerfile            targets: api, worker
  web/                    Next.js + Tailwind UI, Dockerfile
  docs/                   evening3-questions.md, eval-results.md
  samples/                brightfield-handbook.pdf, a made-up handbook to test with
  docker-compose.yml      development: pgvector/pgvector:pg16 + redis:7
  docker-compose.prod.yml production: db, redis, api, worker, web
```
