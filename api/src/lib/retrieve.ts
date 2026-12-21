import { pool, toVector } from "./db.js";
import { embed } from "./embed.js";

// One retrieved chunk. chunkId and chunkIndex let a citation point back to the exact stored passage.
export type Source = {
  chunkId: number;
  documentId: number;
  chunkIndex: number;
  title: string;
  content: string;
  score: number; // the blended score used for ranking, 0 to 1
  vectorScore: number; // cosine similarity from pgvector
  textScore: number; // normalised Postgres full-text rank
};

type Row = {
  chunk_id: string; // BIGINT columns arrive from pg as strings
  document_id: string;
  chunk_index: number;
  title: string;
  content: string;
  vscore: number;
  fscore: number;
};

// Hybrid search blends meaning (vectors) with exact words (full-text). Vectors miss rare terms such as
// "AED", names or codes; full-text misses paraphrases. The weights favour meaning.
export const WEIGHT_VECTOR = 0.7;
export const WEIGHT_TEXT = 0.3;
const CANDIDATES = 30; // how many each method contributes before blending

export type Mode = "hybrid" | "vector";

export function blendScore(vectorScore: number, textScore: number, mode: Mode = "hybrid"): number {
  if (mode === "vector") return vectorScore;
  return WEIGHT_VECTOR * vectorScore + WEIGHT_TEXT * textScore;
}

// Turns a question into an OR query for to_tsquery, e.g. "How many days?" -> "how | many | days".
// Plain words only, so user input can never break the tsquery syntax. Stop words are dropped by Postgres.
export function buildTsQuery(question: string): string {
  const words = question.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return [...new Set(words)].join(" | ");
}

// Top-k chunks, ranked by the blend of vector similarity and full-text rank.
export async function retrieve(question: string, k = 6, mode: Mode = "hybrid"): Promise<Source[]> {
  const [vector] = await embed([question]);
  const tsquery = mode === "hybrid" ? buildTsQuery(question) : "";
  const { rows } = await pool.query<Row>(
    `WITH q AS (
       SELECT CASE WHEN $2 = '' THEN ''::tsquery ELSE to_tsquery('english', $2) END AS tsq
     ),
     by_vector AS (
       SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document_id
        WHERE d.status = 'ready'
        ORDER BY c.embedding <=> $1::vector
        LIMIT $3
     ),
     by_text AS (
       SELECT c.id FROM chunks c JOIN documents d ON d.id = c.document_id, q
        WHERE d.status = 'ready' AND c.tsv @@ q.tsq
        ORDER BY ts_rank_cd(c.tsv, q.tsq, 32) DESC
        LIMIT $3
     ),
     candidates AS (SELECT id FROM by_vector UNION SELECT id FROM by_text)
     SELECT c.id AS chunk_id, c.document_id, c.chunk_index, d.title, c.content,
            1 - (c.embedding <=> $1::vector) AS vscore,
            ts_rank_cd(c.tsv, q.tsq, 32) AS fscore   -- 32: rank / (rank + 1), so 0 to 1
       FROM candidates
       JOIN chunks c ON c.id = candidates.id
       JOIN documents d ON d.id = c.document_id, q`,
    [toVector(vector), tsquery, CANDIDATES],
  );
  return rows
    .map((r) => {
      const vectorScore = Number(r.vscore);
      const textScore = Number(r.fscore);
      return {
        chunkId: Number(r.chunk_id),
        documentId: Number(r.document_id),
        chunkIndex: r.chunk_index,
        title: r.title,
        content: r.content,
        score: blendScore(vectorScore, textScore, mode),
        vectorScore,
        textScore,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
