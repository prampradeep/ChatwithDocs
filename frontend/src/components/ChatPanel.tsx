"use client";

import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Filter, Info, PanelLeftOpen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KB, Message, Overview, Settings, Source } from "@/lib/types";
import { cn } from "@/lib/utils";
import Composer from "./Composer";
import KbOverview from "./KbOverview";
import MessageItem from "./MessageItem";
import { IconButton } from "./ui";

type Props = {
  kb?: KB;
  chatTitle?: string;
  overview: Overview | null;
  overviewLoading: boolean;
  onRefreshOverview: () => void;
  messages: Message[];
  streaming: boolean;
  onSend: (t: string) => void;
  onStop: () => void;
  onRegenerate: () => void;
  onFeedback: (id: string, v: "up" | "down" | null) => void;
  onCite: (sources: Source[], n: number) => void;
  settings: Settings | null;
  onSettings: () => void;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  searchCount: { active: number; total: number };
  onOpenKnowledge: () => void;
  onUpload: () => void;
};

export default function ChatPanel(p: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [showInfo, setShowInfo] = useState(false);
  const empty = p.messages.length === 0;
  const name = p.kb?.name ?? "";

  // Auto-scroll while streaming, unless the user scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [p.messages]);

  const noModel = p.settings && !p.settings.model;
  const filtered = p.searchCount.active < p.searchCount.total;

  return (
    <main className="relative flex min-w-0 flex-1 flex-col bg-white dark:bg-zinc-950">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-100 px-3 dark:border-zinc-900">
        {!p.sidebarOpen && (
          <IconButton label="Open sidebar" onClick={p.onOpenSidebar} className="md:hidden">
            <PanelLeftOpen className="size-4" />
          </IconButton>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            onClick={() => setShowInfo((s) => !s)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
            aria-expanded={showInfo}
            title="Knowledge base overview"
          >
            {name}
            <span className="rounded bg-zinc-100 px-1.5 text-[11px] font-normal text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
              {p.kb?.documents ?? 0} docs
            </span>
            <Info className="size-3.5 text-zinc-400" />
          </button>
          {p.chatTitle && !empty && (
            <>
              <span className="text-zinc-300 dark:text-zinc-700">/</span>
              <span className="truncate text-[13px] text-zinc-500 dark:text-zinc-400">{p.chatTitle}</span>
            </>
          )}
        </div>
        {noModel && (
          <button
            onClick={p.onSettings}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-700 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300"
          >
            <AlertCircle className="size-3.5" /> Configure a model
          </button>
        )}
      </header>

      {showInfo && !empty && (
        <div className="absolute inset-x-0 top-14 z-20 flex justify-center px-4 pt-2">
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-3xl shadow-xl">
            <KbOverview
              name={name}
              overview={p.overview}
              loading={p.overviewLoading}
              onRefresh={p.onRefreshOverview}
              onUpload={p.onUpload}
            />
          </motion.div>
        </div>
      )}

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {empty ? (
          <EmptyState {...p} name={name} />
        ) : (
          <div className="mx-auto max-w-3xl space-y-7 px-4 pt-8 pb-6">
            {p.messages.map((m, i) => (
              <MessageItem
                key={m.id}
                message={m}
                isLast={i === p.messages.length - 1}
                streaming={p.streaming}
                onRegenerate={p.onRegenerate}
                onFeedback={p.onFeedback}
                onCite={p.onCite}
              />
            ))}
          </div>
        )}
      </div>

      <Composer
        onSend={(t) => {
          stick.current = true;
          setShowInfo(false);
          p.onSend(t);
        }}
        onStop={p.onStop}
        streaming={p.streaming}
        placeholder={`Ask anything about ${name || "your documents"}…`}
        footer={
          <span className="inline-flex items-center gap-1">
            {filtered && (
              <button
                onClick={p.onOpenKnowledge}
                className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <Filter className="size-3" /> Searching {p.searchCount.active} of {p.searchCount.total} documents ·
              </button>
            )}
            Answers are generated from your documents. Check the cited sources.
          </span>
        }
      />
    </main>
  );
}

function EmptyState(p: Props & { name: string }) {
  const starters = p.overview?.starters ?? [];
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-10">
      <motion.h1
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-6 text-center text-2xl font-semibold tracking-tight text-zinc-900 sm:text-[28px] dark:text-zinc-50"
      >
        What would you like to know?
      </motion.h1>
      <KbOverview
        name={p.name}
        overview={p.overview}
        loading={p.overviewLoading}
        onRefresh={p.onRefreshOverview}
        onUpload={p.onUpload}
      />
      {starters.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {starters.map((s, i) => (
            <motion.button
              key={s}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 * i + 0.1 }}
              onClick={() => p.onSend(s)}
              disabled={p.streaming}
              className={cn(
                "group flex items-center justify-between gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-left text-[14px] text-zinc-700 transition-colors",
                "hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-indigo-800 dark:hover:bg-indigo-950/20",
              )}
            >
              <span>{s}</span>
              <ArrowRight className="size-4 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-500 dark:text-zinc-600" />
            </motion.button>
          ))}
        </div>
      )}
    </div>
  );
}
