import { UnrecoverableError, Worker } from "bullmq";
import { extractText } from "unpdf";
import { createRedis, type IngestJob } from "./queue.js";
import { pool, toVector } from "./lib/db.js";
import { chunkText } from "./lib/chunk.js";
import { embed } from "./lib/embed.js";

const BATCH = 16;

async function readText(filename: string, buf: Buffer): Promise<string> {
  if (filename.toLowerCase().endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
    return text;
  }
  return buf.toString("utf8"); // .md / .txt
}

const worker = new Worker<IngestJob>(
  "ingest",
  async (job) => {
    const { documentId, filename, base64 } = job.data;
    const tag = `[doc ${documentId}] ${filename}`;
    console.log(`${tag}: started (attempt ${job.attemptsMade + 1})`);
    await pool.query("UPDATE documents SET status = 'processing', error = NULL WHERE id = $1", [documentId]);
    // A retried job starts clean, so retries never duplicate chunks.
    await pool.query("DELETE FROM chunks WHERE document_id = $1", [documentId]);

    const text = await readText(filename, Buffer.from(base64, "base64"));
    const chunks = chunkText(text);
    if (chunks.length === 0) {
      // Usually a scanned PDF: pages are images, so there is no text layer to extract.
      // Retrying won't help, so fail straight away.
      throw new UnrecoverableError("no text found in the file (a scanned PDF needs OCR first)");
    }
    console.log(`${tag}: ${text.length} characters -> ${chunks.length} chunks`);

    for (let i = 0; i < chunks.length; i += BATCH) {
      const batch = chunks.slice(i, i + BATCH);
      const vectors = await embed(batch);
      // One INSERT per batch instead of one per chunk.
      const params: unknown[] = [];
      const values = batch.map((content, j) => {
        params.push(documentId, i + j, content, toVector(vectors[j]));
        const p = j * 4;
        return `($${p + 1}, $${p + 2}, $${p + 3}, $${p + 4}::vector)`;
      });
      await pool.query(
        `INSERT INTO chunks (document_id, chunk_index, content, embedding) VALUES ${values.join(", ")}`,
        params,
      );
      const done = i + batch.length;
      await job.updateProgress(Math.round((done / chunks.length) * 100));
      console.log(`${tag}: embedded ${done}/${chunks.length}`);
    }

    await pool.query("UPDATE documents SET status = 'ready' WHERE id = $1", [documentId]);
    console.log(`${tag}: ready`);
    return { chunks: chunks.length };
  },
  { connection: createRedis(), concurrency: 2 },
);

worker.on("failed", async (job, err) => {
  if (!job) return;
  const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
  console.error(`[doc ${job.data.documentId}] ${final ? "failed" : "will retry"}: ${err.message}`);
  try {
    await pool.query("UPDATE documents SET status = $2, error = $3 WHERE id = $1", [
      job.data.documentId,
      final ? "failed" : "queued",
      final ? err.message : `retrying after: ${err.message}`,
    ]);
  } catch (dbErr) {
    console.error("Could not record the failure:", dbErr);
  }
});

worker.on("error", (err) => console.error("Worker error:", err.message));

const shutdown = async () => {
  await worker.close(); // lets running jobs finish
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log("Ingest worker running. Waiting for uploads...");
