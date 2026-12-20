import { pool } from "../lib/db.js";
import { retrieve } from "../lib/retrieve.js";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run search -- "your question"');
  process.exit(1);
}

try {
  const sources = await retrieve(question, 6);
  console.log(`Top ${sources.length} chunks for: ${question}\n`);
  sources.forEach((s, i) => {
    console.log(`[${i + 1}] score ${Number(s.score).toFixed(3)}  chunk id ${s.id}  (${s.title})`);
    console.log(`    ${s.content.replace(/\s+/g, " ").slice(0, 160)}...\n`);
  });
} finally {
  await pool.end();
}
