import express from "express";
import { pool } from "./lib/db.js";
import { asyncHandler, errorHandler } from "./lib/http.js";
import { askRouter } from "./routes/ask.js";
import { documentsRouter } from "./routes/documents.js";

const app = express();
app.use(express.json());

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

app.use("/api", documentsRouter);
app.use("/api", askRouter);
app.use(errorHandler);

const port = Number(process.env.PORT ?? 3001);
const server = app.listen(port, () => console.log(`API on http://localhost:${port}`));

const shutdown = () => {
  server.close(() => void pool.end().then(() => process.exit(0)));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
