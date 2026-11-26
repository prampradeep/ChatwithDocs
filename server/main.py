"""Starlette backend: REST + streaming chat API, and the pre-built UI as static files."""
from __future__ import annotations

import json
from dataclasses import asdict

import anyio
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, StreamingResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from rag import chats, overview, store
from rag.chunking import STRATEGIES, chunk_segments
from rag.config import DEFAULT_EMBEDDING_MODEL, DEFAULT_SYSTEM_PROMPT, PROJECT_DIR, Settings, default_api_key, load_settings, save_settings
from rag.embeddings import available_models
from rag.llm import LLMConfig, final_answer, stream_chat, test_connection
from rag.loaders import SUPPORTED_EXTENSIONS, load_file
from rag.pipeline import build_messages, ingest_file, retrieve, source_label

UI_DIR = PROJECT_DIR / "frontend" / "out"


# ------------------------------------------------------------------ helpers
def llm_cfg(s: Settings, request: Request) -> LLMConfig:
    key = request.headers.get("x-llm-api-key") or default_api_key()
    return LLMConfig(base_url=s.base_url.strip(), api_key=key.strip(), model=s.model.strip(),
                     temperature=s.temperature, max_tokens=int(s.max_tokens), hide_reasoning=bool(s.hide_reasoning))


def kb_param(request: Request) -> str:
    kb = request.path_params["kb"]
    if kb not in {k["name"] for k in store.list_kbs()}:
        raise HTTPException(404, f"Knowledge base '{kb}' not found")
    return kb


def get_chat(chat_id: str) -> dict:
    try:
        chat = chats.get(chat_id)
    except ValueError:
        chat = None
    if not chat:
        raise HTTPException(404, "Chat not found")
    return chat


async def body(request: Request) -> dict:
    try:
        data = await request.json()
    except json.JSONDecodeError:
        raise HTTPException(400, "Invalid JSON body")
    if not isinstance(data, dict):
        raise HTTPException(400, "JSON object expected")
    return data


async def chunk_form(request: Request):
    form = await request.form()
    file = form.get("file")
    if file is None or not hasattr(file, "read"):
        raise HTTPException(400, "Missing file")
    strategy = str(form.get("strategy", "Recursive"))
    if strategy not in STRATEGIES:
        raise HTTPException(400, "Unknown chunking strategy")
    try:
        size, overlap = int(form.get("chunk_size", 1000)), int(form.get("chunk_overlap", 150))
    except ValueError:
        raise HTTPException(400, "chunk_size and chunk_overlap must be integers")
    return file.filename, await file.read(), strategy, size, overlap


def settings_json(s: Settings) -> dict:
    return asdict(s) | {"env_key_set": bool(default_api_key())}


# ------------------------------------------------------------ meta/settings
async def meta(_: Request):
    return JSONResponse({
        "embedding_models": [{"name": n, "dim": c["dim"]} for n, c in available_models().items()],
        "chunk_strategies": [{"name": k, "description": v} for k, v in STRATEGIES.items()],
        "extensions": SUPPORTED_EXTENSIONS,
        "default_system_prompt": DEFAULT_SYSTEM_PROMPT,
    })


async def get_settings(_: Request):
    return JSONResponse(settings_json(load_settings()))


async def put_settings(request: Request):
    s = load_settings()
    for k, v in (await body(request)).items():
        if hasattr(s, k):
            setattr(s, k, v)
    save_settings(s)
    return JSONResponse(settings_json(s))


async def test_settings(request: Request):
    s = load_settings()
    for k, v in (await body(request)).items():
        if hasattr(s, k):
            setattr(s, k, v)
    try:
        reply = await run_in_threadpool(test_connection, llm_cfg(s, request))
        return JSONResponse({"ok": True, "reply": reply[:200]})
    except Exception as e:
        return JSONResponse({"ok": False, "error": f"{type(e).__name__}: {e}"[:500]})


# ---------------------------------------------------------- knowledge bases
async def list_kbs(_: Request):
    if not store.list_kbs():
        store.create_kb("default", DEFAULT_EMBEDDING_MODEL)
    return JSONResponse(store.list_kbs())


async def create_kb(request: Request):
    data = await body(request)
    name, model = str(data.get("name", "")).strip(), data.get("embedding_model", DEFAULT_EMBEDDING_MODEL)
    if not name:
        raise HTTPException(400, "Name is required")
    if model not in available_models():
        raise HTTPException(400, "Unknown embedding model")
    return JSONResponse({"name": store.create_kb(name, model)})


async def delete_kb(request: Request):
    kb = kb_param(request)
    store.delete_kb(kb)
    overview.forget(kb)
    chats.delete_for_kb(kb)
    return JSONResponse({"ok": True})


async def kb_overview(request: Request):
    kb = kb_param(request)
    refresh = request.query_params.get("refresh") == "true"
    data = await run_in_threadpool(overview.overview, kb, llm_cfg(load_settings(), request), refresh)
    return JSONResponse(data)


async def list_documents(request: Request):
    return JSONResponse(store.list_documents(kb_param(request)))


async def upload_document(request: Request):
    kb = kb_param(request)
    name, data, strategy, size, overlap = await chunk_form(request)
    try:
        n = await run_in_threadpool(ingest_file, kb, name, data, strategy, size, overlap)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"{type(e).__name__}: {e}")
    return JSONResponse({"source": name, "chunks": n})


async def delete_document(request: Request):
    store.delete_document(kb_param(request), request.path_params["doc_id"])
    return JSONResponse({"ok": True})


async def chunk_preview(request: Request):
    name, data, strategy, size, overlap = await chunk_form(request)
    try:
        chunks = chunk_segments(load_file(name, data), strategy, size, overlap)
    except Exception as e:
        raise HTTPException(400, str(e))
    lengths = [len(c.text) for c in chunks]
    return JSONResponse({
        "count": len(chunks),
        "avg": sum(lengths) // max(1, len(lengths)),
        "min": min(lengths, default=0),
        "max": max(lengths, default=0),
        "samples": [{"text": c.text, "page": c.meta.get("page", 0)} for c in chunks[:5]],
    })


# -------------------------------------------------------------------- chats
async def list_chats(request: Request):
    return JSONResponse(chats.list_chats(request.query_params.get("kb")))


async def create_chat(request: Request):
    kb = str((await body(request)).get("kb", ""))
    if kb not in {k["name"] for k in store.list_kbs()}:
        raise HTTPException(404, "Knowledge base not found")
    return JSONResponse(chats.create(kb))


async def read_chat(request: Request):
    chat = get_chat(request.path_params["chat_id"])
    if load_settings().hide_reasoning:  # answers saved before reasoning was filtered
        for m in chat["messages"]:
            if m["role"] == "assistant":
                m["content"] = final_answer(m["content"])
    return JSONResponse(chat)


async def rename_chat(request: Request):
    chat = get_chat(request.path_params["chat_id"])
    chat["title"] = str((await body(request)).get("title", "")).strip()[:120] or chat["title"]
    chats.save(chat)
    return JSONResponse(chat)


async def delete_chat(request: Request):
    chats.delete(request.path_params["chat_id"])
    return JSONResponse({"ok": True})


async def message_feedback(request: Request):
    chat = get_chat(request.path_params["chat_id"])
    value = (await body(request)).get("value")
    for m in chat["messages"]:
        if m["id"] == request.path_params["message_id"]:
            m["feedback"] = value if value in ("up", "down") else None
    chats.save(chat)
    return JSONResponse({"ok": True})


def _ev(obj: dict) -> str:
    return json.dumps(obj) + "\n"


async def send_message(request: Request):
    """Streams NDJSON events: status -> sources -> token* -> done (or error)."""
    chat_id = request.path_params["chat_id"]
    chat = get_chat(chat_id)
    data = await body(request)
    msgs = chat["messages"]
    if data.get("regenerate"):
        while msgs and msgs[-1]["role"] == "assistant":
            msgs.pop()
        if not msgs:
            raise HTTPException(400, "Nothing to regenerate")
        question = msgs[-1]["content"]
    else:
        question = str(data.get("content", "")).strip()
        if not question:
            raise HTTPException(400, "Empty message")
        msgs.append({"id": chats.new_id(), "role": "user", "content": question, "created_at": chats.now()})
        if chat["title"] == "New chat":
            chat["title"] = question[:60] + ("…" if len(question) > 60 else "")
    chats.save(chat)

    s = load_settings()
    cfg = llm_cfg(s, request)
    history = [{"role": m["role"], "content": m["content"]} for m in msgs[:-1] if m.get("content")]
    doc_ids = data.get("doc_ids") or None
    n_docs = len(doc_ids) if doc_ids else len(store.list_documents(chat["kb"]))

    async def events():
        answer = {"id": chats.new_id(), "role": "assistant", "content": "", "sources": [], "steps": [],
                  "created_at": chats.now(), "stopped": True, "error": None}
        parts: list[str] = []
        it = None
        try:
            label = f"Searching {n_docs} document{'s' if n_docs != 1 else ''}"
            yield _ev({"type": "status", "label": label + "…"})
            hits = await run_in_threadpool(retrieve, chat["kb"], question, s.top_k, s.min_score, doc_ids)
            answer["sources"] = [
                {"n": i, "source": h["meta"]["source"], "label": source_label(h["meta"]), "page": h["meta"]["page"],
                 "doc_id": h["meta"]["doc_id"], "chunk_index": h["meta"]["chunk_index"],
                 "score": round(h["score"], 4), "text": h["text"]}
                for i, h in enumerate(hits, 1)
            ]
            found = f"Found {len(hits)} relevant passage{'s' if len(hits) != 1 else ''}"
            answer["steps"] = [label, found]
            yield _ev({"type": "sources", "label": found, "sources": answer["sources"]})
            yield _ev({"type": "status", "label": "Writing answer…"})

            it = stream_chat(cfg, s.system_prompt, build_messages(question, hits, history, s.history_turns))
            while (tok := await anyio.to_thread.run_sync(next, it, None)) is not None:
                parts.append(tok)
                yield _ev({"type": "token", "text": tok})
            answer["stopped"] = False
        except Exception as e:
            answer["stopped"] = False
            answer["error"] = f"{type(e).__name__}: {e}"[:800]
            yield _ev({"type": "error", "error": answer["error"]})
        finally:
            # Runs on completion, on error, and when the client presses Stop (disconnects).
            if it is not None:
                try:
                    it.close()
                except Exception:
                    pass
            answer["content"] = "".join(parts)
            latest = chats.get(chat_id) or chat
            latest["messages"] = msgs + [answer]
            latest["title"] = chat["title"]
            chats.save(latest)
        yield _ev({"type": "done", "message": answer, "title": chat["title"]})

    return StreamingResponse(events(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ------------------------------------------------------------------- app
async def http_error(_: Request, exc: HTTPException):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)


async def no_ui(_: Request):
    return JSONResponse({"detail": "UI not built: frontend/out is missing."}, status_code=503)


routes = [
    Route("/api/meta", meta),
    Route("/api/settings", get_settings, methods=["GET"]),
    Route("/api/settings", put_settings, methods=["PUT"]),
    Route("/api/settings/test", test_settings, methods=["POST"]),
    Route("/api/kbs", list_kbs, methods=["GET"]),
    Route("/api/kbs", create_kb, methods=["POST"]),
    Route("/api/kbs/{kb}", delete_kb, methods=["DELETE"]),
    Route("/api/kbs/{kb}/overview", kb_overview),
    Route("/api/kbs/{kb}/documents", list_documents, methods=["GET"]),
    Route("/api/kbs/{kb}/documents", upload_document, methods=["POST"]),
    Route("/api/kbs/{kb}/documents/{doc_id}", delete_document, methods=["DELETE"]),
    Route("/api/chunk-preview", chunk_preview, methods=["POST"]),
    Route("/api/chats", list_chats, methods=["GET"]),
    Route("/api/chats", create_chat, methods=["POST"]),
    Route("/api/chats/{chat_id}", read_chat, methods=["GET"]),
    Route("/api/chats/{chat_id}", rename_chat, methods=["PATCH"]),
    Route("/api/chats/{chat_id}", delete_chat, methods=["DELETE"]),
    Route("/api/chats/{chat_id}/messages", send_message, methods=["POST"]),
    Route("/api/chats/{chat_id}/messages/{message_id}/feedback", message_feedback, methods=["POST"]),
    Mount("/", StaticFiles(directory=UI_DIR, html=True)) if UI_DIR.exists() else Route("/", no_ui),
]

app = Starlette(
    routes=routes,
    exception_handlers={HTTPException: http_error},
    # Only matters for `next dev` on :3000; the built UI is same-origin.
    middleware=[Middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"])],
)
