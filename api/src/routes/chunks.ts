import { Router } from "express";
import { pool } from "../lib/db.js";
import { asyncHandler } from "../lib/http.js";

export const chunksRouter = Router();

// The full passage behind a citation, so the UI can show it when a source chip is clicked.
chunksRouter.get("/chunks/:id", asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: "invalid chunk id" });
  const { rows } = await pool.query(
    `SELECT c.id, c.document_id AS "documentId", c.chunk_index AS "chunkIndex", d.title, c.content
       FROM chunks c JOIN documents d ON d.id = c.document_id
      WHERE c.id = $1`,
    [id],
  );
  if (!rows[0]) return res.status(404).json({ error: "chunk not found" });
  res.json(rows[0]);
}));
