"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getConfig, listDocuments, uploadDocument, type Config, type Doc } from "@/lib/api";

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
          placeholder="Demo password to upload"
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
          <li key={d.id} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium" title={d.title}>
                {d.title}
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${badge[d.status]}`}>{d.status}</span>
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              {d.status === "ready" ? `${d.chunks} ${d.chunks === 1 ? "passage" : "passages"}` : d.status === "failed" ? d.error : "Indexing…"}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
