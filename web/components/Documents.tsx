"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDocument, listDocuments, uploadDocument, type Config, type Doc } from "@/lib/api";
import { Alert, Close, Lock, Logo, Spinner, Trash, Upload } from "@/components/icons";

const ACCEPT = [".pdf", ".md", ".txt"];

function fileKind(title: string) {
  const ext = title.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return { label: "PDF", className: "bg-rose-50 text-rose-600 ring-rose-100" };
  if (ext === "md") return { label: "MD", className: "bg-sky-50 text-sky-600 ring-sky-100" };
  return { label: "TXT", className: "bg-slate-100 text-slate-600 ring-slate-200" };
}

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

type Props = {
  config: Config | null;
  onReadyCount: (n: number) => void;
  onClose: () => void; // closes the mobile drawer
};

export function Documents({ config, onReadyCount, onClose }: Props) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState<Doc["id"] | null>(null);
  const [removing, setRemoving] = useState<Doc["id"] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setPassword(sessionStorage.getItem("demoPassword") ?? ""), []);

  const refresh = useCallback(async () => {
    try {
      const list = await listDocuments();
      setDocs(list);
      onReadyCount(list.filter((d) => d.status === "ready").length);
      setError(null);
    } catch {
      setDocs((d) => d ?? []);
      setError("Can't reach the API. Check that it is running.");
    }
  }, [onReadyCount]);

  useEffect(() => void refresh(), [refresh]);

  // Poll while anything is still being indexed.
  const pending = docs?.some((d) => d.status === "queued" || d.status === "processing") ?? false;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void refresh(), 2000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!ACCEPT.some((ext) => file.name.toLowerCase().endsWith(ext))) {
      return setError("Only PDF, Markdown (.md) and text (.txt) files are supported.");
    }
    if (file.size > 10 * 1024 * 1024) return setError("That file is over 10 MB.");
    setUploading(file.name);
    setError(null);
    try {
      await uploadDocument(file, password || undefined);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(d: Doc) {
    setRemoving(d.id);
    setError(null);
    try {
      await deleteDocument(d.id, password || undefined);
      setConfirming(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the document");
    } finally {
      setRemoving(null);
    }
  }

  const canChange = config !== null && config.uploads !== "disabled";
  const ready = docs?.filter((d) => d.status === "ready").length ?? 0;

  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white">
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-100 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm shadow-indigo-500/30">
          <Logo className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold tracking-tight">DocDesk</p>
          <p className="truncate text-xs text-slate-500">Cited answers from your files</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close library"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"
        >
          <Close className="h-5 w-5" />
        </button>
      </div>

      {/* Upload */}
      <div className="shrink-0 space-y-3 p-4">
        {config?.uploads === "disabled" && (
          <div className="flex gap-2.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            This is a public demo, so uploads are off. Ask questions about the documents below.
          </div>
        )}
        {config?.uploads === "password" && (
          <label className="block">
            <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Lock className="h-3.5 w-3.5" /> Demo password
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                sessionStorage.setItem("demoPassword", e.target.value);
              }}
              placeholder="Needed to add or remove files"
              autoComplete="off"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
            />
          </label>
        )}
        {canChange && (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void onFile(e.dataTransfer.files?.[0]);
            }}
            className={`group flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-3.5 transition ${
              dragging
                ? "border-indigo-400 bg-indigo-50"
                : "border-slate-300 bg-slate-50/60 hover:border-indigo-300 hover:bg-indigo-50/40"
            } ${uploading ? "pointer-events-none opacity-70" : ""}`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200 transition group-hover:ring-indigo-200">
              {uploading ? <Spinner className="h-4 w-4" /> : <Upload className="h-[18px] w-[18px]" />}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-slate-800">
                {uploading ? `Uploading ${uploading}` : dragging ? "Drop to upload" : "Upload a document"}
              </span>
              <span className="block text-xs text-slate-500">PDF, MD or TXT · max 10 MB</span>
            </span>
            <input
              ref={input}
              type="file"
              accept={ACCEPT.join(",")}
              className="sr-only"
              disabled={!!uploading}
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
        )}
        {error && (
          <div role="alert" className="flex gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700 ring-1 ring-rose-100">
            <Alert className="mt-px h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss" className="shrink-0 text-rose-400 hover:text-rose-600">
              <Close className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Library */}
      <div className="flex shrink-0 items-baseline justify-between px-5 pb-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Library</h2>
        {docs && docs.length > 0 && (
          <span className="text-[11px] text-slate-400">
            {ready} of {docs.length} ready
          </span>
        )}
      </div>
      <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {docs === null &&
          [0, 1].map((i) => (
            <li key={i} className="flex items-center gap-3 rounded-xl px-2 py-2.5">
              <span className="h-9 w-9 animate-pulse rounded-lg bg-slate-100" />
              <span className="flex-1 space-y-1.5">
                <span className="block h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                <span className="block h-2.5 w-1/3 animate-pulse rounded bg-slate-100" />
              </span>
            </li>
          ))}
        {docs?.length === 0 && !error && (
          <li className="px-2 py-6 text-center text-sm text-slate-400">No documents yet. Upload one to start.</li>
        )}
        {docs?.map((d) => {
          const kind = fileKind(d.title);
          const busy = d.status === "queued" || d.status === "processing";
          return (
            <li key={d.id} className="group rounded-xl px-2 py-2 transition hover:bg-slate-50">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ring-1 ${kind.className}`}
                >
                  {kind.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800" title={d.title}>
                    {d.title}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    {busy ? (
                      <>
                        <Spinner className="h-3 w-3 text-indigo-500" />
                        <span className="text-indigo-600">{d.status === "queued" ? "Waiting to index" : "Indexing"}</span>
                      </>
                    ) : d.status === "failed" ? (
                      <span className="truncate text-rose-600" title={d.error ?? undefined}>
                        Failed{d.error ? `: ${d.error}` : ""}
                      </span>
                    ) : (
                      <>
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {d.chunks} {d.chunks === 1 ? "passage" : "passages"}
                        <span className="text-slate-300">·</span>
                        {ago(d.created_at)}
                      </>
                    )}
                  </p>
                </div>
                {canChange && confirming !== d.id && (
                  <button
                    type="button"
                    onClick={() => setConfirming(d.id)}
                    aria-label={`Remove ${d.title}`}
                    title="Remove"
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 opacity-100 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Trash className="h-4 w-4" />
                  </button>
                )}
              </div>
              {confirming === d.id && (
                <div className="animate-fade-up mt-2 rounded-lg bg-rose-50 p-2.5 ring-1 ring-rose-100">
                  <p className="text-xs text-rose-800">Remove this document? Answers will stop using it.</p>
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirming(null)}
                      disabled={removing === d.id}
                      className="rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(d)}
                      disabled={removing === d.id}
                      className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
                    >
                      {removing === d.id && <Spinner className="h-3 w-3" />}
                      {removing === d.id ? "Removing" : "Remove"}
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Footer */}
      {config?.llm && (
        <div className="shrink-0 border-t border-slate-100 px-5 py-3 text-[11px] text-slate-400">
          Answers by{" "}
          <span className="font-medium text-slate-500">
            {config.llm.provider === "gemini" ? "Gemini" : "Claude"}
          </span>{" "}
          · {config.llm.model}
        </div>
      )}
    </div>
  );
}
