// Prints the chunks retrieval finds for a question, with scores, without calling Claude.
// Usage (from api/): npm run search -- "How many days of annual leave do staff get?"
import { pool } from "../lib/db.js";
import { retrieve } from "../lib/retrieve.js";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run search -- "your question"');
  process.exit(1);
}

try {
  const sources = await retrieve(question);
  if (sources.length === 0) console.log("No ready documents yet. Upload one first.");
  sources.forEach((s, i) => {
    const preview = s.content.replace(/\s+/g, " ").slice(0, 160);
    console.log(`[${i + 1}] score ${s.score.toFixed(3)} (vector ${s.vectorScore.toFixed(3)}, text ${s.textScore.toFixed(3)})  ${s.title}  part ${s.chunkIndex + 1} (chunk id ${s.chunkId})`);
    console.log(`    ${preview}...\n`);
  });
} finally {
  await pool.end();
}
