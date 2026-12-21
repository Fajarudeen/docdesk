import express from "express";
import { pool } from "./lib/db.js";
import { asyncHandler, errorHandler } from "./lib/http.js";
import { cors } from "./lib/cors.js";
import { demoMode, uploadAccess, uploadGuard } from "./lib/demo.js";
import { askLimiter } from "./lib/rateLimit.js";
import { askRouter, llm } from "./routes/ask.js";
import { chunksRouter } from "./routes/chunks.js";
import { documentsRouter } from "./routes/documents.js";

const app = express();
// Behind a reverse proxy (Docker, a host like Fly or Render) set TRUST_PROXY=1 so the rate limit sees the real client IP.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(cors);
app.use(express.json({ limit: "16kb" })); // questions are short; refuse big bodies early

// Liveness plus a real database round trip, so "ok" means the API can reach Postgres.
app.get(
  "/health",
  asyncHandler(async (_req, res) => {
    try {
      const { rows } = await pool.query<{ vector: string | null }>(
        "SELECT extversion AS vector FROM pg_extension WHERE extname = 'vector'",
      );
      res.json({ ok: true, db: "up", pgvector: rows[0]?.vector ?? "missing" });
    } catch (err) {
      res.status(503).json({ ok: false, db: "down", error: (err as Error).message });
    }
  }),
);

// What the UI needs to know: is this a demo, and can visitors upload?
// Public settings the UI needs. The model name is shown to users; no credentials are involved.
app.get("/api/config", (_req, res) =>
  res.json({ demo: demoMode, uploads: uploadAccess(), llm: { provider: llm.name, model: llm.model } }),
);

app.post("/api/documents", uploadGuard); // runs before the upload handler in documentsRouter
app.delete("/api/documents/:id", uploadGuard); // removing needs the same access as adding
app.use("/api", documentsRouter);
app.use("/api", chunksRouter);
app.use("/api/ask", askLimiter);
app.use("/api", askRouter);
app.use(errorHandler);

const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => console.log(`API on http://localhost:${port}`));

const shutdown = () => {
  server.close(() => void pool.end().then(() => process.exit(0)));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
