# DocDesk

Ask questions about your own documents and get answers with numbered citations back to the exact passages.

Upload a PDF, Markdown or text file; a background worker extracts, chunks and embeds it into PostgreSQL with pgvector; then ask a question and Claude streams an answer over Server-Sent Events, citing the passages it used.

> Status: work in progress (evening 2 of 7: upload and background indexing).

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

### Index a document

With the API and the worker running, upload the sample handbook (or any text-based PDF, `.md` or `.txt` up to 10 MB):

```bash
# from the repo root
curl -F "file=@samples/brightfield-handbook.pdf" http://localhost:3001/api/documents
# {"id":1,"status":"queued"}

curl http://localhost:3001/api/documents
# [{"id":"1","title":"brightfield-handbook.pdf","status":"ready","chunks":4,...}]
```

The worker terminal shows each step (characters extracted, chunks, embedding progress). The first upload also downloads the embedding model once, so it takes longer. To look at the stored chunks:

```bash
docker compose exec db psql -U docdesk -d docdesk -c \
  "SELECT document_id, chunk_index, length(content) AS chars, vector_dims(embedding) AS dims FROM chunks ORDER BY 1, 2;"
```

A scanned PDF (pages that are pictures) has no text to extract, so it is marked `failed` with a message saying so.

### Claude credentials

Only `POST /api/ask` calls Claude, so everything else runs without them. Either sign in once with the Anthropic CLI (`ant auth login`), or put an API key from the Claude Console in `api/.env` as `ANTHROPIC_API_KEY`.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | API up, database reachable, pgvector version |
| POST | `/api/documents` | Multipart upload (`file`: .pdf, .md or .txt, up to 10 MB). Returns `202` and queues ingestion |
| GET | `/api/documents` | Documents with status (queued, processing, ready or failed), error and chunk count |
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
  samples/               brightfield-handbook.pdf, a made-up handbook to test with
  docker-compose.yml     pgvector/pgvector:pg16 + redis:7
```

## Troubleshooting

- **Port conflicts:** Postgres is published on host port 5433 (not 5432) so it doesn't clash with a Postgres already installed on your Mac. If 5433 or 6379 is also taken, change the left side of the port mapping in `docker-compose.yml` and the matching port in `api/.env`.
- **`role "docdesk" does not exist`:** the API reached a different Postgres, not the Docker one. Check that `DATABASE_URL` in `api/.env` uses the port from `docker-compose.yml`.
- **npm 12 says some packages have install scripts not covered by `allowScripts`:** nothing needs approving on a Mac. `onnxruntime-node` already ships its macOS files and its script only downloads GPU files for Linux; the others (esbuild, fsevents, msgpackr-extract, protobufjs) work without theirs. If the worker ever fails to load the model with an onnxruntime error, run `npm install-scripts approve onnxruntime-node` and `npm install` again.
- **Embedding model download fails:** the first run fetches `Xenova/all-MiniLM-L6-v2` from huggingface.co. Check your internet connection or VPN, then upload again; the worker retries a failed document up to 3 times.
- **`relation "documents" does not exist`:** the schema only runs when the database volume is new. Reset with `docker compose down -v && docker compose up -d`, or apply it by hand: `docker compose exec -T db psql -U docdesk -d docdesk < api/db/schema.sql`.

## Next steps

Streaming answers with citations, the Next.js UI, hybrid search with an eval set, and deployment.
