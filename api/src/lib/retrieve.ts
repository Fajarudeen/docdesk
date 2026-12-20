import { pool, toVector } from "./db.js";
import { embed } from "./embed.js";

export type Source = { id: number; title: string; content: string; score: number };

// Top-k chunks by cosine similarity. Day 6 upgrade: blend in full-text rank (hybrid search).
export async function retrieve(question: string, k = 6): Promise<Source[]> {
  const [vector] = await embed([question]);
  const { rows } = await pool.query<Source>(
    `SELECT c.id, d.title, c.content, 1 - (c.embedding <=> $1::vector) AS score
       FROM chunks c JOIN documents d ON d.id = c.document_id
      WHERE d.status = 'ready'
      ORDER BY c.embedding <=> $1::vector
      LIMIT $2`,
    [toVector(vector), k],
  );
  return rows;
}
