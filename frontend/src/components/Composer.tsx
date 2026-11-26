"use client";

import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export default function Composer({
  onSend,
  onStop,
  streaming,
  disabled,
  placeholder,
  footer,
}: {
  onSend: (text: string) => void;
  onStop: () => void;
  streaming: boolean;
  disabled?: boolean;
  placeholder: string;
  footer?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [text]);

  useEffect(() => {
    if (!streaming) ref.current?.focus();
  }, [streaming]);

  const submit = () => {
    const t = text.trim();
    if (!t || streaming || disabled) return;
    onSend(t);
    setText("");
  };

  return (
    <div className="pointer-events-none sticky bottom-0 bg-gradient-to-t from-white via-white/95 to-transparent px-4 pt-6 pb-4 dark:from-zinc-950 dark:via-zinc-950/95">
      <div className="pointer-events-auto mx-auto max-w-3xl">
        <div
          className={cn(
            "flex items-end gap-2 rounded-2xl border border-zinc-200 bg-white p-2 pl-4 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.12)] transition-colors focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10 dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-indigo-600",
          )}
        >
          <textarea
            ref={ref}
            value={text}
            rows={1}
            disabled={disabled}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            aria-label="Message"
            className="max-h-[220px] min-h-[24px] flex-1 resize-none bg-transparent py-1.5 text-[15px] leading-relaxed placeholder:text-zinc-400 focus:outline-none disabled:cursor-not-allowed"
          />
          {streaming ? (
            <button
              onClick={onStop}
              aria-label="Stop generating"
              title="Stop generating"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              onClick={submit}
              disabled={!text.trim() || disabled}
              aria-label="Send message"
              title="Send (Enter)"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
        {footer && <div className="mt-2 text-center text-[11px] text-zinc-400 dark:text-zinc-500">{footer}</div>}
      </div>
    </div>
  );
}
