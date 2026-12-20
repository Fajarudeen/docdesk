// Simple paragraph-aware chunker: ~1,200 characters with ~200 characters of overlap.
export function chunkText(text: string, size = 1200, overlap = 200): string[] {
  const clean = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    const breakAt = clean.lastIndexOf("\n\n", end);
    if (end < clean.length && breakAt > start + size / 2) end = breakAt;
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks.filter(Boolean);
}
