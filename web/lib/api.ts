export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export type Doc = {
  id: string;
  title: string;
  status: "queued" | "processing" | "ready" | "failed";
  error: string | null;
  created_at: string;
  chunks: number;
};

export type Source = {
  n: number;
  chunkId: number;
  documentId: number;
  chunkIndex: number;
  title: string;
  score: number;
  preview: string;
};

export type Passage = { id: number; title: string; chunkIndex: number; content: string };

export type DoneInfo = {
  stopReason: string;
  model?: string;
  cited: { n: number }[];
  unknownCitations: number[];
  usage?: { input: number; output: number };
};

export type Handlers = {
  onSources: (s: Source[]) => void;
  onToken: (t: string) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  onDone: (d: DoneInfo) => void;
};

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body?.error) return String(body.error);
  } catch {
    /* not JSON */
  }
  return `Request failed (HTTP ${res.status})`;
}

export async function listDocuments(): Promise<Doc[]> {
  const res = await fetch(`${API}/api/documents`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res));
  return res.json();
}

export type Config = {
  demo: boolean;
  uploads: "open" | "password" | "disabled";
  llm?: { provider: "anthropic" | "gemini"; model: string };
};

export async function getConfig(): Promise<Config> {
  const res = await fetch(`${API}/api/config`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res));
  return res.json();
}

export async function uploadDocument(file: File, demoPassword?: string): Promise<void> {
  const body = new FormData();
  body.append("file", file);
  const headers: Record<string, string> = demoPassword ? { "X-Demo-Password": demoPassword } : {};
  const res = await fetch(`${API}/api/documents`, { method: "POST", body, headers });
  if (!res.ok) throw new Error(await errorMessage(res));
}

export async function deleteDocument(id: number | string, demoPassword?: string): Promise<void> {
  const headers: Record<string, string> = demoPassword ? { "X-Demo-Password": demoPassword } : {};
  const res = await fetch(`${API}/api/documents/${id}`, { method: "DELETE", headers });
  // 404 means it is already gone, which is what the user wanted.
  if (!res.ok && res.status !== 404) throw new Error(await errorMessage(res));
}

export async function getPassage(chunkId: number): Promise<Passage> {
  const res = await fetch(`${API}/api/chunks/${chunkId}`);
  if (!res.ok) throw new Error(await errorMessage(res));
  return res.json();
}

// POSTs the question and reads the Server-Sent Events from the response body with fetch and a
// ReadableStream (EventSource can only send GET requests). Aborting the signal closes the connection,
// which makes the API stop the Claude call.
export async function streamAnswer(question: string, signal: AbortSignal, on: Handlers): Promise<void> {
  const res = await fetch(`${API}/api/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(await errorMessage(res));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    const event = block.match(/^event: (.*)$/m)?.[1];
    const data = block.match(/^data: (.*)$/m)?.[1];
    if (!event || data === undefined) return;
    const value = JSON.parse(data);
    if (event === "sources") on.onSources(value);
    else if (event === "token") on.onToken(value);
    else if (event === "notice") on.onNotice(value.message);
    else if (event === "error") on.onError(value.message);
    else if (event === "done") on.onDone(value);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      dispatch(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
    }
  }
}
