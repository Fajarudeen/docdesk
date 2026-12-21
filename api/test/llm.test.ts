import { afterEach, describe, expect, it, vi } from "vitest";
import { createProvider, LlmError } from "../src/lib/llm.js";

function sse(...events: object[]) {
  // Split mid-event on purpose: network chunks do not line up with SSE events.
  const text = events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join("");
  const mid = Math.floor(text.length / 2);
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(text.slice(0, mid)));
        c.enqueue(enc.encode(text.slice(mid)));
        c.close();
      },
    }),
  );
}

const req = (onText = vi.fn()) => ({
  system: "sys",
  user: "usr",
  signal: new AbortController().signal,
  onText,
  onNotice: vi.fn(),
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("gemini provider", () => {
  it("streams text, reads usage, and keeps the key out of the URL", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(
      sse(
        { candidates: [{ content: { parts: [{ text: "Staff get 25 days " }] } }] },
        { candidates: [{ content: { parts: [{ text: "[1]." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 9 } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onText = vi.fn();
    const out = await createProvider("gemini").stream(req(onText));
    expect(out.text).toBe("Staff get 25 days [1].");
    expect(onText).toHaveBeenCalledTimes(2);
    expect(out).toMatchObject({ stopReason: "stop", refused: false, usage: { input: 120, output: 9 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain("test-key");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
  });

  it("ignores thought parts and flags blocked answers as refused", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      sse({ candidates: [{ content: { parts: [{ text: "thinking", thought: true }] }, finishReason: "SAFETY" }] }),
    ));
    const out = await createProvider("gemini").stream(req());
    expect(out.text).toBe("");
    expect(out.refused).toBe(true);
  });

  it("turns an API error into a safe LlmError", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 }),
    ));
    await expect(createProvider("gemini").stream(req())).rejects.toThrow(/\(400\): API key not valid/);
  });

  it("explains a missing key without calling the network", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(createProvider("gemini").stream(req())).rejects.toBeInstanceOf(LlmError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("createProvider", () => {
  it("rejects an unknown provider name", () => {
    expect(() => createProvider("nope")).toThrow(/LLM_PROVIDER/);
  });
});
