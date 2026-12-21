import { Router } from "express";
import multer from "multer";
import { pool } from "../lib/db.js";
import { asyncHandler } from "../lib/http.js";
import { ingestQueue } from "../queue.js";

const ALLOWED = [".pdf", ".md", ".txt"];
const MAX_MB = 10;

const upload = multer({ limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });
export const documentsRouter = Router();

documentsRouter.post("/documents", upload.single("file"), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "file is required (form field name: file)" });
  const name = req.file.originalname;
  if (!ALLOWED.some((ext) => name.toLowerCase().endsWith(ext))) {
    return res.status(400).json({ error: `only ${ALLOWED.join(", ")} files are supported` });
  }
  const { rows } = await pool.query<{ id: number }>(
    "INSERT INTO documents (title) VALUES ($1) RETURNING id",
    [name],
  );
  const documentId = Number(rows[0].id);
  try {
    await ingestQueue.add(
      "ingest",
      { documentId, filename: name, base64: req.file.buffer.toString("base64") },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        // The job carries the whole file, so don't keep finished jobs in Redis forever.
        removeOnComplete: 100,
        removeOnFail: 500,
      },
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

// Removes a document and, through ON DELETE CASCADE, all of its chunks. Search stops seeing it at once.
documentsRouter.delete("/documents/:id", asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "id must be a positive integer" });
  const { rowCount } = await pool.query("DELETE FROM documents WHERE id = $1", [id]);
  if (!rowCount) return res.status(404).json({ error: "document not found" });
  // A job still in the queue for this document is skipped by the worker when it finds the row gone.
  res.status(204).end();
}));

documentsRouter.get("/documents", asyncHandler(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT d.id, d.title, d.status, d.error, d.created_at,
            (SELECT count(*) FROM chunks c WHERE c.document_id = d.id)::int AS chunks
       FROM documents d
      ORDER BY d.id DESC`,
  );
  res.json(rows);
}));
