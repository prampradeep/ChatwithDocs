"use client";

import { CheckCircle2, Eye, EyeOff, XCircle } from "lucide-react";
import { useState } from "react";
import { api, getApiKey, setApiKey } from "@/lib/api";
import type { Meta, Settings } from "@/lib/types";
import { Button, Field, inputCls, Modal, Switch } from "./ui";

export default function SettingsModal({
  open,
  onClose,
  meta,
  settings,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  meta: Meta;
  settings: Settings;
  onSaved: (s: Settings) => void;
}) {
  // Mounted fresh each time the modal opens (see `key` in Workspace), so state starts from props.
  const [s, setS] = useState(settings);
  const [key, setKey] = useState(getApiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((prev) => ({ ...prev, [k]: v }));

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const r = await api.testSettings(s, key);
      setResult(r.ok ? { ok: true, text: `Connected · model replied “${r.reply}”` } : { ok: false, text: r.error ?? "Failed" });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      setApiKey(key.trim());
      const saved = await api.saveSettings(s);
      onSaved(saved);
      onClose();
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Settings"
      description="Connect a chat model and tune retrieval."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={test} loading={testing} disabled={!s.model}>
            Test connection
          </Button>
          <Button variant="primary" onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <section className="space-y-4">
        <h3 className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Chat model</h3>
        <Field
          label="Base URL"
          hint="The endpoint's OpenAI-compatible /v1 URL: Cloudera AI Inference, vLLM, Ollama (http://localhost:11434/v1)…"
        >
          <input
            className={inputCls}
            value={s.base_url}
            onChange={(e) => set("base_url", e.target.value)}
            placeholder="https://…/v1"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Model">
            <input
              className={inputCls}
              value={s.model}
              onChange={(e) => set("model", e.target.value)}
              placeholder="e.g. meta/llama-3.1-8b-instruct"
            />
          </Field>
          <Field
            label="API key / token"
            hint={s.env_key_set && !key ? "Using the key from the server environment." : "Stored only in this browser."}
          >
            <div className="relative">
              <input
                className={inputCls + " pr-9"}
                type={showKey ? "text" : "password"}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={s.env_key_set ? "•••••• (from environment)" : "optional for local models"}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Hide key" : "Show key"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
              >
                {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Max output tokens">
            <input
              type="number"
              min={64}
              max={128000}
              step={256}
              className={inputCls}
              value={s.max_tokens}
              onChange={(e) => set("max_tokens", Number(e.target.value))}
            />
          </Field>
          <Field label={`Temperature · ${s.temperature.toFixed(2)}`}>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={s.temperature}
              onChange={(e) => set("temperature", Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </Field>
        </div>
        <div className="flex items-center justify-between gap-4 rounded-lg bg-zinc-50 px-3 py-2.5 dark:bg-zinc-950">
          <div>
            <div className="text-[13px] font-medium">Show only the final answer</div>
            <div className="text-xs text-zinc-500">
              Hides the step-by-step reasoning that models like Nemotron, DeepSeek-R1 or Qwen3 write before answering.
            </div>
          </div>
          <Switch checked={s.hide_reasoning} onChange={(v) => set("hide_reasoning", v)} label="Show only the final answer" />
        </div>
        {result && (
          <div
            className={
              "flex items-start gap-2 rounded-lg px-3 py-2 text-[13px] " +
              (result.ok
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300")
            }
          >
            {result.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
            <span className="break-words">{result.text}</span>
          </div>
        )}
      </section>

      <section className="mt-7 space-y-4">
        <h3 className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">Retrieval</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Passages (top-k) · ${s.top_k}`}>
            <input type="range" min={1} max={20} value={s.top_k} onChange={(e) => set("top_k", Number(e.target.value))} className="w-full accent-indigo-600" />
          </Field>
          <Field label={`Min. similarity · ${s.min_score.toFixed(2)}`}>
            <input type="range" min={0} max={1} step={0.05} value={s.min_score} onChange={(e) => set("min_score", Number(e.target.value))} className="w-full accent-indigo-600" />
          </Field>
          <Field label={`History turns · ${s.history_turns}`}>
            <input type="range" min={0} max={10} value={s.history_turns} onChange={(e) => set("history_turns", Number(e.target.value))} className="w-full accent-indigo-600" />
          </Field>
        </div>
        <Field
          label="System prompt"
          hint={
            <button type="button" className="text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => set("system_prompt", meta.default_system_prompt)}>
              Reset to default
            </button>
          }
        >
          <textarea rows={6} className={inputCls + " resize-y leading-relaxed"} value={s.system_prompt} onChange={(e) => set("system_prompt", e.target.value)} />
        </Field>
      </section>
    </Modal>
  );
}
