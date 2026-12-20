import { Router } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { asyncHandler } from "../lib/http.js";
import { retrieve } from "../lib/retrieve.js";

// Reads ANTHROPIC_API_KEY, or the profile saved by `ant auth login`.
const client = new Anthropic();
const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

const SYSTEM = `You answer questions using only the numbered sources provided.
Cite sources inline like [1] or [2][3]. If the sources do not contain the answer,
say you could not find it in the uploaded documents. Keep answers short and practical.`;

const Body = z.object({ question: z.string().min(3).max(1000) });

export const askRouter = Router();

askRouter.post("/ask", asyncHandler(async (req, res) => {
  const parsed = Body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "question is required" });

  const sources = await retrieve(parsed.data.question);
  const context = sources.map((s, i) => `[${i + 1}] (${s.title})\n${s.content}`).join("\n\n");

  // Server-Sent Events: tokens stream to the browser as Claude writes them.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  send("sources", sources.map((s, i) => ({ n: i + 1, title: s.title, preview: s.content.slice(0, 200) })));

  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" }, // short Q&A answers do well at low effort
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // if the model declines, the API retries on a fallback model
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Sources:\n${context || "(no sources found)"}\n\nQuestion: ${parsed.data.question}`,
      },
    ],
  });

  res.on("close", () => { if (!res.writableEnded) stream.abort(); });
  stream.on("text", (text) => send("token", text));

  try {
    const final = await stream.finalMessage();
    send("done", {
      stopReason: final.stop_reason,
      usage: { input: final.usage.input_tokens, output: final.usage.output_tokens },
    });
  } catch (err) {
    send("error", { message: err instanceof Anthropic.APIError ? err.message : "Something went wrong" });
  } finally {
    res.end();
  }
}));
