import type {
  Chat,
  ChatSummary,
  ChunkPreview,
  Doc,
  KB,
  Meta,
  Overview,
  Settings,
  StreamEvent,
} from "./types";

const KEY_STORAGE = "chatdocs.apiKey";

/** The model API key lives only in this browser (localStorage), never on the server's disk. */
export function getApiKey(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(KEY_STORAGE) ?? "";
}

export function setApiKey(key: string) {
  if (key) localStorage.setItem(KEY_STORAGE, key);
  else localStorage.removeItem(KEY_STORAGE);
}

function withKey(headers: Record<string, string> = {}, key = getApiKey()) {
  return key ? { ...headers, "X-LLM-Api-Key": key } : headers;
}

async function errorText(r: Response) {
  try {
    const body = await r.json();
    return typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
  } catch {
    return `${r.status} ${r.statusText}`;
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = withKey(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {});
  const r = await fetch(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (!r.ok) throw new Error(await errorText(r));
  return r.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export type ChunkOpts = { strategy: string; chunk_size: number; chunk_overlap: number };

function chunkForm(file: File, o: ChunkOpts) {
  const f = new FormData();
  f.append("file", file);
  f.append("strategy", o.strategy);
  f.append("chunk_size", String(o.chunk_size));
  f.append("chunk_overlap", String(o.chunk_overlap));
  return f;
}

export const api = {
  meta: () => req<Meta>("/api/meta"),
  settings: () => req<Settings>("/api/settings"),
  saveSettings: (s: Partial<Settings>) => req<Settings>("/api/settings", json("PUT", s)),
  testSettings: (s: Partial<Settings>, key: string) =>
    req<{ ok: boolean; reply?: string; error?: string }>("/api/settings/test", {
      ...json("POST", s),
      headers: withKey({ "Content-Type": "application/json" }, key),
    }),

  kbs: () => req<KB[]>("/api/kbs"),
  createKb: (name: string, embedding_model: string) =>
    req<{ name: string }>("/api/kbs", json("POST", { name, embedding_model })),
  deleteKb: (kb: string) => req("/api/kbs/" + encodeURIComponent(kb), { method: "DELETE" }),
  overview: (kb: string, refresh = false) =>
    req<Overview>(`/api/kbs/${encodeURIComponent(kb)}/overview${refresh ? "?refresh=true" : ""}`),
  docs: (kb: string) => req<Doc[]>(`/api/kbs/${encodeURIComponent(kb)}/documents`),
  deleteDoc: (kb: string, id: string) =>
    req(`/api/kbs/${encodeURIComponent(kb)}/documents/${id}`, { method: "DELETE" }),
  preview: (file: File, o: ChunkOpts) =>
    req<ChunkPreview>("/api/chunk-preview", { method: "POST", body: chunkForm(file, o) }),

  /** XHR (not fetch) so we get upload progress. Resolves when indexing finishes. */
  upload(kb: string, file: File, o: ChunkOpts, onUploaded: (pct: number) => void) {
    return new Promise<{ chunks: number }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/kbs/${encodeURIComponent(kb)}/documents`);
      const key = getApiKey();
      if (key) xhr.setRequestHeader("X-LLM-Api-Key", key);
      xhr.upload.onprogress = (e) => e.lengthComputable && onUploaded(Math.round((e.loaded / e.total) * 100));
      xhr.upload.onload = () => onUploaded(100);
      xhr.onload = () => {
        let body: { detail?: string; chunks?: number } = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve({ chunks: body.chunks ?? 0 });
        else reject(new Error(body.detail || `HTTP ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("Network error"));
      xhr.send(chunkForm(file, o));
    });
  },

  chats: (kb: string) => req<ChatSummary[]>(`/api/chats?kb=${encodeURIComponent(kb)}`),
  createChat: (kb: string) => req<Chat>("/api/chats", json("POST", { kb })),
  chat: (id: string) => req<Chat>(`/api/chats/${id}`),
  renameChat: (id: string, title: string) => req<Chat>(`/api/chats/${id}`, json("PATCH", { title })),
  deleteChat: (id: string) => req(`/api/chats/${id}`, { method: "DELETE" }),
  feedback: (chatId: string, messageId: string, value: "up" | "down" | null) =>
    req(`/api/chats/${chatId}/messages/${messageId}/feedback`, json("POST", { value })),

  /** POST a message and read the NDJSON event stream. */
  async stream(
    chatId: string,
    body: { content?: string; doc_ids?: string[] | null; regenerate?: boolean },
    onEvent: (e: StreamEvent) => void,
    signal: AbortSignal,
  ) {
    const r = await fetch(`/api/chats/${chatId}/messages`, {
      method: "POST",
      headers: withKey({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
      signal,
    });
    if (!r.ok || !r.body) throw new Error(await errorText(r));
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) onEvent(JSON.parse(line) as StreamEvent);
      }
    }
  },
};
