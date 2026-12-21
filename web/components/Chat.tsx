"use client";

import { useEffect, useRef, useState } from "react";
import { Answer, citationOrder } from "@/components/Answer";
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

// "Muhammad_Fajarudeen_Software_Engineer_UAE.pdf" -> "Muhammad Fajarudeen Software Engineer UAE"
const prettyTitle = (t: string) => t.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();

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
          const order = citationOrder(t.answer, t.sources);
          const cited = t.sources.filter((s) => order.has(s.n)).sort((x, y) => order.get(x.n)! - order.get(y.n)!);
          const finished = !t.running && (t.done !== null || t.error !== null);
          // An answer that cites nothing (e.g. "I couldn't find that") has no evidence to show;
          // what search returned stays available, folded away.
          const searched = finished && cited.length === 0 ? [...t.sources].sort((x, y) => x.chunkIndex - y.chunkIndex) : [];

          const card = (s: Source, badge?: number) => {
            const isOpen = open?.turnId === t.id && open.source.n === s.n;
            return (
              <li key={s.n} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
                <button
                  type="button"
                  onClick={() => void show(t.id, s)}
                  aria-expanded={isOpen}
                  className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-stone-50"
                >
                  {badge !== undefined && (
                    <span className="mt-0.5 flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-indigo-50 px-1 text-[11px] font-semibold text-indigo-700">
                      {badge}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-stone-800">{prettyTitle(s.title)}</span>
                    {!isOpen && <span className="mt-0.5 line-clamp-2 text-xs text-stone-500">{oneLine(s.preview)}</span>}
                  </span>
                  <svg
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={`mt-1 h-4 w-4 shrink-0 text-stone-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                  >
                    <path d="M5 8l5 5 5-5" />
                  </svg>
                </button>
                {isOpen && (
                  <div className="border-t border-stone-100 bg-stone-50 px-3 py-2.5">
                    {passage ? (
                      <p className="max-h-60 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-stone-700">{passage.content}</p>
                    ) : passageError ? (
                      <p className="text-sm text-red-700">{passageError}</p>
                    ) : (
                      <p className="text-sm text-stone-500">Loading…</p>
                    )}
                  </div>
                )}
              </li>
            );
          };

          return (
            <div key={t.id} className="space-y-3">
              <p className="font-medium">{t.question}</p>
              <div>
                <Answer text={t.answer} sources={t.sources} order={order} onCite={(s) => void show(t.id, s)} />
                {t.running && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-stone-400 align-middle" />}
              </div>
              {t.notice && <p className="text-xs text-amber-700">{t.notice}</p>}
              {t.error && (
                <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
                  {t.error}
                </p>
              )}
              {cited.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-stone-500">
                    {cited.length === 1 ? "Source" : `${cited.length} sources`}
                  </p>
                  <ul className="space-y-2">{cited.map((s) => card(s, order.get(s.n)))}</ul>
                </div>
              )}
              {searched.length > 0 && (
                <details className="text-xs text-stone-500">
                  <summary className="cursor-pointer select-none hover:text-stone-700">
                    Nothing relevant was found. See what was searched ({searched.length})
                  </summary>
                  <ul className="mt-2 space-y-2">{searched.map((s) => card(s))}</ul>
                </details>
              )}
              {t.done?.usage && (
                <p className="text-xs text-stone-400">
                  {t.done.usage.input + t.done.usage.output} tokens used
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
