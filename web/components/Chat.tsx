"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { getPassage, streamAnswer, type DoneInfo, type Passage, type Source } from "@/lib/api";

type Turn = {
  id: number;
  question: string;
  answer: string;
  sources: Source[];
  done: DoneInfo | null;
  notice: string | null;
  error: string | null;
  running: boolean;
};

export function Chat({ readyCount }: { readyCount: number }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState<{ turnId: number; source: Source } | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [passageError, setPassageError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const running = turns.some((t) => t.running);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function patch(id: number, fn: (t: Turn) => Turn) {
    setTurns((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || running) return;
    const id = Date.now();
    setQuestion("");
    setOpen(null);
    setTurns((all) => [
      ...all,
      { id, question: q, answer: "", sources: [], done: null, notice: null, error: null, running: true },
    ]);
    const controller = new AbortController();
    abort.current = controller;
    try {
      await streamAnswer(q, controller.signal, {
        onSources: (sources) => patch(id, (t) => ({ ...t, sources })),
        onToken: (text) => patch(id, (t) => ({ ...t, answer: t.answer + text })),
        onNotice: (notice) => patch(id, (t) => ({ ...t, notice })),
        onError: (error) => patch(id, (t) => ({ ...t, error })),
        onDone: (done) => patch(id, (t) => ({ ...t, done })),
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        patch(id, (t) => ({ ...t, error: err instanceof Error ? err.message : "Something went wrong" }));
      }
    } finally {
      patch(id, (t) => ({ ...t, running: false }));
      abort.current = null;
    }
  }

  async function show(turnId: number, source: Source) {
    if (open?.turnId === turnId && open.source.n === source.n) return setOpen(null);
    setOpen({ turnId, source });
    setPassage(null);
    setPassageError(null);
    try {
      setPassage(await getPassage(source.chunkId));
    } catch (e) {
      setPassageError(e instanceof Error ? e.message : "Could not load the passage");
    }
  }

  return (
    <section className="flex min-h-[28rem] flex-col rounded-xl border border-stone-200 bg-white">
      <div className="flex-1 space-y-8 overflow-y-auto p-5">
        {turns.length === 0 && (
          <p className="text-sm text-stone-500">
            {readyCount === 0
              ? "Upload a document and wait for it to be ready, then ask a question about it."
              : "Ask a question about your documents. Answers cite the passages they came from."}
          </p>
        )}
        {turns.map((t) => {
          const cited = new Set(t.done?.cited.map((c) => c.n));
          // Once the answer is done, show only the sources it cited (or all of them if it cited none).
          const chips = t.done && cited.size > 0 ? t.sources.filter((s) => cited.has(s.n)) : t.sources;
          return (
            <div key={t.id} className="space-y-3">
              <p className="font-medium">{t.question}</p>
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-stone-800">
                {t.answer.split(/(\[\d+\])/g).map((part, i) => {
                  const n = part.match(/^\[(\d+)\]$/)?.[1];
                  const source = n ? t.sources.find((s) => s.n === Number(n)) : undefined;
                  if (!source) return <Fragment key={i}>{part}</Fragment>;
                  return (
                    <button
                      key={i}
                      onClick={() => void show(t.id, source)}
                      className="mx-0.5 rounded bg-indigo-50 px-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      {part}
                    </button>
                  );
                })}
                {t.running && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-stone-400 align-middle" />}
              </div>
              {t.notice && <p className="text-xs text-amber-700">{t.notice}</p>}
              {t.error && (
                <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
                  {t.error}
                </p>
              )}
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chips.map((s) => (
                    <button
                      key={s.n}
                      onClick={() => void show(t.id, s)}
                      className={`rounded-full border px-3 py-1 text-xs ${
                        open?.turnId === t.id && open.source.n === s.n
                          ? "border-indigo-400 bg-indigo-50 text-indigo-800"
                          : "border-stone-300 bg-white text-stone-700 hover:border-stone-400"
                      }`}
                    >
                      [{s.n}] {s.title} · part {s.chunkIndex + 1}
                    </button>
                  ))}
                </div>
              )}
              {open?.turnId === t.id && (
                <blockquote className="rounded-lg border-l-4 border-indigo-300 bg-stone-50 p-3 text-sm text-stone-700">
                  <p className="mb-1 text-xs font-medium text-stone-500">
                    [{open.source.n}] {open.source.title}, part {open.source.chunkIndex + 1}
                  </p>
                  {passage ? (
                    <p className="whitespace-pre-wrap">{passage.content}</p>
                  ) : passageError ? (
                    <p className="text-red-700">{passageError}</p>
                  ) : (
                    <p className="text-stone-500">Loading…</p>
                  )}
                </blockquote>
              )}
              {t.done?.usage && (
                <p className="text-xs text-stone-400">
                  {t.done.usage.input} tokens in, {t.done.usage.output} out
                </p>
              )}
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      <form onSubmit={ask} className="flex gap-2 border-t border-stone-200 p-3">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={1000}
          placeholder="Ask about your documents…"
          className="min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-indigo-400"
        />
        {running ? (
          <button
            type="button"
            onClick={() => abort.current?.abort()}
            className="rounded-lg border border-stone-300 px-4 py-2 text-sm hover:bg-stone-50"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={question.trim().length < 3}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-40"
          >
            Ask
          </button>
        )}
      </form>
    </section>
  );
}
