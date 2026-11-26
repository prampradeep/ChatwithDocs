"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ChatSummary, Doc, KB, Message, Meta, Overview, Settings, Source } from "@/lib/types";
import { local } from "@/lib/utils";
import ChatPanel from "./ChatPanel";
import NewKbModal from "./NewKbModal";
import SettingsModal from "./SettingsModal";
import Sidebar from "./Sidebar";
import SourceDrawer from "./SourceDrawer";
import UploadModal from "./UploadModal";

export type SidebarTab = "chats" | "knowledge";
type ModalName = null | "upload" | "settings" | "newkb";

export default function Workspace() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [kbs, setKbs] = useState<KB[]>([]);
  const [kb, setKb] = useState("");
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [excluded, setExcluded] = useState<Record<string, string[]>>({});
  const [streaming, setStreaming] = useState(false);
  const [drawer, setDrawer] = useState<{ sources: Source[]; n: number } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tab, setTab] = useState<SidebarTab>("chats");
  const [modal, setModal] = useState<ModalName>(null);
  const [dark, setDark] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const linkedChat = useRef<string | null>(null); // from ?chat= on first load

  const notify = useCallback((e: unknown) => setToast(e instanceof Error ? e.message : String(e)), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  // ------------------------------------------------------------ loading
  const loadKbs = useCallback(async () => {
    const list = await api.kbs();
    setKbs(list);
    return list;
  }, []);

  const loadOverview = useCallback(
    async (name: string, refresh = false) => {
      setOverviewLoading(true);
      try {
        setOverview(await api.overview(name, refresh));
      } catch (e) {
        notify(e);
      } finally {
        setOverviewLoading(false);
      }
    },
    [notify],
  );

  const loadChats = useCallback(async (name: string) => setChats(await api.chats(name)), []);
  const loadDocs = useCallback(async (name: string) => setDocs(await api.docs(name)), []);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    setExcluded(local.get("chatdocs.excluded", {}));
    if (window.innerWidth < 768) setSidebarOpen(false);
    (async () => {
      try {
        const [m, s, list] = await Promise.all([api.meta(), api.settings(), loadKbs()]);
        setMeta(m);
        setSettings(s);
        const params = new URLSearchParams(window.location.search);
        const wanted = params.get("kb") ?? local.get<string>("chatdocs.kb", "");
        linkedChat.current = params.get("chat");
        setKb(list.some((k) => k.name === wanted) ? wanted : (list[0]?.name ?? ""));
        if (!s.model) setModal("settings");
      } catch (e) {
        notify(e);
      }
    })();
  }, [loadKbs, notify]);

  useEffect(() => {
    if (!kb) return;
    local.set("chatdocs.kb", kb);
    setChatId(null);
    setMessages([]);
    setOverview(null);
    loadChats(kb).catch(notify);
    loadDocs(kb).catch(notify);
    loadOverview(kb);
    const linked = linkedChat.current;
    if (linked) {
      linkedChat.current = null;
      api
        .chat(linked)
        .then((c) => {
          if (c.kb !== kb) return;
          setChatId(c.id);
          setMessages(c.messages);
        })
        .catch(() => {});
    }
  }, [kb, loadChats, loadDocs, loadOverview, notify]);

  // Keep the URL shareable/reload-safe: ?kb=<name>&chat=<id>
  useEffect(() => {
    if (!kb) return;
    const q = new URLSearchParams({ kb });
    if (chatId) q.set("chat", chatId);
    window.history.replaceState(null, "", "?" + q.toString());
  }, [kb, chatId]);

  const refreshKnowledge = useCallback(async () => {
    await Promise.all([loadDocs(kb), loadKbs()]);
    await loadOverview(kb);
  }, [kb, loadDocs, loadKbs, loadOverview]);

  // ------------------------------------------------------------- chats
  const stopStreaming = () => abortRef.current?.abort();

  const openChat = async (id: string) => {
    stopStreaming();
    setDrawer(null);
    setChatId(id);
    if (window.innerWidth < 768) setSidebarOpen(false);
    try {
      setMessages((await api.chat(id)).messages);
    } catch (e) {
      notify(e);
    }
  };

  const newChat = () => {
    stopStreaming();
    setDrawer(null);
    setChatId(null);
    setMessages([]);
    setTab("chats");
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const deleteChat = async (id: string) => {
    await api.deleteChat(id).catch(notify);
    if (id === chatId) newChat();
    loadChats(kb);
  };

  const renameChat = async (id: string, title: string) => {
    await api.renameChat(id, title).catch(notify);
    loadChats(kb);
  };

  const excludedHere = excluded[kb] ?? [];
  const activeDocs = docs.filter((d) => !excludedHere.includes(d.doc_id));

  const toggleDoc = (docId: string, include: boolean) => {
    const next = { ...excluded, [kb]: include ? excludedHere.filter((x) => x !== docId) : [...excludedHere, docId] };
    setExcluded(next);
    local.set("chatdocs.excluded", next);
  };

  const send = async (text: string, regenerate = false) => {
    if (streaming || !kb) return;
    if (docs.length && !activeDocs.length) {
      notify("All documents are excluded from search. Turn at least one on in the Knowledge tab.");
      return;
    }
    let id = chatId;
    try {
      if (!id) {
        id = (await api.createChat(kb)).id;
        setChatId(id);
      }
    } catch (e) {
      return notify(e);
    }

    const pending: Message = { id: "pending", role: "assistant", content: "", pending: true, liveSteps: [], sources: [] };
    setMessages((prev) => {
      const base = regenerate ? dropTrailingAssistant(prev) : prev;
      const user: Message[] = regenerate ? [] : [{ id: "local-" + Date.now(), role: "user", content: text }];
      return [...base, ...user, pending];
    });
    const patch = (fn: (m: Message) => Message) =>
      setMessages((prev) => prev.map((m) => (m.id === "pending" ? fn(m) : m)));

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStreaming(true);
    try {
      await api.stream(
        id,
        { content: text, regenerate, doc_ids: excludedHere.length ? activeDocs.map((d) => d.doc_id) : null },
        (ev) => {
          if (ev.type === "status")
            patch((m) => ({
              ...m,
              liveSteps: [...(m.liveSteps ?? []).map((x) => ({ ...x, done: true })), { label: ev.label, done: false }],
            }));
          else if (ev.type === "sources")
            patch((m) => ({
              ...m,
              sources: ev.sources,
              liveSteps: [...(m.liveSteps ?? []).map((s) => ({ ...s, done: true })), { label: ev.label, done: true }],
            }));
          else if (ev.type === "token")
            patch((m) => ({
              ...m,
              content: m.content + ev.text,
              liveSteps: (m.liveSteps ?? []).map((x) => ({ ...x, done: true })),
            }));
          else if (ev.type === "error") patch((m) => ({ ...m, error: ev.error }));
          else if (ev.type === "done") patch(() => ev.message);
        },
        ctrl.signal,
      );
    } catch (e) {
      if (ctrl.signal.aborted) {
        patch((m) => ({ ...m, pending: false, stopped: true }));
        // The server saves the partial answer when the stream is cut; reload to get its real id.
        setTimeout(() => {
          if (id) api.chat(id).then((c) => setMessages(c.messages)).catch(() => {});
        }, 400);
      } else {
        patch((m) => ({ ...m, pending: false, error: e instanceof Error ? e.message : String(e) }));
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setStreaming(false);
      loadChats(kb).catch(() => {});
    }
  };

  const feedback = (messageId: string, value: "up" | "down" | null) => {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, feedback: value } : m)));
    if (chatId) api.feedback(chatId, messageId, value).catch(notify);
  };

  // ------------------------------------------------------- knowledge bases
  const createKb = async (name: string, model: string) => {
    const { name: slug } = await api.createKb(name, model);
    await loadKbs();
    setKb(slug);
    setTab("knowledge");
  };

  const deleteKb = async () => {
    if (!confirm(`Delete knowledge base "${kb}", its documents and its chats? This cannot be undone.`)) return;
    try {
      await api.deleteKb(kb);
      const list = await loadKbs();
      setKb(list[0]?.name ?? "");
    } catch (e) {
      notify(e);
    }
  };

  const deleteDoc = async (docId: string) => {
    await api.deleteDoc(kb, docId).catch(notify);
    refreshKnowledge();
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    local.set("chatdocs.theme", next ? "dark" : "light");
  };

  const chatTitle = chats.find((c) => c.id === chatId)?.title;

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <Sidebar
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((o) => !o)}
        tab={tab}
        onTab={setTab}
        kbs={kbs}
        kb={kb}
        onKb={setKb}
        onNewKb={() => setModal("newkb")}
        chats={chats}
        chatId={chatId}
        onOpenChat={openChat}
        onNewChat={newChat}
        onDeleteChat={deleteChat}
        onRenameChat={renameChat}
        docs={docs}
        excluded={excludedHere}
        onToggleDoc={toggleDoc}
        onDeleteDoc={deleteDoc}
        onUpload={() => setModal("upload")}
        onDeleteKb={deleteKb}
        settings={settings}
        onSettings={() => setModal("settings")}
        dark={dark}
        onTheme={toggleTheme}
      />

      <ChatPanel
        key={kb}
        kb={kbs.find((k) => k.name === kb)}
        chatTitle={chatTitle}
        overview={overview}
        overviewLoading={overviewLoading}
        onRefreshOverview={() => loadOverview(kb, true)}
        messages={messages}
        streaming={streaming}
        onSend={(t) => send(t)}
        onStop={stopStreaming}
        onRegenerate={() => send("", true)}
        onFeedback={feedback}
        onCite={(sources, n) => setDrawer({ sources, n })}
        settings={settings}
        onSettings={() => setModal("settings")}
        sidebarOpen={sidebarOpen}
        onOpenSidebar={() => setSidebarOpen(true)}
        searchCount={{ active: activeDocs.length, total: docs.length }}
        onOpenKnowledge={() => {
          setTab("knowledge");
          setSidebarOpen(true);
        }}
        onUpload={() => setModal("upload")}
      />

      <SourceDrawer state={drawer} onSelect={(n) => drawer && setDrawer({ ...drawer, n })} onClose={() => setDrawer(null)} />

      {meta && settings && (
        <>
          <UploadModal
            open={modal === "upload"}
            onClose={() => setModal(null)}
            kb={kb}
            meta={meta}
            settings={settings}
            onIndexed={refreshKnowledge}
          />
          <SettingsModal
            key={modal === "settings" ? "settings-open" : "settings-closed"}
            open={modal === "settings"}
            onClose={() => setModal(null)}
            meta={meta}
            settings={settings}
            onSaved={(s) => {
              setSettings(s);
              if (overview?.summary_source !== "ai") loadOverview(kb, true);
            }}
          />
          <NewKbModal open={modal === "newkb"} onClose={() => setModal(null)} meta={meta} onCreate={createKb} />
        </>
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-6 left-1/2 z-[60] flex max-w-md -translate-x-1/2 items-start gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm shadow-lg dark:border-red-900 dark:bg-zinc-900"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-500" />
            <span className="text-zinc-700 dark:text-zinc-200">{toast}</span>
            <button onClick={() => setToast(null)} aria-label="Dismiss" className="text-zinc-400 hover:text-zinc-700">
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function dropTrailingAssistant(msgs: Message[]) {
  const out = [...msgs];
  while (out.length && out[out.length - 1].role === "assistant") out.pop();
  return out;
}
