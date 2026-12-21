import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, toVector } from "../src/lib/db.js";
import { embed } from "../src/lib/embed.js";
import { storeChunks } from "../src/lib/ingest.js";
import { blendScore, buildTsQuery, retrieve, WEIGHT_TEXT, WEIGHT_VECTOR } from "../src/lib/retrieve.js";

describe("buildTsQuery", () => {
  it("OR-joins the words of a question", () => {
    expect(buildTsQuery("How many days of leave?")).toBe("how | many | days | of | leave");
  });

  it("drops duplicates and ignores case", () => {
    expect(buildTsQuery("Leave LEAVE leave")).toBe("leave");
  });

  it("strips punctuation so input cannot break tsquery syntax", () => {
    expect(buildTsQuery("a & b | !c ) ( ' \\ :* 250 AED/day")).toBe("250 | aed | day");
  });

  it("returns an empty string when there are no usable words", () => {
    expect(buildTsQuery("?! ... -")).toBe("");
  });
});

describe("blendScore", () => {
  it("uses the weights in hybrid mode and only the vector score in vector mode", () => {
    expect(WEIGHT_VECTOR + WEIGHT_TEXT).toBeCloseTo(1);
    expect(blendScore(0.5, 0.5)).toBeCloseTo(0.5);
    expect(blendScore(1, 0)).toBeCloseTo(WEIGHT_VECTOR);
    expect(blendScore(0, 1)).toBeCloseTo(WEIGHT_TEXT);
    expect(blendScore(0.4, 0.9, "vector")).toBe(0.4);
  });
});

// Integration test: needs the Docker Postgres. It inserts a throwaway document, then removes it.
let dbUp = false;
try {
  await pool.query("SELECT 1");
  dbUp = true;
} catch {
  /* skipped below */
}

describe.skipIf(!dbUp)("retrieve (database)", () => {
  const title = `vitest-${Date.now()}.txt`;
  let documentId = 0;
  const passages = [
    "The zorblax calibration ritual happens every Thursday at the northern greenhouse.",
    "Quarterly invoices are filed with the finance team by the fifth working day.",
  ];

  beforeAll(async () => {
    const doc = await pool.query<{ id: string }>(
      "INSERT INTO documents (title, status) VALUES ($1, 'ready') RETURNING id",
      [title],
    );
    documentId = Number(doc.rows[0].id);
    const vectors = await embed(passages);
    for (let i = 0; i < passages.length; i++) {
      await pool.query(
        "INSERT INTO chunks (document_id, chunk_index, content, embedding) VALUES ($1, $2, $3, $4::vector)",
        [documentId, i, passages[i], toVector(vectors[i])],
      );
    }
  });

  afterAll(async () => {
    if (documentId) await pool.query("DELETE FROM documents WHERE id = $1", [documentId]);
    await pool.end();
  });

  const mine = (sources: Awaited<ReturnType<typeof retrieve>>) => sources.filter((s) => s.documentId === documentId);

  it("finds the passage that answers the question first", async () => {
    const sources = await retrieve("When is the zorblax calibration ritual?");
    expect(sources[0].documentId).toBe(documentId);
    expect(sources[0].chunkIndex).toBe(0);
  });

  it("returns at most k results, best first, with blended scores", async () => {
    const sources = await retrieve("When are invoices filed?", 2);
    expect(sources.length).toBeLessThanOrEqual(2);
    for (let i = 1; i < sources.length; i++) expect(sources[i - 1].score).toBeGreaterThanOrEqual(sources[i].score);
    for (const s of sources) expect(s.score).toBeCloseTo(blendScore(s.vectorScore, s.textScore));
  });

  it("gives an exact-word match a text score and ignores it in vector mode", async () => {
    const hybrid = mine(await retrieve("zorblax", 6, "hybrid"));
    expect(hybrid[0].textScore).toBeGreaterThan(0);
    const vector = mine(await retrieve("zorblax", 6, "vector"));
    expect(vector.every((s) => s.textScore === 0)).toBe(true);
  });

  it("copes with a question made only of punctuation", async () => {
    await expect(retrieve("?!")).resolves.toBeInstanceOf(Array);
  });

  it("only searches documents that are ready", async () => {
    await pool.query("UPDATE documents SET status = 'processing' WHERE id = $1", [documentId]);
    try {
      expect(mine(await retrieve("zorblax calibration ritual"))).toHaveLength(0);
    } finally {
      await pool.query("UPDATE documents SET status = 'ready' WHERE id = $1", [documentId]);
    }
  });

  it("storing chunks twice replaces them instead of duplicating (idempotent retry)", async () => {
    // storeChunks is what the worker calls on every attempt.
    await storeChunks(documentId, passages);
    await storeChunks(documentId, passages);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM chunks WHERE document_id = $1", [documentId]);
    expect(rows[0].n).toBe(passages.length);
  });

  it("a failed store leaves the previous chunks untouched", async () => {
    // A null chunk makes the insert fail after the old chunks were cleared; the transaction must undo that.
    await expect(storeChunks(documentId, [passages[0], null as unknown as string])).rejects.toThrow();
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM chunks WHERE document_id = $1", [documentId]);
    expect(rows[0].n).toBe(passages.length);
  });
});
