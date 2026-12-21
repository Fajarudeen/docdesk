import { pool, toVector } from "./db.js";
import { embed } from "./embed.js";

// One retrieved chunk. chunkId and chunkIndex let a citation point back to the exact stored passage.
export type Source = {
  chunkId: number;
  documentId: number;
  chunkIndex: number;
  title: string;
  content: string;
  score: number;
};

type Row = {
  chunk_id: string; // BIGINT columns arrive from pg as strings
  document_id: string;
  chunk_index: number;
  title: string;
  content: string;
  score: number;
};

// Top-k chunks by cosine similarity. Day 6 upgrade: blend in full-text rank (hybrid search).
export async function retrieve(question: string, k = 6): Promise<Source[]> {
  const [vector] = await embed([question]);
  const { rows } = await pool.query<Row>(
    `SELECT c.id AS chunk_id, c.document_id, c.chunk_index, d.title, c.content,
            1 - (c.embedding <=> $1::vector) AS score
       FROM chunks c JOIN documents d ON d.id = c.document_id
      WHERE d.status = 'ready'
      ORDER BY c.embedding <=> $1::vector
      LIMIT $2`,
    [toVector(vector), k],
  );
  return rows.map((r) => ({
    chunkId: Number(r.chunk_id),
    documentId: Number(r.document_id),
    chunkIndex: r.chunk_index,
    title: r.title,
    content: r.content,
    score: Number(r.score),
  }));
}
