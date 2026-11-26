"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Hash, X } from "lucide-react";
import { useEffect } from "react";
import type { Source } from "@/lib/types";
import { cn } from "@/lib/utils";
import FileIcon from "./FileIcon";
import { IconButton } from "./ui";

export default function SourceDrawer({
  state,
  onSelect,
  onClose,
}: {
  state: { sources: Source[]; n: number } | null;
  onSelect: (n: number) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, onClose]);

  const src = state?.sources.find((s) => s.n === state.n);
  const type = src?.source.split(".").pop()?.toLowerCase() ?? "";
  const pct = Math.max(0, Math.min(100, Math.round((src?.score ?? 0) * 100)));

  return (
    <AnimatePresence>
      {state && src && (
        <motion.aside
          key="drawer"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: "min(420px, 100vw)", opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="fixed inset-y-0 right-0 z-40 shrink-0 overflow-hidden border-l border-zinc-200 bg-white shadow-2xl lg:static lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950"
          aria-label="Source inspector"
        >
          <div className="flex h-full w-[min(420px,100vw)] flex-col">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-100 px-4 dark:border-zinc-900">
              <div className="text-sm font-semibold">Source inspector</div>
              <IconButton label="Close (Esc)" onClick={onClose}>
                <X className="size-4" />
              </IconButton>
            </div>

            {state.sources.length > 1 && (
              <div className="flex gap-1 overflow-x-auto border-b border-zinc-100 px-4 py-2 dark:border-zinc-900">
                {state.sources.map((s) => (
                  <button
                    key={s.n}
                    onClick={() => onSelect(s.n)}
                    className={cn(
                      "h-7 min-w-7 rounded-md px-2 font-mono text-[12px] font-semibold transition-colors",
                      s.n === state.n
                        ? "bg-indigo-600 text-white"
                        : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700",
                    )}
                    aria-label={`Source ${s.n}`}
                  >
                    {s.n}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5">
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                  <FileIcon type={type} className="size-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                    SOURCE [{src.n}]
                  </div>
                  <div className="text-[15px] font-semibold break-words">{src.source}</div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
                <div className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                  <BookOpen className="size-3.5 text-zinc-400" />
                  <span className="text-zinc-500">Page</span>
                  <span className="ml-auto font-medium">{src.page || "—"}</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                  <Hash className="size-3.5 text-zinc-400" />
                  <span className="text-zinc-500">Chunk</span>
                  <span className="ml-auto font-medium">{src.chunk_index + 1}</span>
                </div>
              </div>

              <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2.5 dark:bg-zinc-900">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-zinc-500">Relevance score</span>
                  <span className="font-mono font-medium">{src.score.toFixed(3)}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <motion.div
                    key={src.n}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    className={cn("h-full rounded-full", pct >= 70 ? "bg-emerald-500" : pct >= 45 ? "bg-indigo-500" : "bg-amber-500")}
                  />
                </div>
              </div>

              <div className="mt-5 mb-2 text-[11px] font-medium tracking-wide text-zinc-500 uppercase">Retrieved excerpt</div>
              <blockquote className="rounded-xl border border-zinc-200 bg-white p-4 text-[14px] leading-[1.7] whitespace-pre-wrap text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                {src.text}
              </blockquote>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
