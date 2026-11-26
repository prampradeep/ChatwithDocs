"""Knowledge-base overview: stats, a short (<50 words) summary and starter questions.

The summary is written by the configured chat model from a sample of each
document's opening chunks, and cached until the set of documents changes.
Without a working model, a keyword-based summary is used instead.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from datetime import datetime, timezone

from . import store
from .config import DATA_DIR
from .llm import LLMConfig, stream_chat

META_DIR = DATA_DIR / "kb_meta"
META_DIR.mkdir(parents=True, exist_ok=True)

MAX_DOCS_SAMPLED = 12
MAX_WORDS = 50

_STOP = set(
    """a about above after again all also am an and any are as at be because been before being below between both but by
    can could did do does doing down during each few for from further had has have having he her here hers him his how i if
    in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she
    should so some such than that the their theirs them then there these they this those through to too under until up very
    was we were what when where which while who whom why will with would you your yours page section table figure shall may
    must within upon per one two three new used use using""".split()
)


def stats(kb: str) -> dict:
    docs = store.list_documents(kb)
    types = Counter(d["type"] for d in docs)
    return {
        "documents": len(docs),
        "chunks": sum(d["chunks"] for d in docs),
        "pages": sum(d["pages"] or 0 for d in docs),
        "words": int(sum(d["chars"] or 0 for d in docs) / 6),
        # None when any document predates size tracking, so the total is never understated
        "size_bytes": sum(d["size"] for d in docs) if all(d["size"] for d in docs) else None,
        "file_types": dict(types.most_common()),
        "last_updated": max((d["added"] for d in docs), default=None),
        "embedding_model": store.kb_embedding_model(kb),
    }


def _fingerprint(kb: str) -> str:
    ids = sorted(d["doc_id"] for d in store.list_documents(kb))
    return hashlib.sha1("|".join(ids).encode()).hexdigest()[:16]


def _sample(kb: str) -> list[tuple[str, str]]:
    docs = store.list_documents(kb)[:MAX_DOCS_SAMPLED]
    return [(d["source"], " ".join(store.sample_chunks(kb, d["doc_id"], 3))[:1500]) for d in docs]


def _limit_words(text: str, n: int = MAX_WORDS) -> str:
    words = text.split()
    return text.strip() if len(words) <= n else " ".join(words[:n]).rstrip(",;:") + "…"


def _keyword_summary(kb: str, sample: list[tuple[str, str]]) -> tuple[str, list[str]]:
    names = [s for s, _ in sample]
    words = re.findall(r"[A-Za-z][A-Za-z-]{3,}", " ".join(t for _, t in sample).lower())
    top = [w for w, _ in Counter(w for w in words if w not in _STOP).most_common(6)]
    n = len(store.list_documents(kb))
    shown = ", ".join(names[:2]) + (f" and {n - 2} more" if n > 2 else "")
    summary = f"{n} document{'s' if n != 1 else ''} ({shown})"
    if top:
        summary += f" covering topics such as {', '.join(top[:5])}."
    starters = [f"Summarize {names[0]}"] if names else []
    starters += [f"What are the key points about {w}?" for w in top[:2]]
    starters.append("What topics do these documents cover?")
    return _limit_words(summary), starters[:4]


def _llm_summary(cfg: LLMConfig, sample: list[tuple[str, str]]) -> tuple[str, list[str]]:
    excerpts = "\n\n".join(f'<document name="{n}">\n{t}\n</document>' for n, t in sample)
    prompt = (
        f"These are opening excerpts from the documents in a knowledge base:\n\n{excerpts}\n\n"
        "Respond with JSON only, no prose and no code fences, in this shape:\n"
        '{"summary": "...", "starters": ["...", "...", "...", "..."]}\n'
        "- summary: fewer than 45 words, plain language, telling a user what information this "
        "knowledge base gives them access to. Do not start with 'This knowledge base'.\n"
        "- starters: 4 specific questions (at most 12 words each) these documents can answer."
    )
    small = LLMConfig(**{**cfg.__dict__, "max_tokens": 4096, "temperature": 0.2})
    text = "".join(stream_chat(small, "You describe document collections accurately and briefly.", [{"role": "user", "content": prompt}]))
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("model did not return JSON")
    data = json.loads(m.group(0))
    starters = [str(s).strip() for s in data.get("starters", []) if str(s).strip()][:4]
    return _limit_words(str(data["summary"])), starters


def llm_ready(cfg: LLMConfig) -> bool:
    return bool(cfg.model and cfg.base_url)


def overview(kb: str, cfg: LLMConfig, refresh: bool = False) -> dict:
    st = stats(kb)
    base = {"kb": kb, "stats": st}
    if st["documents"] == 0:
        return base | {"summary": "", "starters": [], "summary_source": "empty", "summary_error": None}

    cache_file = META_DIR / f"{kb}.json"
    fp = _fingerprint(kb)
    cached = json.loads(cache_file.read_text()) if cache_file.exists() else None
    ready = llm_ready(cfg)
    if cached and cached.get("fingerprint") == fp and not refresh and (
        cached["source"] == "ai" or not ready or cached.get("error")  # don't retry a failing model on every view
    ):
        return base | {"summary": cached["summary"], "starters": cached["starters"],
                       "summary_source": cached["source"], "summary_error": cached.get("error")}

    sample = _sample(kb)
    source, error = "auto", None
    if ready:
        try:
            summary, starters = _llm_summary(cfg, sample)
            source = "ai"
        except Exception as e:  # any provider/parse error -> keyword fallback
            error = f"{type(e).__name__}: {e}"[:300]
    if source == "auto":
        summary, starters = _keyword_summary(kb, sample)
    cache_file.write_text(json.dumps({
        "fingerprint": fp, "summary": summary, "starters": starters, "source": source, "error": error,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }))
    return base | {"summary": summary, "starters": starters, "summary_source": source, "summary_error": error}


def forget(kb: str) -> None:
    (META_DIR / f"{kb}.json").unlink(missing_ok=True)
