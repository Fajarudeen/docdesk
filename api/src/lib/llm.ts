import Anthropic from "@anthropic-ai/sdk";

// One small interface over the two model providers, so /api/ask does not care which is in use.
// LLM_PROVIDER=anthropic (default) or gemini. Only the chosen provider's credentials are needed.

export interface LlmRequest {
  system: string;
  user: string;
  signal: AbortSignal; // aborting stops generation, so a closed browser tab stops costing tokens
  onText: (text: string) => void;
  onNotice: (notice: { message: string; model?: string }) => void;
}

export interface LlmResult {
  text: string;
  model: string;
  stopReason: string;
  refused: boolean;
  usage: { input: number; output: number };
}

export interface LlmProvider {
  name: "anthropic" | "gemini";
  model: string;
  stream(req: LlmRequest): Promise<LlmResult>;
}

/** An error whose message is safe to show to the user (never contains credentials). */
export class LlmError extends Error {}

// ---------- Anthropic ----------

function anthropicProvider(): LlmProvider {
  // Reads ANTHROPIC_API_KEY, or the profile saved by `ant auth login`.
  // Credentials are checked on the first request, so the rest of the API runs without them.
  const client = new Anthropic();
  const model = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

  return {
    name: "anthropic",
    model,
    async stream(req) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16000, // thinking also counts toward this, so leave room
          output_config: { effort: "low" }, // short Q&A answers do well at low effort
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default", // if the model declines, the API retries on a fallback model
          system: req.system,
          messages: [{ role: "user", content: req.user }],
        },
        { signal: req.signal },
      );
      stream.on("text", req.onText);
      stream.on("streamEvent", (event) => {
        // A declined answer that the API retries on a fallback model shows up as a "fallback" block.
        if (event.type === "content_block_start" && event.content_block.type === "fallback") {
          req.onNotice({
            message: "Switched to a fallback model for the rest of this answer.",
            model: event.content_block.to.model,
          });
        }
      });
      try {
        const final = await stream.finalMessage();
        return {
          text: final.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
          model: final.model,
          stopReason: String(final.stop_reason),
          refused: final.stop_reason === "refusal",
          usage: { input: final.usage.input_tokens, output: final.usage.output_tokens },
        };
      } catch (err) {
        // SDK errors (missing credentials, 401, 429, overloaded) carry a useful message.
        if (err instanceof Anthropic.AnthropicError && !(err instanceof Anthropic.APIUserAbortError)) {
          throw new LlmError(err.message);
        }
        throw err;
      }
    },
  };
}

// ---------- Gemini (plain REST, no extra dependency) ----------

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_BLOCKED = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY"]);

function geminiProvider(): LlmProvider {
  const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

  return {
    name: "gemini",
    model,
    async stream(req) {
      const key = process.env.GEMINI_API_KEY;
      if (!key) {
        throw new LlmError("GEMINI_API_KEY is not set. Create a free key at aistudio.google.com and add it to api/.env.");
      }

      // The key goes in a header, not the URL, so it cannot end up in logs or error text.
      const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: "user", parts: [{ text: req.user }] }],
          generationConfig: { temperature: 0.2 },
        }),
        signal: req.signal,
      });

      if (!res.ok || !res.body) {
        let detail = "";
        try {
          const body = (await res.json()) as { error?: { message?: string } };
          detail = body.error?.message ?? "";
        } catch {
          /* not JSON; keep the status line only */
        }
        throw new LlmError(`Gemini request failed (${res.status})${detail ? `: ${detail}` : ""}`);
      }

      let text = "";
      let finish = "STOP";
      let blocked = false;
      let input = 0;
      let output = 0;

      const handle = (payload: string) => {
        if (!payload || payload === "[DONE]") return;
        const chunk = JSON.parse(payload) as {
          candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
          promptFeedback?: { blockReason?: string };
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };
        if (chunk.promptFeedback?.blockReason) blocked = true;
        const cand = chunk.candidates?.[0];
        for (const part of cand?.content?.parts ?? []) {
          if (part.text && !part.thought) {
            text += part.text;
            req.onText(part.text);
          }
        }
        if (cand?.finishReason) {
          finish = cand.finishReason;
          if (GEMINI_BLOCKED.has(finish)) blocked = true;
        }
        if (chunk.usageMetadata) {
          input = chunk.usageMetadata.promptTokenCount ?? input;
          output = chunk.usageMetadata.candidatesTokenCount ?? output;
        }
      };

      // Server-Sent Events: events are separated by a blank line; each has one "data:" line.
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(part, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() ?? "";
        for (const ev of events) {
          for (const line of ev.split(/\r?\n/)) if (line.startsWith("data:")) handle(line.slice(5).trim());
        }
      }
      for (const line of buffer.split(/\r?\n/)) if (line.startsWith("data:")) handle(line.slice(5).trim());

      return { text, model, stopReason: blocked ? "refusal" : finish.toLowerCase(), refused: blocked, usage: { input, output } };
    },
  };
}

export function createProvider(name = process.env.LLM_PROVIDER ?? "anthropic"): LlmProvider {
  if (name === "gemini") return geminiProvider();
  if (name === "anthropic") return anthropicProvider();
  throw new Error(`LLM_PROVIDER must be "anthropic" or "gemini", got "${name}"`);
}
