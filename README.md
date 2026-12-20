# DocDesk

Ask questions about your own documents and get answers with numbered citations back to the exact passages.

Upload a PDF, Markdown or text file; a background worker extracts, chunks and embeds it into PostgreSQL with pgvector; then ask a question and Claude streams an answer over Server-Sent Events, citing the passages it used.

> Status: work in progress (evening 1 of 7: repo, database and API skeleton).

## Stack

- **API:** Node.js 22, TypeScript, Express
- **Queue:** BullMQ + Redis (ingestion runs in a separate worker process)
- **Database:** PostgreSQL 16 + pgvector (vector search) and full-text search
- **Embeddings:** all-MiniLM-L6-v2 via `@huggingface/transformers`, run locally (no extra API key)
- **LLM:** Claude API (`@anthropic-ai/sdk`), model set by `CLAUDE_MODEL`
- **Frontend (coming):** Next.js + Tailwind

## Run it locally

You need Node.js 22+ and Docker Desktop.

```bash
# 1. Database and Redis
docker compose up -d

# 2. API
cd api
cp .env.example .env
npm install
npm run dev            # API on http://localhost:3001

# 3. Ingest worker (second terminal, from api/)
npm run worker
```

Check it:

```bash
curl http://localhost:3001/health
# {"ok":true,"db":"up","pgvector":"0.8.x"}
```

### Claude credentials

Only `POST /api/ask` calls Claude, so everything else runs without them. Either sign in once with the Anthropic CLI (`ant auth login`), or put an API key from the Claude Console in `api/.env` as `ANTHROPIC_API_KEY`.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | API up, database reachable, pgvector version |
| POST | `/api/documents` | Multipart upload (`file`, up to 10 MB). Returns `202` and queues ingestion |
| GET | `/api/documents` | Documents with status: queued, processing, ready or failed |
| POST | `/api/ask` | `{ "question": "..." }`. SSE stream: `sources`, then `token` events, then `done` |

## Project layout

```
docdesk/
  api/
    src/
      server.ts          Express app, /health, error handler
      worker.ts          BullMQ ingest worker (separate process)
      queue.ts           queue and Redis connection
      routes/            documents.ts (upload, list), ask.ts (retrieval + Claude over SSE)
      lib/               db.ts, chunk.ts, embed.ts, retrieve.ts, http.ts
    db/schema.sql        tables and indexes (run on first `docker compose up`)
    .env.example
  docker-compose.yml     pgvector/pgvector:pg16 + redis:7
```

## Troubleshooting

- **Port 5432 already in use:** another Postgres is running on your Mac (Postgres.app or Homebrew). Stop it, or change the left side of `"5432:5432"` in `docker-compose.yml` to `"5433:5432"` and use port 5433 in `DATABASE_URL`.
- **`relation "documents" does not exist`:** the schema only runs when the database volume is new. Reset with `docker compose down -v && docker compose up -d`, or apply it by hand: `docker compose exec -T db psql -U docdesk -d docdesk < api/db/schema.sql`.

## Next steps

Ingestion end to end, streaming answers, the Next.js UI, hybrid search with an eval set, and deployment.
