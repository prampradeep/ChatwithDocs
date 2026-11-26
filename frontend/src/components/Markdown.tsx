"use client";

import { memo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import type { Source } from "@/lib/types";

/** Turn [1], [2, 3] citations into #cite-n links (outside code blocks) so we can render badges. */
function linkCitations(md: string) {
  return md
    .split(/(```[\s\S]*?(?:```|$))/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (_, nums: string) =>
            nums
              .split(",")
              .map((n) => `[${n.trim()}](#cite-${n.trim()})`)
              .join(""),
          ),
    )
    .join("");
}

export function CitationBadge({ source, n, onClick }: { source?: Source; n: number; onClick: () => void }) {
  return (
    <span className="group/cite relative inline-block align-baseline">
      <button
        type="button"
        onClick={onClick}
        aria-label={source ? `Source ${n}: ${source.label}` : `Source ${n}`}
        className="cite mx-0.5 inline-flex h-[18px] min-w-[18px] -translate-y-px items-center justify-center rounded-md bg-indigo-50 px-1 font-mono text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 transition-colors hover:bg-indigo-600 hover:text-white hover:ring-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-indigo-800 dark:hover:bg-indigo-500 dark:hover:text-white"
      >
        {n}
      </button>
      {source && (
        <span
          role="tooltip"
          className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-1.5 w-64 -translate-x-1/2 rounded-lg border border-zinc-200 bg-white p-2.5 text-left text-xs leading-snug font-normal text-zinc-600 opacity-0 shadow-lg transition-opacity group-hover/cite:visible group-hover/cite:opacity-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
        >
          <span className="block truncate font-medium text-zinc-900 dark:text-zinc-100">{source.label}</span>
          <span className="mt-1 line-clamp-3 block">{source.text}</span>
        </span>
      )}
    </span>
  );
}

function Markdown({
  content,
  sources,
  onCite,
}: {
  content: string;
  sources: Source[];
  onCite: (n: number) => void;
}) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { ignoreMissing: true }]]}
        components={{
          a({ href, children }: { href?: string; children?: ReactNode }) {
            const m = href?.match(/^#cite-(\d+)$/);
            if (m) {
              const n = Number(m[1]);
              return <CitationBadge n={n} source={sources.find((s) => s.n === n)} onClick={() => onCite(n)} />;
            }
            return (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {linkCitations(content)}
      </ReactMarkdown>
    </div>
  );
}

export default memo(Markdown);
