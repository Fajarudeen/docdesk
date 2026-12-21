// Retrieval eval: for each question in docs/evening3-questions.md, is the handbook part that holds the
// answer among the top 6 chunks? Compares hybrid search with vector-only. No Claude call, so it costs nothing.
// Usage (from api/, with the database up and the handbook indexed):
//   npm run eval            print the report
//   npm run eval -- --write also save it to docs/eval-results.md
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pool } from "../src/lib/db.js";
import { retrieve, type Mode, type Source } from "../src/lib/retrieve.js";

const HANDBOOK = "brightfield-handbook.pdf";
const K = 6;
const questionsFile = fileURLToPath(new URL("../../docs/evening3-questions.md", import.meta.url));
const resultsFile = fileURLToPath(new URL("../../docs/eval-results.md", import.meta.url));

type Item = { n: number; question: string; parts: number[] }; // parts are 1-based; empty means "not in the handbook"

// Reads the table rows: | 1 | question | expected answer | 2, 3 |
export function parseQuestions(markdown: string): Item[] {
  const items: Item[] = [];
  // Only the question table; the Results table further down has the same shape.
  const questionTable = markdown.split("## Results")[0];
  for (const line of questionTable.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6 || !/^\d+$/.test(cells[1])) continue;
    const parts = (cells[4].match(/\d+/g) ?? []).map(Number);
    if (cells[2] && cells[4]) items.push({ n: Number(cells[1]), question: cells[2], parts });
  }
  return items;
}

type Outcome = { rank: number | null; top: Source | undefined };

function judge(item: Item, sources: Source[]): Outcome {
  const index = sources.findIndex((s) => s.title === HANDBOOK && item.parts.includes(s.chunkIndex + 1));
  return { rank: index === -1 ? null : index + 1, top: sources[0] };
}

async function run(items: Item[], mode: Mode) {
  const rows = [];
  for (const item of items) {
    const sources = await retrieve(item.question, K, mode);
    rows.push({ item, ...judge(item, sources) });
  }
  const answerable = rows.filter((r) => r.item.parts.length > 0);
  return {
    rows,
    inTop6: answerable.filter((r) => r.rank !== null).length,
    first: answerable.filter((r) => r.rank === 1).length,
    total: answerable.length,
    meanRank: answerable.reduce((sum, r) => sum + (r.rank ?? K + 1), 0) / answerable.length,
  };
}

const items = parseQuestions(await readFile(questionsFile, "utf8"));
if (items.length === 0) throw new Error(`No questions found in ${questionsFile}`);

try {
  const check = await pool.query("SELECT 1 FROM documents WHERE title = $1 AND status = 'ready'", [HANDBOOK]);
  if (check.rowCount === 0) throw new Error(`${HANDBOOK} is not indexed yet. Upload it and wait for "ready".`);

  const hybrid = await run(items, "hybrid");
  const vector = await run(items, "vector");

  const pct = (a: number, b: number) => `${a}/${b} (${Math.round((a / b) * 100)}%)`;
  const lines: string[] = [];
  lines.push(`# Retrieval eval`, "");
  lines.push(`Run ${new Date().toISOString().slice(0, 10)}. Top ${K} chunks per question, ${items.length} questions from docs/evening3-questions.md.`);
  lines.push(`The handbook has only a few parts, so "in top ${K}" is easy to hit; the rank of the right part is the sharper number.`, "");
  lines.push(`| Mode | Right part in top ${K} | Right part ranked first | Mean rank of right part |`, `|---|---|---|---|`);
  for (const [name, r] of [["hybrid (vector + full-text)", hybrid], ["vector only", vector]] as const) {
    lines.push(`| ${name} | ${pct(r.inTop6, r.total)} | ${pct(r.first, r.total)} | ${r.meanRank.toFixed(2)} |`);
  }
  lines.push("", `| # | Question | Right part(s) | Hybrid rank | Vector rank |`, `|---|---|---|---|---|`);
  hybrid.rows.forEach((h, i) => {
    const v = vector.rows[i];
    const parts = h.item.parts.length ? h.item.parts.join(", ") : "none";
    const show = (r: number | null) => (h.item.parts.length === 0 ? "n/a" : r === null ? "miss" : String(r));
    lines.push(`| ${h.item.n} | ${h.item.question} | ${parts} | ${show(h.rank)} | ${show(v.rank)} |`);
  });
  const weakest = Math.min(...hybrid.rows.filter((r) => r.item.parts.length > 0 && r.top).map((r) => r.top!.score));
  for (const r of hybrid.rows.filter((x) => x.item.parts.length === 0)) {
    lines.push("", `Question ${r.item.n} is not in the handbook: its best chunk scores ${r.top?.score.toFixed(3)}, the weakest answerable question's best chunk scores ${weakest.toFixed(3)}.`);
  }
  const report = lines.join("\n") + "\n";
  console.log(report);
  if (process.argv.includes("--write")) {
    await writeFile(resultsFile, report);
    console.log(`Saved to ${resultsFile}`);
  }
} finally {
  await pool.end();
}
