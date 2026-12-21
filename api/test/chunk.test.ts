import { describe, expect, it } from "vitest";
import { chunkText } from "../src/lib/chunk.js";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("chunkText", () => {
  it("returns nothing for empty or whitespace-only text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("  \n\n \t ")).toEqual([]);
  });

  it("keeps short text as one chunk", () => {
    expect(chunkText("Hello world.")).toEqual(["Hello world."]);
  });

  it("normalises carriage returns, trailing spaces and runs of blank lines", () => {
    expect(chunkText("one  \r\n\r\n\r\n\r\ntwo")).toEqual(["one\n\ntwo"]);
  });

  it("never makes a chunk longer than the size limit", () => {
    const chunks = chunkText(words(1000), 500, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(500);
  });

  it("never cuts a word in half", () => {
    const text = words(400);
    const vocabulary = new Set(text.split(" "));
    for (const c of chunkText(text, 300, 60)) {
      for (const w of c.split(/\s+/)) expect(vocabulary.has(w)).toBe(true);
    }
  });

  it("overlaps neighbouring chunks so a fact on a boundary stays whole", () => {
    const chunks = chunkText(words(600), 400, 100);
    for (let i = 1; i < chunks.length; i++) {
      const firstWordOfNext = chunks[i].split(" ")[0];
      expect(chunks[i - 1]).toContain(firstWordOfNext);
    }
  });

  it("covers every word of the input", () => {
    const text = words(800);
    const joined = chunkText(text, 400, 80).join(" ");
    for (let i = 0; i < 800; i += 37) expect(joined).toContain(`word${i}`);
    expect(joined).toContain("word799");
  });

  it("prefers paragraph breaks to cut on", () => {
    const para = "a".repeat(30) + " " + "b".repeat(30);
    const text = `${para}\n\n${para}\n\n${para}\n\n${para}`;
    const chunks = chunkText(text, 150, 20);
    expect(chunks[0].endsWith("b".repeat(30))).toBe(true);
  });

  it("terminates on one very long word with no spaces", () => {
    const chunks = chunkText("x".repeat(5000), 1200, 200);
    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((c) => c.length <= 1200)).toBe(true);
  });

  it("supports the smaller 800/150 setting", () => {
    const chunks = chunkText(words(1000), 800, 150);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(800);
  });
});
