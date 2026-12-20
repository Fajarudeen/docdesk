import { Worker } from "bullmq";
import { extractText } from "unpdf";
import { createRedis, type IngestJob } from "./queue.js";
import { pool, toVector } from "./lib/db.js";
import { chunkText } from "./lib/chunk.js";
import { embed } from "./lib/embed.js";

async function readText(filename: string, buf: Buffer): Promise<string> {
  if (filename.toLowerCase().endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
    return text;
  }
  return buf.toString("utf8"); // .md / .txt
}

new Worker<IngestJob>(
  "ingest",
  async (job) => {
    const { documentId, filename, base64 } = job.data;
    await pool.query("UPDATE documents SET status = 'processing', error = NULL WHERE id = $1", [documentId]);
    // A retried job starts clean, so retries never duplicate chunks.
    await pool.query("DELETE FROM chunks WHERE document_id = $1", [documentId]);

    const text = await readText(filename, Buffer.from(base64, "base64"));
    const chunks = chunkText(text);

    for (let i = 0; i < chunks.length; i += 16) {
      const batch = chunks.slice(i, i + 16);
      const vectors = await embed(batch);
      for (const [j, content] of batch.entries()) {
        await pool.query(
          "INSERT INTO chunks (document_id, chunk_index, content, embedding) VALUES ($1, $2, $3, $4::vector)",
          [documentId, i + j, content, toVector(vectors[j])],
        );
      }
      await job.updateProgress(Math.round(((i + batch.length) / chunks.length) * 100));
    }

    await pool.query("UPDATE documents SET status = 'ready' WHERE id = $1", [documentId]);
    return { chunks: chunks.length };
  },
  { connection: createRedis(), concurrency: 2 },
).on("failed", async (job, err) => {
  if (job) {
    await pool.query("UPDATE documents SET status = 'failed', error = $2 WHERE id = $1", [
      job.data.documentId,
      err.message,
    ]);
  }
});

console.log("Ingest worker running");
