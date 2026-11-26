"use client";

import { ChevronDown, Eye, UploadCloud, X } from "lucide-react";
import { useRef, useState } from "react";
import { api, type ChunkOpts } from "@/lib/api";
import type { ChunkPreview, Meta, Settings } from "@/lib/types";
import { bytes, cn } from "@/lib/utils";
import FileIcon from "./FileIcon";
import { Button, Field, inputCls, Modal, StatusBadge, type Status } from "./ui";

type Item = { file: File; status: Status; progress: number; detail?: string };

export default function UploadModal({
  open,
  onClose,
  kb,
  meta,
  settings,
  onIndexed,
}: {
  open: boolean;
  onClose: () => void;
  kb: string;
  meta: Meta;
  settings: Settings;
  onIndexed: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState<ChunkOpts>({
    strategy: settings.chunk_strategy,
    chunk_size: settings.chunk_size,
    chunk_overlap: settings.chunk_overlap,
  });
  const [showChunking, setShowChunking] = useState(false);
  const [preview, setPreview] = useState<(ChunkPreview & { name: string }) | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const accept = meta.extensions.map((e) => "." + e).join(",");
  const invalid = opts.chunk_overlap >= opts.chunk_size || opts.chunk_size < 100;

  const add = (files: FileList | null) => {
    if (!files) return;
    const ok = Array.from(files).filter((f) => meta.extensions.includes(f.name.split(".").pop()?.toLowerCase() ?? ""));
    setItems((prev) => [
      ...prev,
      ...ok
        .filter((f) => !prev.some((p) => p.file.name === f.name && p.file.size === f.size))
        .map((file) => ({ file, status: "queued" as Status, progress: 0 })),
    ]);
    setPreview(null);
  };

  const update = (i: number, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const run = async () => {
    setBusy(true);
    api.saveSettings({ chunk_strategy: opts.strategy, chunk_size: opts.chunk_size, chunk_overlap: opts.chunk_overlap }).catch(() => {});
    for (let i = 0; i < items.length; i++) {
      if (items[i].status === "ready") continue;
      update(i, { status: "uploading", progress: 0, detail: undefined });
      try {
        const { chunks } = await api.upload(kb, items[i].file, opts, (pct) =>
          update(i, pct >= 100 ? { status: "indexing", progress: 100 } : { progress: pct }),
        );
        update(i, { status: "ready", detail: `${chunks} chunks` });
      } catch (e) {
        update(i, { status: "error", detail: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
    onIndexed();
  };

  const doPreview = async () => {
    const f = items.find((i) => i.status !== "ready")?.file ?? items[0]?.file;
    if (!f) return;
    setPreviewing(true);
    setPreviewError(null);
    try {
      setPreview({ ...(await api.preview(f, opts)), name: f.name });
    } catch (e) {
      setPreviewError(e instanceof Error ? e.message : String(e));
    } finally {
      setPreviewing(false);
    }
  };

  const close = () => {
    if (busy) return;
    if (items.every((i) => i.status === "ready" || i.status === "error")) setItems([]);
    setPreview(null);
    onClose();
  };

  const pending = items.filter((i) => i.status === "queued" || i.status === "error").length;
  const strategy = meta.chunk_strategies.find((s) => s.name === opts.strategy);

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      title="Upload documents"
      description={`Files are parsed, chunked and embedded on CPU into “${kb}”.`}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            {items.length && !pending ? "Done" : "Cancel"}
          </Button>
          <Button variant="primary" onClick={run} loading={busy} disabled={!pending || invalid}>
            {busy ? "Indexing…" : `Upload & index${pending ? ` ${pending}` : ""}`}
          </Button>
        </>
      }
    >
      <div
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          add(e.dataTransfer.files);
        }}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
          drag
            ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30"
            : "border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-900",
        )}
      >
        <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
          <UploadCloud className="size-5" />
        </div>
        <div className="text-sm font-medium">Drop files here or click to browse</div>
        <div className="mt-1 text-xs text-zinc-500">{meta.extensions.map((e) => e.toUpperCase()).join(" · ")}</div>
        <input
          ref={input}
          type="file"
          multiple
          accept={accept}
          className="hidden"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 && (
        <ul className="mt-4 divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {items.map((it, i) => (
            <li key={it.file.name + it.file.size} className="flex items-center gap-3 px-3 py-2.5">
              <FileIcon type={it.file.name.split(".").pop()?.toLowerCase() ?? ""} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{it.file.name}</div>
                <div className="truncate text-[11px] text-zinc-500" title={it.detail}>
                  {bytes(it.file.size)}
                  {it.detail && ` · ${it.detail}`}
                </div>
                {it.status === "uploading" && (
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-full bg-sky-500 transition-all" style={{ width: `${it.progress}%` }} />
                  </div>
                )}
              </div>
              <StatusBadge status={it.status}>
                {it.status === "uploading" ? `Uploading ${it.progress}%` : undefined}
              </StatusBadge>
              {!busy && it.status !== "ready" && (
                <button
                  aria-label={`Remove ${it.file.name}`}
                  onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
                  className="rounded p-1 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Chunking */}
      <div className="mt-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
        <button
          onClick={() => setShowChunking((s) => !s)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
          aria-expanded={showChunking}
        >
          <div>
            <div className="text-[13px] font-medium">Chunking</div>
            <div className="text-xs text-zinc-500">
              {opts.strategy} · {opts.chunk_size} chars · {opts.chunk_overlap} overlap
            </div>
          </div>
          <ChevronDown className={cn("size-4 text-zinc-400 transition-transform", showChunking && "rotate-180")} />
        </button>
        {showChunking && (
          <div className="space-y-4 border-t border-zinc-100 px-4 py-4 dark:border-zinc-800">
            <div className="grid grid-cols-2 gap-2">
              {meta.chunk_strategies.map((s) => (
                <button
                  key={s.name}
                  onClick={() => setOpts({ ...opts, strategy: s.name })}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition-colors",
                    opts.strategy === s.name
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                      : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-700 dark:hover:border-zinc-600",
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
            {strategy && <p className="text-xs leading-relaxed text-zinc-500">{strategy.description}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Chunk size (characters)" hint={`≈ ${Math.round(opts.chunk_size / 4)} tokens`}>
                <input
                  type="number"
                  min={100}
                  max={8000}
                  step={50}
                  value={opts.chunk_size}
                  onChange={(e) => setOpts({ ...opts, chunk_size: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
              <Field
                label="Overlap (characters)"
                hint={
                  invalid ? (
                    <span className="text-red-600">Must be smaller than the chunk size</span>
                  ) : (
                    `${Math.round((opts.chunk_overlap / Math.max(1, opts.chunk_size)) * 100)}% of chunk`
                  )
                }
              >
                <input
                  type="number"
                  min={0}
                  max={4000}
                  step={25}
                  value={opts.chunk_overlap}
                  onChange={(e) => setOpts({ ...opts, chunk_overlap: Number(e.target.value) })}
                  className={inputCls}
                />
              </Field>
            </div>
            <div>
              <Button size="sm" onClick={doPreview} loading={previewing} disabled={!items.length || invalid}>
                <Eye className="size-3.5" /> Preview chunks
              </Button>
              {previewError && <p className="mt-2 text-xs text-red-600">{previewError}</p>}
              {preview && (
                <div className="mt-3">
                  <div className="text-xs text-zinc-500">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">{preview.name}</span> → {preview.count}{" "}
                    chunks · avg {preview.avg} · min {preview.min} · max {preview.max} chars
                  </div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {preview.samples.map((s, i) => (
                      <div key={i} className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-950">
                        <div className="mb-1 text-[11px] font-medium text-zinc-500">
                          Chunk {i + 1}
                          {s.page ? ` · page ${s.page}` : ""} · {s.text.length} chars
                        </div>
                        <p className="line-clamp-6 text-xs leading-relaxed whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
                          {s.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
