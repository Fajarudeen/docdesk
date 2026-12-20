// Paragraph-aware chunker: ~1,200 characters with ~200 characters of overlap.
// Each chunk ends at the best natural break before the size limit (paragraph, then line,
// then sentence, then word), so chunks never stop in the middle of a word.
const BREAKS = ["\n\n", "\n", ". ", " "];

function cutPoint(text: string, start: number, end: number, minEnd: number): number {
  for (const sep of BREAKS) {
    const at = text.lastIndexOf(sep, end - sep.length);
    if (at >= minEnd) return at + sep.length;
  }
  return end; // one very long "word": cut where we must
}

export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const clean = text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) end = cutPoint(clean, start, end, start + size / 2);
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    // Step back for overlap, then forward to the start of a word.
    let next = Math.max(end - overlap, start + 1);
    const space = clean.indexOf(" ", next);
    if (space !== -1 && space < end) next = space + 1;
    start = next;
  }
  return chunks.filter(Boolean);
}
