import { Router } from "express";
import multer from "multer";
import { pool } from "../lib/db.js";
import { asyncHandler } from "../lib/http.js";
import { ingestQueue } from "../queue.js";

const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } });
export const documentsRouter = Router();

documentsRouter.post("/documents", upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required" });
  const { rows } = await pool.query<{ id: number }>(
    "INSERT INTO documents (title) VALUES ($1) RETURNING id",
    [req.file.originalname],
  );
  const documentId = Number(rows[0].id);
  try {
    await ingestQueue.add(
      "ingest",
      { documentId, filename: req.file.originalname, base64: req.file.buffer.toString("base64") },
      { attempts: 3, backoff: { type: "exponential", delay: 2000 } },
    );
  } catch (err) {
    // Don't leave a row stuck in "queued" if Redis is unreachable.
    await pool.query("UPDATE documents SET status = 'failed', error = $2 WHERE id = $1", [
      documentId,
      "could not queue the document for processing",
    ]);
    throw err;
  }
  res.status(202).json({ id: documentId, status: "queued" });
}));

documentsRouter.get("/documents", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    "SELECT id, title, status, error, created_at FROM documents ORDER BY id DESC",
  );
  res.json(rows);
}));
