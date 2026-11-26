"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Loader2,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useState } from "react";
import type { Message, Source } from "@/lib/types";
import { cn } from "@/lib/utils";
import Markdown from "./Markdown";
import { IconButton } from "./ui";

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? "Copied" : "Copy"}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className="size-7"
    >
      {done ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
    </IconButton>
  );
}

function RetrievalSteps({ message }: { message: Message }) {
  const [open, setOpen] = useState(false);
  const live = message.pending;
  const steps = live ? (message.liveSteps ?? []) : (message.steps ?? []).map((label) => ({ label, done: true }));
  if (!steps.length) return null;
  const current = steps[steps.length - 1];
  const searching = live && !current.done;

  return (
    <div className="mb-2">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md py-0.5 text-[12px] text-zinc-500 transition-colors hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
      >
        {searching ? (
          <Loader2 className="size-3.5 animate-spin text-indigo-500" />
        ) : (
          <CheckCircle2 className="size-3.5 text-emerald-500" />
        )}
        <span className={cn(searching && "animate-pulse")}>{current.label}</span>
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="ml-[7px] overflow-hidden border-l border-zinc-200 pl-4 dark:border-zinc-800"
          >
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-1.5 py-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                {s.done ? <Check className="size-3 text-emerald-500" /> : <Loader2 className="size-3 animate-spin" />}
                {s.label.replace(/…$/, "")}
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}

function SourceChips({ sources, onCite }: { sources: Source[]; onCite: (n: number) => void }) {
  if (!sources.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {sources.map((s) => (
        <button
          key={s.n}
          onClick={() => onCite(s.n)}
          title={`${s.label} · relevance ${(s.score * 100).toFixed(0)}%`}
          className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[12px] text-zinc-600 transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
        >
          <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">{s.n}</span>
          <span className="truncate">{s.label}</span>
        </button>
      ))}
    </div>
  );
}

export default function MessageItem({
  message,
  isLast,
  streaming,
  onRegenerate,
  onFeedback,
  onCite,
}: {
  message: Message;
  isLast: boolean;
  streaming: boolean;
  onRegenerate: () => void;
  onFeedback: (id: string, v: "up" | "down" | null) => void;
  onCite: (sources: Source[], n: number) => void;
}) {
  if (message.role === "user") {
    return (
      <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="group flex flex-col items-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
          {message.content}
        </div>
        <div className="mt-1 opacity-0 transition-opacity group-hover:opacity-100">
          <CopyButton text={message.content} />
        </div>
      </motion.div>
    );
  }

  const sources = message.sources ?? [];
  const cite = (n: number) => onCite(sources, n);
  const waiting = message.pending && !message.content;

  return (
    <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="group flex gap-3">
      <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
        <Sparkles className="size-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <RetrievalSteps message={message} />
        {message.content && (
          <div className={cn(message.pending && "caret")}>
            <Markdown content={message.content} sources={sources} onCite={cite} />
          </div>
        )}
        {waiting && (message.liveSteps?.at(-1)?.done ?? false) && (
          <div className="flex gap-1 py-2" aria-label="Generating">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-1.5 animate-bounce rounded-full bg-zinc-400"
                style={{ animationDelay: `${i * 120}ms` }}
              />
            ))}
          </div>
        )}
        {message.error && (
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="break-words">{message.error}</span>
          </div>
        )}
        {message.stopped && !message.pending && (
          <div className="mt-1 text-[12px] text-zinc-400">Stopped</div>
        )}
        {!message.pending && <SourceChips sources={sources} onCite={cite} />}

        {!message.pending && (
          <div className="mt-1.5 -ml-1.5 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <CopyButton text={message.content} />
            {isLast && (
              <IconButton label="Regenerate" onClick={onRegenerate} disabled={streaming} className="size-7">
                <RotateCcw className="size-3.5" />
              </IconButton>
            )}
            <IconButton
              label="Good response"
              active={message.feedback === "up"}
              onClick={() => onFeedback(message.id, message.feedback === "up" ? null : "up")}
              className="size-7"
            >
              <ThumbsUp className={cn("size-3.5", message.feedback === "up" && "fill-current")} />
            </IconButton>
            <IconButton
              label="Bad response"
              active={message.feedback === "down"}
              onClick={() => onFeedback(message.id, message.feedback === "down" ? null : "down")}
              className="size-7"
            >
              <ThumbsDown className={cn("size-3.5", message.feedback === "down" && "fill-current")} />
            </IconButton>
          </div>
        )}
      </div>
    </motion.div>
  );
}
