"use client";

import { motion } from "framer-motion";
import {
  BookOpen,
  Clock,
  Cpu,
  FileText,
  HardDrive,
  Layers,
  RefreshCw,
  Sparkles,
  Type,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { Overview } from "@/lib/types";
import { bytes, cn, compact, timeAgo } from "@/lib/utils";
import FileIcon from "./FileIcon";

function Stat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex size-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0">
        <div className="text-[15px] leading-tight font-semibold tabular-nums">{value}</div>
        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{label}</div>
      </div>
    </div>
  );
}

export default function KbOverview({
  name,
  overview,
  loading,
  onRefresh,
  onUpload,
}: {
  name: string;
  overview: Overview | null;
  loading: boolean;
  onRefresh: () => void;
  onUpload: () => void;
}) {
  const s = overview?.stats;
  const empty = overview && overview.stats.documents === 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="w-full rounded-2xl border border-zinc-200 bg-gradient-to-b from-zinc-50 to-white p-5 dark:border-zinc-800 dark:from-zinc-900 dark:to-zinc-950"
      aria-label={`Overview of ${name}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
            Knowledge base
          </div>
          <h2 className="text-lg font-semibold tracking-tight">{name}</h2>
        </div>
        {s && (
          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
            <Cpu className="size-3" /> {s.embedding_model.split("/").pop()}
          </span>
        )}
      </div>

      {/* Summary */}
      <div className="mt-3 min-h-[3.5rem]">
        {loading && !overview?.summary ? (
          <div className="space-y-2 pt-1" aria-label="Loading summary">
            <div className="h-3 w-11/12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-3 w-9/12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ) : empty ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              This knowledge base is empty. Upload documents to start chatting with them.
            </p>
            <button
              onClick={onUpload}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
            >
              <Upload className="size-4" /> Upload documents
            </button>
          </div>
        ) : (
          overview && (
            <>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">{overview.summary}</p>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span
                  className={cn(
                    "inline-flex items-center gap-1",
                    overview.summary_source === "ai" && "text-indigo-600 dark:text-indigo-400",
                  )}
                  title={overview.summary_error ?? undefined}
                >
                  <Sparkles className="size-3" />
                  {overview.summary_source === "ai" ? "AI summary" : "Keyword summary (configure a model for an AI summary)"}
                </span>
                <button
                  onClick={onRefresh}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded px-1 hover:text-zinc-800 disabled:opacity-50 dark:hover:text-zinc-200"
                  title="Regenerate summary"
                >
                  <RefreshCw className={cn("size-3", loading && "animate-spin")} /> Refresh
                </button>
              </div>
            </>
          )
        )}
      </div>

      {/* Stats */}
      {s && s.documents > 0 && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat icon={FileText} label="Documents" value={String(s.documents)} />
            <Stat icon={BookOpen} label="Pages" value={s.pages ? compact(s.pages) : "—"} />
            <Stat icon={Layers} label="Chunks" value={compact(s.chunks)} />
            <Stat icon={Type} label="Words (approx.)" value={compact(s.words)} />
            <Stat icon={HardDrive} label="Size" value={s.size_bytes ? bytes(s.size_bytes) : "—"} />
            <Stat icon={Clock} label="Last updated" value={timeAgo(s.last_updated)} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {Object.entries(s.file_types).map(([t, n]) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 uppercase dark:bg-zinc-800 dark:text-zinc-300"
              >
                <FileIcon type={t} className="size-3" /> {t} · {n}
              </span>
            ))}
          </div>
        </>
      )}
    </motion.section>
  );
}
