import { UnrecoverableError, Worker } from "bullmq";
import { extractText } from "unpdf";
import { createRedis, type IngestJob } from "./queue.js";
import { pool } from "./lib/db.js";
import { chunkText } from "./lib/chunk.js";
import { storeChunks } from "./lib/ingest.js";

async function readText(filename: string, buf: Buffer): Promise<string> {
  if (filename.toLowerCase().endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
    return text;
  }
  return buf.toString("utf8"); // .md / .txt
}

async function documentExists(id: number): Promise<boolean> {
  const { rowCount } = await pool.query("SELECT 1 FROM documents WHERE id = $1", [id]);
  return (rowCount ?? 0) > 0;
}

const worker = new Worker<IngestJob>(
  "ingest",
  async (job) => {
    const { documentId, filename, base64 } = job.data;
    const tag = `[doc ${documentId}] ${filename}`;
    if (!(await documentExists(documentId))) {
      console.log(`${tag}: deleted before processing, skipping`);
      return { skipped: true };
    }
    console.log(`${tag}: started (attempt ${job.attemptsMade + 1})`);
    await pool.query("UPDATE documents SET status = 'processing', error = NULL WHERE id = $1", [documentId]);

    const text = await readText(filename, Buffer.from(base64, "base64"));
    const chunks = chunkText(text);
    if (chunks.length === 0) {
      // Usually a scanned PDF: pages are images, so there is no text layer to extract.
      // Retrying won't help, so fail straight away.
      throw new UnrecoverableError("no text found in the file (a scanned PDF needs OCR first)");
    }
    console.log(`${tag}: ${text.length} characters -> ${chunks.length} chunks`);

    // Replaces any chunks from an earlier attempt in one transaction, so retries never duplicate them.
    try {
      await storeChunks(documentId, chunks, async (done, total) => {
        await job.updateProgress(Math.round((done / total) * 100));
        console.log(`${tag}: embedded ${done}/${total}`);
      });
    } catch (err) {
      // Deleted while embedding: the insert hits the foreign key. Nothing to retry.
      if (!(await documentExists(documentId))) {
        console.log(`${tag}: deleted while processing, skipping`);
        return { skipped: true };
      }
      throw err;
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
