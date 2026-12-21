# DocDesk

Ask questions about your own documents and get answers with numbered citations back to the exact passages.

Upload a PDF, Markdown or text file; a background worker extracts, chunks and embeds it into PostgreSQL with pgvector; then ask a question and Claude streams an answer over Server-Sent Events, citing the passages it used.

> Status: work in progress (evening 6 of 7: hybrid search, tests and eval; answer checks still need Claude credentials).

## Stack

- **API:** Node.js 22, TypeScript, Express
- **Queue:** BullMQ + Redis (ingestion runs in a separate worker process)
- **Database:** PostgreSQL 16 + pgvector (vector search) and full-text search
- **Embeddings:** all-MiniLM-L6-v2 via `@huggingface/transformers`, run locally (no extra API key)
- **LLM:** Claude API (`@anthropic-ai/sdk`), model set by `CLAUDE_MODEL`
- **Frontend:** Next.js (App Router) + Tailwind CSS in `web/`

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

### Web UI

With the API and worker running, start the web app in a third terminal:

```bash
cd web
npm install
npm run dev            # http://localhost:3000
```

Upload a file (its status updates by itself while it is indexed), then ask a question. The answer streams in, `[n]` markers and the source chips under it are clickable, and clicking one shows the exact passage. The chat reads the answer stream with `fetch` and a `ReadableStream`; the Stop button aborts the request, which also stops the Claude call. The API address comes from `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`, see `web/.env.example`), and the API allows the web origin set in `WEB_ORIGIN`.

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

### Ask a question

With the handbook indexed, check what retrieval finds (no Claude call, no cost):

```bash
cd api
npm run search -- "How many days of annual leave do staff get?"
```

Then ask for an answer with citations:

```bash
curl -N -X POST http://localhost:3001/api/ask \
  -H "Content-Type: application/json" \
  -d '{"question":"How many days of annual leave do staff get?"}'
```

Or, easier to read, `npm run ask -- "How many days of annual leave do staff get?"` prints the answer as plain text followed by the cited chunks.

The stream sends `sources` (the numbered chunks given to Claude, with chunk ids and scores), then `token` events as the answer is written, then `done` with `cited` (which `[n]` markers the answer used, mapped to chunk ids) and `unknownCitations` (any number with no matching source). If the browser or curl disconnects, the Claude call is stopped so it stops using tokens. Test questions with expected answers are in `docs/evening3-questions.md`.

### Search, tests and eval

Retrieval is hybrid: the question is embedded for a pgvector cosine search and also turned into an OR query for Postgres full-text search (the `tsv` column). The top 30 of each are merged and ranked by `0.7 x vector score + 0.3 x text rank`, and the best 6 go to Claude. `npm run search -- "question"` shows both scores for each chunk.

```bash
cd api
npm test               # Vitest: chunker, query builder, hybrid retrieval, idempotent ingest (needs docker compose up)
npm run eval           # is the right handbook part in the top 6? hybrid vs vector-only
npm run eval -- --write  # also saves docs/eval-results.md
```

Ingest is idempotent: the worker replaces a document's chunks in one transaction, so a retried job never leaves duplicates and a failure keeps the old chunks. Each answer logs one line with model, stop reason, input and output tokens, and how many sources it cited.

The eval uses the 12 questions in `docs/evening3-questions.md`. On the sample handbook both modes put the right part first for all 11 answerable questions, so the eval cannot yet tell hybrid from vector-only: the handbook has only 4 chunks. It needs a larger document set to show a difference.

### Limits and validation

- `POST /api/ask` accepts `{ "question": "..." }` with 3 to 1000 characters (trimmed). Anything else gets `400`; a body over 16 KB gets `413`; invalid JSON gets `400`.
- Each IP can ask 20 questions an hour (`ASK_LIMIT_PER_HOUR` in `api/.env`). Past that the API answers `429` with `RateLimit` headers showing the budget. Behind a reverse proxy set `TRUST_PROXY=1`.
- If the client disconnects mid-answer, the Claude call is aborted so it stops using tokens.

## API

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | API up, database reachable, pgvector version |
| POST | `/api/documents` | Multipart upload (`file`: .pdf, .md or .txt, up to 10 MB). Returns `202` and queues ingestion |
| GET | `/api/documents` | Documents with status (queued, processing, ready or failed), error and chunk count |
| GET | `/api/chunks/:id` | The full text of one stored passage (used by the UI to show a citation) |
| POST | `/api/ask` | `{ "question": "..." }`. SSE stream: `sources`, `token` events, then `done` (with `cited` chunks), or `error`. `notice` if a fallback model takes over |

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
      scripts/           search.ts (top 6 chunks with scores), ask.ts (prints an answer and its citations)
    db/schema.sql        tables and indexes (run on first `docker compose up`)
    .env.example
  web/                   Next.js + Tailwind UI (app/, components/, lib/api.ts)
  api/eval/              retrieval eval (npm run eval)
  api/test/              Vitest tests
  docs/                  evening3-questions.md, eval-results.md, test questions and expected answers
  samples/               brightfield-handbook.pdf, a made-up handbook to test with
  docker-compose.yml     pgvector/pgvector:pg16 + redis:7
```

## Troubleshooting

- **Port conflicts:** Postgres is published on host port 5433 (not 5432) so it doesn't clash with a Postgres already installed on your Mac. If 5433 or 6379 is also taken, change the left side of the port mapping in `docker-compose.yml` and the matching port in `api/.env`.
- **`role "docdesk" does not exist`:** the API reached a different Postgres, not the Docker one. Check that `DATABASE_URL` in `api/.env` uses the port from `docker-compose.yml`.
- **npm 12 says some packages have install scripts not covered by `allowScripts`:** nothing needs approving on a Mac. `onnxruntime-node` already ships its macOS files and its script only downloads GPU files for Linux; the others (esbuild, fsevents, msgpackr-extract, protobufjs) work without theirs. If the worker ever fails to load the model with an onnxruntime error, run `npm install-scripts approve onnxruntime-node` and `npm install` again.
- **Embedding model download fails:** the first run fetches `Xenova/all-MiniLM-L6-v2` from huggingface.co. Check your internet connection or VPN, then upload again; the worker retries a failed document up to 3 times.
- **`/api/ask` sends `error` with "Could not resolve authentication method":** Claude credentials aren't set up. Run `ant auth login`, or set `ANTHROPIC_API_KEY` in `api/.env`, then restart `npm run dev`.
- **`relation "documents" does not exist`:** the schema only runs when the database volume is new. Reset with `docker compose down -v && docker compose up -d`, or apply it by hand: `docker compose exec -T db psql -U docdesk -d docdesk < api/db/schema.sql`.

## Next steps

Docker images, a demo mode and deployment (evening 7).
