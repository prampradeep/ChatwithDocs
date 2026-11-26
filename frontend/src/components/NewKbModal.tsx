"use client";

import { useState } from "react";
import type { Meta } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, Field, inputCls, Modal } from "./ui";

export default function NewKbModal({
  open,
  onClose,
  meta,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  meta: Meta;
  onCreate: (name: string, model: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [model, setModel] = useState(meta.embedding_models[0]?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(name.trim(), model);
      setName("");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New knowledge base"
      description="A separate collection of documents with its own chats."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={create} loading={busy} disabled={!name.trim()}>
            Create
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name">
          <input
            autoFocus
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
            placeholder="e.g. HR policies"
          />
        </Field>
        <Field label="Embedding model" hint="Runs on CPU. Downloaded once on first use. Can't be changed later.">
          <div className="space-y-1.5">
            {meta.embedding_models.map((m) => (
              <button
                key={m.name}
                type="button"
                onClick={() => setModel(m.name)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-[13px] transition-colors",
                  model === m.name
                    ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                    : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-700",
                )}
              >
                <span className="font-medium">{m.name}</span>
                <span className="text-[11px] text-zinc-500">{m.dim}-dim</span>
              </button>
            ))}
          </div>
        </Field>
        {error && <p className="text-[13px] text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
