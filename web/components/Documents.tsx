"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDocument, getConfig, listDocuments, uploadDocument, type Config, type Doc } from "@/lib/api";

const badge: Record<Doc["status"], string> = {
  queued: "bg-stone-200 text-stone-700",
  processing: "bg-amber-100 text-amber-800",
  ready: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
};

export function Documents({ onReadyCount }: { onReadyCount: (n: number) => void }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState<Doc["id"] | null>(null);
  const [removing, setRemoving] = useState<Doc["id"] | null>(null);

  useEffect(() => {
    getConfig().then(setConfig).catch(() => setConfig({ demo: false, uploads: "open" }));
    setPassword(sessionStorage.getItem("demoPassword") ?? "");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const list = await listDocuments();
      setDocs(list);
      onReadyCount(list.filter((d) => d.status === "ready").length);
      setError(null);
    } catch {
      setError("Can't reach the API. Is it running on port 3001?");
    }
  }, [onReadyCount]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Poll while anything is still being indexed.
  const pending = docs.some((d) => d.status === "queued" || d.status === "processing");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void refresh(), 2000);
    return () => clearInterval(t);
  }, [pending, refresh]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await uploadDocument(file, password || undefined);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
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

  return (
    <section>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Documents</h2>
      {config?.uploads === "disabled" && (
        <p className="mt-3 rounded-lg bg-stone-100 px-3 py-3 text-sm text-stone-600">
          This is a demo: uploads are turned off. Ask questions about the documents below.
        </p>
      )}
      {config?.uploads === "password" && (
        <input
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            sessionStorage.setItem("demoPassword", e.target.value);
          }}
          placeholder="Demo password to add or remove documents"
          autoComplete="off"
          className="mt-3 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-indigo-400"
        />
      )}
      {config?.uploads !== "disabled" && (
      <label
        className={`mt-3 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed border-stone-300 bg-white px-4 py-6 text-center text-sm text-stone-600 hover:border-stone-400 ${uploading ? "opacity-60" : ""}`}
      >
        <span className="font-medium text-stone-800">{uploading ? "Uploading…" : "Upload a document"}</span>
        <span className="mt-1 text-xs">PDF, Markdown or text, up to 10 MB</span>
        <input
          ref={input}
          type="file"
          accept=".pdf,.md,.txt"
          className="sr-only"
          disabled={uploading}
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </label>
      )}
      {error && (
        <p role="alert" className="mt-2 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-4 space-y-2">
        {docs.length === 0 && !error && <li className="text-sm text-stone-500">Nothing uploaded yet.</li>}
        {docs.map((d) => (
          <li key={d.id} className="group rounded-lg border border-stone-200 bg-white px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-medium" title={d.title}>
                {d.title}
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className={`rounded-full px-2 py-0.5 text-xs ${badge[d.status]}`}>{d.status}</span>
                {canChange && confirming !== d.id && (
                  <button
                    type="button"
                    onClick={() => setConfirming(d.id)}
                    aria-label={`Remove ${d.title}`}
                    title="Remove"
                    className="rounded p-1 text-stone-400 opacity-60 hover:bg-red-50 hover:text-red-600 focus:opacity-100 group-hover:opacity-100"
                  >
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
                      <path d="M4 6h12M8 6V4.5A1.5 1.5 0 0 1 9.5 3h1A1.5 1.5 0 0 1 12 4.5V6m2 0-.6 9.1A2 2 0 0 1 11.4 17H8.6a2 2 0 0 1-2-1.9L6 6m2.5 3v5m3-5v5" />
                    </svg>
                  </button>
                )}
              </span>
            </div>
            {confirming === d.id ? (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-red-50 px-2 py-1.5">
                <span className="text-xs text-red-800">Remove it? Answers will stop using it.</span>
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    disabled={removing === d.id}
                    className="rounded px-2 py-1 text-xs text-stone-600 hover:bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(d)}
                    disabled={removing === d.id}
                    className="rounded bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    {removing === d.id ? "Removing…" : "Remove"}
                  </button>
                </span>
              </div>
            ) : (
              <p className="mt-0.5 text-xs text-stone-500">
                {d.status === "ready" ? `${d.chunks} ${d.chunks === 1 ? "passage" : "passages"}` : d.status === "failed" ? d.error : "Indexing…"}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
