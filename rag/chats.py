"""Chat history persisted as one JSON file per conversation under DATA_DIR/chats."""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone

from .config import DATA_DIR

CHAT_DIR = DATA_DIR / "chats"
CHAT_DIR.mkdir(parents=True, exist_ok=True)
_lock = threading.Lock()


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def _path(chat_id: str):
    if not chat_id.isalnum():
        raise ValueError("bad chat id")
    return CHAT_DIR / f"{chat_id}.json"


def create(kb: str) -> dict:
    chat = {"id": new_id(), "kb": kb, "title": "New chat", "created_at": now(), "updated_at": now(), "messages": []}
    save(chat)
    return chat


def get(chat_id: str) -> dict | None:
    p = _path(chat_id)
    return json.loads(p.read_text()) if p.exists() else None


def save(chat: dict) -> None:
    chat["updated_at"] = now()
    with _lock:
        tmp = _path(chat["id"]).with_suffix(".tmp")
        tmp.write_text(json.dumps(chat, indent=1))
        tmp.replace(_path(chat["id"]))


def delete(chat_id: str) -> None:
    _path(chat_id).unlink(missing_ok=True)


def list_chats(kb: str | None = None) -> list[dict]:
    out = []
    for p in CHAT_DIR.glob("*.json"):
        try:
            c = json.loads(p.read_text())
        except (json.JSONDecodeError, OSError):
            continue
        if kb and c.get("kb") != kb:
            continue
        out.append({k: c[k] for k in ("id", "kb", "title", "created_at", "updated_at")} | {"messages": len(c["messages"])})
    return sorted(out, key=lambda c: c["updated_at"], reverse=True)


def delete_for_kb(kb: str) -> None:
    for c in list_chats(kb):
        delete(c["id"])
