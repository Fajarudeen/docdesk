"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Answer, citationOrder } from "@/components/Answer";
import { Alert, Chevron, Menu, Plus, Search, Send, Sparkle, Spinner, StopSquare } from "@/components/icons";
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

const MAX = 1000;
const SUGGESTIONS = [
  "Summarise the main points",
  "What dates or deadlines are mentioned?",
  "List the key skills or requirements",
  "What are the rules about leave?",
];

// "Muhammad_Fajarudeen_Software_Engineer_UAE.pdf" -> "Muhammad Fajarudeen Software Engineer UAE"
const prettyTitle = (t: string) => t.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();

type Props = {
  readyCount: number | null;
  onOpenLibrary: () => void;
};

export function Chat({ readyCount, onOpenLibrary }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [open, setOpen] = useState<{ turnId: number; source: Source } | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [passageError, setPassageError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const running = turns.some((t) => t.running);
  const noDocs = readyCount === 0;

  // Follow the answer as it streams, unless the reader has scrolled up to read something.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [turns]);

  // Grow the question box with its content, up to a limit.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [question]);

  useEffect(() => box.current?.focus(), []);

  function patch(id: number, fn: (t: Turn) => Turn) {
    setTurns((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  }

  async function ask(text: string) {
    const q = text.trim();
    if (q.length < 3 || running || noDocs) return;
    const id = Date.now();
    setQuestion("");
    setOpen(null);
    stickToBottom.current = true;
    setTurns((all) => [
      ...all,
      { id, question: q, answer: "", sources: [], done: null, notice: null, error: null, running: true },
    ]);
    const controller = new AbortController();
    abort.current = controller;
    try {
      await streamAnswer(q, controller.signal, {
        onSources: (sources) => patch(id, (t) => ({ ...t, sources })),
        onToken: (token) => patch(id, (t) => ({ ...t, answer: t.answer + token })),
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

  function newChat() {
    abort.current?.abort();
    setTurns([]);
    setOpen(null);
    box.current?.focus();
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

  const sourceCard = (t: Turn, s: Source, badge?: number) => {
    const isOpen = open?.turnId === t.id && open.source.n === s.n;
    return (
      <li
        key={s.n}
        className={`overflow-hidden rounded-xl border bg-white transition ${
          isOpen ? "border-cyan-200 shadow-sm ring-4 ring-cyan-500/5" : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <button
          type="button"
          onClick={() => void show(t.id, s)}
          aria-expanded={isOpen}
          className="flex w-full items-start gap-3 px-3.5 py-3 text-left"
        >
          {badge !== undefined ? (
            <span className="mt-px flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-cyan-50 px-1 text-[11px] font-semibold text-cyan-700 ring-1 ring-cyan-100">
              {badge}
            </span>
          ) : (
            <Search className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-slate-800">{prettyTitle(s.title)}</span>
            {!isOpen && <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500">{oneLine(s.preview)}</span>}
          </span>
          <Chevron className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>
        {isOpen && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 py-3">
            {passage ? (
              <p className="scroll-thin max-h-64 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700">
                {passage.content}
              </p>
            ) : passageError ? (
              <p className="text-sm text-rose-700">{passageError}</p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <Spinner className="h-3.5 w-3.5" /> Loading passage
              </p>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/80 px-4 backdrop-blur sm:px-6">
        <button
          type="button"
          onClick={onOpenLibrary}
          aria-label="Open library"
          className="-ml-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <img src="/logo-mark.png" alt="" className="h-7 w-7 md:hidden" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold tracking-tight">Ask your documents</h1>
          <p className="truncate text-xs text-slate-500">
            {readyCount === null
              ? "Loading library…"
              : readyCount === 0
                ? "No documents ready yet"
                : `Searching ${readyCount} ${readyCount === 1 ? "document" : "documents"}`}
          </p>
        </div>
        <button
          type="button"
          onClick={newChat}
          disabled={turns.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">New chat</span>
        </button>
      </header>

      {/* Conversation: the only part of the page that scrolls */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
          {turns.length === 0 ? (
            <div className="animate-fade-up flex min-h-[55vh] flex-col items-center justify-center text-center">
              <img src="/logo-mark.png" alt="DocDesk" className="h-14 w-14 rounded-2xl shadow-lg shadow-indigo-500/20" />
              <h2 className="mt-5 text-xl font-semibold tracking-tight sm:text-2xl">
                {noDocs ? "Add a document to get started" : "What would you like to know?"}
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                {noDocs
                  ? "Upload a PDF, Markdown or text file. Once it is indexed, ask questions in plain language."
                  : "Answers come only from your documents, and every claim links to the passage it came from."}
              </p>
              {noDocs ? (
                <button
                  type="button"
                  onClick={onOpenLibrary}
                  className="mt-6 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:from-cyan-600 hover:to-indigo-700 md:hidden"
                >
                  Open library
                </button>
              ) : (
                readyCount !== null && (
                  <div className="mt-8 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void ask(s)}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 shadow-sm transition hover:-translate-y-px hover:border-cyan-200 hover:shadow-md"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {turns.map((t) => {
                const order = citationOrder(t.answer, t.sources);
                const cited = t.sources
                  .filter((s) => order.has(s.n))
                  .sort((x, y) => order.get(x.n)! - order.get(y.n)!);
                const finished = !t.running && (t.done !== null || t.error !== null);
                // An answer that cites nothing (e.g. "I couldn't find that") has no evidence to show;
                // what search returned stays available, folded away.
                const searched =
                  finished && cited.length === 0 ? [...t.sources].sort((x, y) => x.chunkIndex - y.chunkIndex) : [];
                const thinking = t.running && !t.answer;

                return (
                  <div key={t.id} className="space-y-5">
                    {/* Question */}
                    <div className="animate-fade-up flex justify-end">
                      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-gradient-to-r from-indigo-600 to-indigo-500 px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-sm">
                        {t.question}
                      </p>
                    </div>

                    {/* Answer */}
                    <div className="animate-fade-up flex gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-sm">
                        <Sparkle className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-4 pt-1">
                        {thinking && (
                          <p className="flex items-center gap-2 text-sm text-slate-500">
                            <Spinner className="h-4 w-4 text-cyan-500" />
                            {t.sources.length ? `Reading ${t.sources.length} passages` : "Searching your documents"}
                          </p>
                        )}
                        {t.answer && (
                          <div>
                            <Answer text={t.answer} sources={t.sources} order={order} onCite={(s) => void show(t.id, s)} />
                            {t.running && (
                              <span className="ml-0.5 inline-block h-4 w-[3px] animate-pulse rounded-full bg-cyan-400 align-middle" />
                            )}
                          </div>
                        )}
                        {t.notice && (
                          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-100">{t.notice}</p>
                        )}
                        {t.error && (
                          <div role="alert" className="flex gap-2.5 rounded-xl bg-rose-50 px-3.5 py-3 text-sm text-rose-800 ring-1 ring-rose-100">
                            <Alert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                            <span className="min-w-0">{t.error}</span>
                          </div>
                        )}
                        {cited.length > 0 && (
                          <div>
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              {cited.length === 1 ? "Source" : `${cited.length} sources`}
                            </p>
                            <ul className="space-y-2">{cited.map((s) => sourceCard(t, s, order.get(s.n)))}</ul>
                          </div>
                        )}
                        {searched.length > 0 && (
                          <details className="group/details">
                            <summary className="inline-flex cursor-pointer select-none list-none items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 [&::-webkit-details-marker]:hidden">
                              <Chevron className="h-3.5 w-3.5 -rotate-90 transition-transform group-open/details:rotate-0" />
                              Show the {searched.length} passages that were searched
                            </summary>
                            <ul className="mt-2 space-y-2">{searched.map((s) => sourceCard(t, s))}</ul>
                          </details>
                        )}
                        {t.done?.usage && (
                          <p className="text-[11px] text-slate-400">
                            {(t.done.usage.input + t.done.usage.output).toLocaleString()} tokens
                            {t.done.model ? ` · ${t.done.model}` : ""}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Composer: pinned to the bottom */}
      <div className="shrink-0 border-t border-slate-200/70 bg-white/80 backdrop-blur">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="mx-auto w-full max-w-3xl px-4 py-3 sm:px-6 sm:py-4"
        >
          <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-cyan-300 focus-within:ring-4 focus-within:ring-cyan-500/10">
            <textarea
              ref={box}
              rows={1}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(question);
                }
              }}
              maxLength={MAX}
              disabled={noDocs}
              placeholder={noDocs ? "Upload a document first" : "Ask about your documents"}
              aria-label="Your question"
              className="max-h-[200px] min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-6 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
            />
            {running ? (
              <button
                type="button"
                onClick={() => abort.current?.abort()}
                aria-label="Stop answering"
                title="Stop"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition hover:bg-slate-700"
              >
                <StopSquare className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={question.trim().length < 3 || noDocs}
                aria-label="Send question"
                title="Send"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm transition hover:from-cyan-600 hover:to-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:bg-none"
              >
                <Send className="h-5 w-5" />
              </button>
            )}
          </div>
          <div className="mt-2 flex justify-between px-1 text-[11px] text-slate-400">
            <span>
              <span className="hidden sm:inline">Enter to send · Shift + Enter for a new line · </span>
              AI answers can be wrong, so check the sources.
            </span>
            {question.length > MAX * 0.8 && (
              <span className={question.length >= MAX ? "text-rose-500" : ""}>
                {question.length}/{MAX}
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
