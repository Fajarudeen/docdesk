import { pool, toVector } from "./db.js";
import { embed } from "./embed.js";

const BATCH = 16;

// Replaces a document's chunks with a fresh set. It is idempotent: the old chunks are cleared in the same
// transaction as the inserts, so a retried or repeated job never leaves duplicates, and a failure part-way
// leaves the previous chunks untouched instead of half of the new ones.
export async function storeChunks(
  documentId: number,
  chunks: string[],
  onProgress?: (done: number, total: number) => void | Promise<void>,
): Promise<void> {
  // Embed first (slow, no database connection held), then write everything at once.
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += BATCH) {
    vectors.push(...(await embed(chunks.slice(i, i + BATCH))));
    await onProgress?.(Math.min(i + BATCH, chunks.length), chunks.length);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM chunks WHERE document_id = $1", [documentId]);
    for (let i = 0; i < chunks.length; i += BATCH) {
      const batch = chunks.slice(i, i + BATCH);
      const params: unknown[] = [];
      const values = batch.map((content, j) => {
        params.push(documentId, i + j, content, toVector(vectors[i + j]));
        const p = j * 4;
        return `($${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}::vector)`;
      });
      await client.query(
        `INSERT INTO chunks (document_id, chunk_index, content, embedding) VALUES ${values.join(", ")}`,
        params,
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
