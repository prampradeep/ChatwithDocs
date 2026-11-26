export type Source = {
  n: number;
  source: string;
  label: string;
  page: number;
  doc_id: string;
  chunk_index: number;
  score: number;
  text: string;
};

export type LiveStep = { label: string; done: boolean };

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
  sources?: Source[];
  steps?: string[];
  feedback?: "up" | "down" | null;
  stopped?: boolean;
  error?: string | null;
  /** client-only, while streaming */
  pending?: boolean;
  liveSteps?: LiveStep[];
};

export type ChatSummary = {
  id: string;
  kb: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: number;
};

export type Chat = Omit<ChatSummary, "messages"> & { messages: Message[] };

export type KB = { name: string; embedding_model: string; count: number; documents: number };

export type Doc = {
  doc_id: string;
  source: string;
  chunks: number;
  strategy: string;
  chunk_size: number;
  overlap: number;
  added: string;
  chars: number;
  pages: number;
  size: number;
  type: string;
};

export type Overview = {
  kb: string;
  stats: {
    documents: number;
    chunks: number;
    pages: number;
    words: number;
    size_bytes: number | null;
    file_types: Record<string, number>;
    last_updated: string | null;
    embedding_model: string;
  };
  summary: string;
  starters: string[];
  summary_source: "ai" | "auto" | "empty";
  summary_error: string | null;
};

export type Settings = {
  base_url: string;
  model: string;
  temperature: number;
  max_tokens: number;
  hide_reasoning: boolean;
  top_k: number;
  min_score: number;
  history_turns: number;
  system_prompt: string;
  chunk_strategy: string;
  chunk_size: number;
  chunk_overlap: number;
  env_key_set?: boolean;
};

export type Meta = {
  embedding_models: { name: string; dim: number }[];
  chunk_strategies: { name: string; description: string }[];
  extensions: string[];
  default_system_prompt: string;
};

export type ChunkPreview = {
  count: number;
  avg: number;
  min: number;
  max: number;
  samples: { text: string; page: number }[];
};

export type StreamEvent =
  | { type: "status"; label: string }
  | { type: "sources"; label: string; sources: Source[] }
  | { type: "token"; text: string }
  | { type: "error"; error: string }
  | { type: "done"; message: Message; title: string };
