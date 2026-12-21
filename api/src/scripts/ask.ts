// Asks the running API a question and prints the streamed answer as plain text, then the citations.
// Usage (from api/, with `npm run dev` running): npm run ask -- "What are the core working hours?"
const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run ask -- "your question"');
  process.exit(1);
}

const base = `http://localhost:${process.env.PORT ?? 3001}`;
const res = await fetch(`${base}/api/ask`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ question }),
});
if (!res.ok || !res.body) {
  console.error(`HTTP ${res.status}: ${await res.text()}`);
  process.exit(1);
}

type SourceEvent = { n: number; title: string; chunkIndex: number; score: number };
let sources: SourceEvent[] = [];

function handle(event: string, data: string) {
  const value = JSON.parse(data);
  if (event === "sources") sources = value;
  else if (event === "token") process.stdout.write(value);
  else if (event === "notice") console.log(`\n(${value.message})`);
  else if (event === "error") console.error(`\nError: ${value.message}`);
  else if (event === "done") {
    console.log(`\n\nstop: ${value.stopReason}${value.model ? `, model: ${value.model}` : ""}`);
    if (value.usage) console.log(`tokens: ${value.usage.input} in, ${value.usage.output} out`);
    console.log(value.cited?.length ? "cited:" : "cited: none");
    for (const c of value.cited ?? []) {
      const s = sources.find((x) => x.n === c.n);
      console.log(`  [${c.n}] ${c.title} part ${c.chunkIndex + 1} (chunk id ${c.chunkId}, score ${s?.score ?? "?"})`);
    }
    if (value.unknownCitations?.length) console.log(`  numbers with no source: ${value.unknownCitations.join(", ")}`);
  }
}

// Minimal Server-Sent Events reader: events are separated by a blank line.
const decoder = new TextDecoder();
let buffer = "";
for await (const chunk of res.body) {
  buffer += decoder.decode(chunk, { stream: true });
  let end;
  while ((end = buffer.indexOf("\n\n")) !== -1) {
    const block = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    const event = block.match(/^event: (.*)$/m)?.[1];
    const data = block.match(/^data: (.*)$/m)?.[1];
    if (event && data) handle(event, data);
  }
}
