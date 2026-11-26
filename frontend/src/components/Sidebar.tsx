"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronsUpDown,
  Database,
  Library,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChatSummary, Doc, KB, Settings } from "@/lib/types";
import { cn, compact, dateGroup, timeAgo } from "@/lib/utils";
import FileIcon from "./FileIcon";
import { IconButton, StatusBadge, Switch } from "./ui";
import type { SidebarTab } from "./Workspace";

type Props = {
  open: boolean;
  onToggle: () => void;
  tab: SidebarTab;
  onTab: (t: SidebarTab) => void;
  kbs: KB[];
  kb: string;
  onKb: (kb: string) => void;
  onNewKb: () => void;
  chats: ChatSummary[];
  chatId: string | null;
  onOpenChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  docs: Doc[];
  excluded: string[];
  onToggleDoc: (id: string, include: boolean) => void;
  onDeleteDoc: (id: string) => void;
  onUpload: () => void;
  onDeleteKb: () => void;
  settings: Settings | null;
  onSettings: () => void;
  dark: boolean;
  onTheme: () => void;
};

export default function Sidebar(p: Props) {
  if (!p.open) {
    return (
      <aside className="hidden w-14 shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-zinc-50 py-3 md:flex dark:border-zinc-800 dark:bg-zinc-900/60">
        <IconButton label="Expand sidebar" onClick={p.onToggle}>
          <PanelLeftOpen className="size-4" />
        </IconButton>
        <IconButton label="New chat" onClick={p.onNewChat}>
          <Plus className="size-4" />
        </IconButton>
        <IconButton label="Knowledge base" onClick={() => (p.onTab("knowledge"), p.onToggle())}>
          <Library className="size-4" />
        </IconButton>
        <div className="flex-1" />
        <IconButton label="Toggle theme" onClick={p.onTheme}>
          {p.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </IconButton>
        <IconButton label="Settings" onClick={p.onSettings}>
          <SettingsIcon className="size-4" />
        </IconButton>
      </aside>
    );
  }

  return (
    <>
      {/* mobile backdrop */}
      <div className="fixed inset-0 z-30 bg-zinc-950/30 md:hidden" onClick={p.onToggle} />
      <motion.aside
        initial={{ x: -16, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 md:static dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <Sparkles className="size-4" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight">Chat with Docs</span>
          </div>
          <IconButton label="Collapse sidebar" onClick={p.onToggle}>
            <PanelLeftClose className="size-4" />
          </IconButton>
        </div>

        <div className="space-y-2 px-3">
          <KbPicker kbs={p.kbs} kb={p.kb} onKb={p.onKb} onNewKb={p.onNewKb} />
          <button
            onClick={p.onNewChat}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 shadow-sm transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
          >
            <Plus className="size-4" /> New chat
          </button>
        </div>

        <div className="mx-3 mt-4 grid grid-cols-2 gap-1 rounded-lg bg-zinc-200/60 p-0.5 dark:bg-zinc-800">
          {(
            [
              ["chats", "Chats", MessageSquare],
              ["knowledge", "Knowledge", Library],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => p.onTab(id)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[13px] font-medium transition-colors",
                p.tab === id
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200",
              )}
            >
              <Icon className="size-3.5" />
              {label}
              {id === "knowledge" && p.docs.length > 0 && (
                <span className="rounded bg-zinc-200 px-1 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  {p.docs.length}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {p.tab === "chats" ? <ChatList {...p} /> : <KnowledgeList {...p} />}
        </div>

        <div className="flex items-center gap-1 border-t border-zinc-200 p-2 dark:border-zinc-800">
          <button
            onClick={p.onSettings}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
          >
            <SettingsIcon className="size-4 shrink-0 text-zinc-500" />
            <div className="min-w-0">
              <div className="text-[13px] font-medium">Settings</div>
              <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {p.settings?.model ? p.settings.model : "No model configured"}
              </div>
            </div>
          </button>
          <IconButton label="Toggle theme" onClick={p.onTheme}>
            {p.dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </IconButton>
        </div>
      </motion.aside>
    </>
  );
}

function KbPicker({ kbs, kb, onKb, onNewKb }: Pick<Props, "kbs" | "kb" | "onKb" | "onNewKb">) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const current = kbs.find((k) => k.name === kb);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
      >
        <div className="flex size-8 items-center justify-center rounded-md bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
          <Database className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
            Knowledge base
          </div>
          <div className="truncate text-sm font-medium">{kb || "…"}</div>
        </div>
        <span className="text-[11px] text-zinc-500">{current ? `${current.documents} docs` : ""}</span>
        <ChevronsUpDown className="size-4 text-zinc-400" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            role="listbox"
            className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="max-h-64 overflow-y-auto">
              {kbs.map((k) => (
                <button
                  key={k.name}
                  role="option"
                  aria-selected={k.name === kb}
                  onClick={() => (onKb(k.name), setOpen(false))}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <Check className={cn("size-4 text-indigo-600", k.name !== kb && "invisible")} />
                  <span className="min-w-0 flex-1 truncate">{k.name}</span>
                  <span className="text-[11px] text-zinc-500">
                    {k.documents} docs · {compact(k.count)} chunks
                  </span>
                </button>
              ))}
            </div>
            <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
            <button
              onClick={() => (onNewKb(), setOpen(false))}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
            >
              <Plus className="size-4" /> New knowledge base
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ChatList({ chats, chatId, onOpenChat, onDeleteChat, onRenameChat }: Props) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const groups = useMemo(() => {
    const out: [string, ChatSummary[]][] = [];
    for (const c of chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()))) {
      const g = dateGroup(c.updated_at);
      const last = out[out.length - 1];
      if (last && last[0] === g) last[1].push(c);
      else out.push([g, [c]]);
    }
    return out;
  }, [chats, q]);

  if (!chats.length)
    return (
      <div className="px-3 py-10 text-center text-[13px] text-zinc-500 dark:text-zinc-400">
        <MessageSquare className="mx-auto mb-2 size-5 text-zinc-400" />
        No conversations yet.
        <br />
        Ask a question to start one.
      </div>
    );

  return (
    <div>
      <div className="relative mx-1 mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search chats"
          className="h-8 w-full rounded-lg bg-transparent pr-2 pl-8 text-[13px] placeholder:text-zinc-400 hover:bg-zinc-200/50 focus:bg-white focus:ring-1 focus:ring-zinc-300 focus:outline-none dark:hover:bg-zinc-800 dark:focus:bg-zinc-950 dark:focus:ring-zinc-700"
        />
      </div>
      {groups.map(([group, items]) => (
        <div key={group} className="mb-3">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">{group}</div>
          {items.map((c) =>
            editing === c.id ? (
              <input
                key={c.id}
                autoFocus
                defaultValue={c.title}
                onBlur={(e) => (onRenameChat(c.id, e.target.value), setEditing(null))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setEditing(null);
                }}
                className="h-8 w-full rounded-lg border border-indigo-400 bg-white px-2.5 text-[13px] outline-none dark:bg-zinc-950"
              />
            ) : (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenChat(c.id)}
                onKeyDown={(e) => e.key === "Enter" && onOpenChat(c.id)}
                className={cn(
                  "group flex h-8 cursor-pointer items-center gap-1 rounded-lg pr-1 pl-2.5 text-[13px] transition-colors",
                  c.id === chatId
                    ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-50 dark:ring-zinc-700"
                    : "text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:bg-zinc-800/70",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <span className="hidden items-center group-hover:flex group-focus-within:flex">
                  <button
                    aria-label="Rename chat"
                    title="Rename"
                    onClick={(e) => (e.stopPropagation(), setEditing(c.id))}
                    className="rounded p-1 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    aria-label="Delete chat"
                    title="Delete"
                    onClick={(e) => (e.stopPropagation(), onDeleteChat(c.id))}
                    className="rounded p-1 text-zinc-400 hover:text-red-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </div>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

function KnowledgeList({ docs, excluded, onToggleDoc, onDeleteDoc, onUpload, onDeleteKb, kb }: Props) {
  const included = docs.length - docs.filter((d) => excluded.includes(d.doc_id)).length;
  return (
    <div className="px-1">
      <button
        onClick={onUpload}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 py-3 text-[13px] font-medium text-zinc-600 transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30 dark:hover:text-indigo-300"
      >
        <Upload className="size-4" /> Upload documents
      </button>
      {docs.length > 0 && (
        <div className="flex items-center justify-between px-1.5 pb-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>
            Searching {included} of {docs.length}
          </span>
          <span>Include</span>
        </div>
      )}
      {docs.map((d) => {
        const on = !excluded.includes(d.doc_id);
        return (
          <div
            key={d.doc_id}
            className={cn(
              "group flex items-center gap-2 rounded-lg px-1.5 py-2 transition-colors hover:bg-zinc-200/50 dark:hover:bg-zinc-800/60",
              !on && "opacity-55",
            )}
          >
            <FileIcon type={d.type} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium" title={d.source}>
                {d.source}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <StatusBadge status="ready" />
                <span>
                  {d.chunks} chunks{d.pages ? ` · ${d.pages} pp` : ""} · {timeAgo(d.added)}
                </span>
              </div>
            </div>
            <button
              aria-label={`Delete ${d.source}`}
              title="Delete document"
              onClick={() => confirm(`Delete "${d.source}" from ${kb}?`) && onDeleteDoc(d.doc_id)}
              className="hidden rounded p-1 text-zinc-400 group-hover:block hover:text-red-600"
            >
              <Trash2 className="size-3.5" />
            </button>
            <Switch checked={on} onChange={(v) => onToggleDoc(d.doc_id, v)} label={`Search ${d.source}`} />
          </div>
        );
      })}
      {!docs.length && (
        <p className="px-2 py-6 text-center text-[13px] text-zinc-500 dark:text-zinc-400">No documents yet.</p>
      )}
      <button
        onClick={onDeleteKb}
        className="mt-6 w-full rounded-lg px-2 py-1.5 text-left text-[12px] text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
      >
        Delete this knowledge base…
      </button>
    </div>
  );
}
