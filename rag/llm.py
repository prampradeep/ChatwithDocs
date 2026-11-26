"""Chat model client for any OpenAI-compatible /v1/chat/completions endpoint.

Uses only the Python standard library (urllib + SSE parsing), so it adds no
dependencies. Works with Cloudera AI Inference, vLLM, Ollama, TGI, LM Studio,
OpenAI and similar. TLS options for private CAs:
  LLM_CA_BUNDLE=/path/to/ca.pem   trust a custom CA bundle
  LLM_VERIFY_SSL=false            disable certificate checks (testing only)
Standard HTTPS_PROXY / NO_PROXY environment variables are honoured.
"""
from __future__ import annotations

import json
import os
import ssl
import urllib.error
import urllib.request
from collections.abc import Iterator
from dataclasses import dataclass


@dataclass
class LLMConfig:
    base_url: str
    api_key: str
    model: str
    temperature: float = 0.1
    max_tokens: int = 4096
    timeout: float = 300
    hide_reasoning: bool = True


THINK_OPEN, THINK_CLOSE = "<think>", "</think>"


class ReasoningFilter:
    """Removes a reasoning model's chain of thought from streamed text.

    Handles both `<think>...</think>answer` and the common case where the chat
    template already opened the tag, so the model emits `reasoning...</think>answer`.
    With `hide_untagged`, untagged text is held back until `</think>` arrives
    (then discarded) or the stream ends (then it was the answer after all).
    Reasoning sent in separate `reasoning_content` fields is never shown.
    """

    def __init__(self, hide_untagged: bool):
        self.hide_untagged = hide_untagged
        self.buf = ""
        self.state = "start"  # start -> think -> answer
        self.tagged = False
        self.emitted = False

    def feed(self, text: str) -> str:
        self.buf += text
        while True:
            if self.state == "start":
                head = self.buf.lstrip()
                if not head or (THINK_OPEN.startswith(head) and head != THINK_OPEN):
                    return ""  # wait: could be the start of "<think>"
                if head.startswith(THINK_OPEN):
                    self.buf, self.tagged, self.state = head[len(THINK_OPEN):], True, "think"
                else:
                    self.state = "think" if self.hide_untagged else "answer"
            elif self.state == "think":
                i = self.buf.find(THINK_CLOSE)
                if i < 0:
                    return ""
                self.buf, self.state = self.buf[i + len(THINK_CLOSE):].lstrip(), "answer"
            else:
                if not self.emitted:  # drop blank lines between reasoning and answer
                    self.buf = self.buf.lstrip()
                out, self.buf = self.buf, ""
                self.emitted = self.emitted or bool(out)
                return out

    def finish(self, truncated: bool) -> str:
        """Text still held back when the stream ends."""
        if self.state == "think" and (self.tagged or truncated):
            return ""  # only reasoning was produced
        out, self.buf = self.buf.strip() if self.state != "answer" else self.buf, ""
        return out


def final_answer(text: str) -> str:
    """Strip reasoning from an already-complete answer (e.g. older saved chats)."""
    if THINK_CLOSE in text:
        text = text.rsplit(THINK_CLOSE, 1)[1]
    return text.replace(THINK_OPEN, "").strip()


def _ssl_context() -> ssl.SSLContext:
    if os.environ.get("LLM_VERIFY_SSL", "").lower() in ("0", "false", "no"):
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    return ssl.create_default_context(cafile=os.environ.get("LLM_CA_BUNDLE") or None)


def _request(cfg: LLMConfig, payload: dict):
    if not cfg.model:
        raise ValueError("No model configured. Open Settings and enter the model name.")
    if not cfg.base_url:
        raise ValueError("No base URL configured. Open Settings and enter the endpoint's /v1 URL.")
    url = cfg.base_url.rstrip("/")
    if not url.endswith("/chat/completions"):
        url += "/chat/completions"
    headers = {"Content-Type": "application/json", "Accept": "text/event-stream"}
    if cfg.api_key:
        headers["Authorization"] = f"Bearer {cfg.api_key}"
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    try:
        return urllib.request.urlopen(req, timeout=cfg.timeout, context=_ssl_context())
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        try:
            err = json.loads(body).get("error", body)
            body = err.get("message", str(err)) if isinstance(err, dict) else str(err)
        except (json.JSONDecodeError, AttributeError):
            pass
        raise RuntimeError(f"HTTP {e.code} from model endpoint: {body[:400]}") from None
    except urllib.error.URLError as e:
        raise RuntimeError(f"Cannot reach model endpoint {url}: {e.reason}") from None


def stream_chat(cfg: LLMConfig, system: str, messages: list[dict]) -> Iterator[str]:
    payload = {
        "model": cfg.model,
        "messages": [{"role": "system", "content": system}, *messages],
        "temperature": cfg.temperature,
        "max_tokens": cfg.max_tokens,
        "stream": True,
    }
    with _request(cfg, payload) as resp:
        if "text/event-stream" not in resp.headers.get("Content-Type", ""):
            # Server ignored stream=true and returned one JSON body.
            body = json.loads(resp.read())
            text = body["choices"][0]["message"].get("content") or ""
            yield final_answer(text) if cfg.hide_reasoning else text
            return
        finish = None
        filt = ReasoningFilter(cfg.hide_reasoning)
        produced = False
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            event = json.loads(data)
            if event.get("error"):
                err = event["error"]
                raise RuntimeError(err.get("message", str(err)) if isinstance(err, dict) else str(err))
            for choice in event.get("choices") or []:
                text = (choice.get("delta") or {}).get("content")  # reasoning_content is ignored
                if text and (out := filt.feed(text)):
                    produced = True
                    yield out
                finish = choice.get("finish_reason") or finish
        if rest := filt.finish(truncated=finish == "length"):
            produced = True
            yield rest
        if finish == "length":
            yield (
                "\n\n_The answer was cut off: max output tokens reached. Increase 'Max output tokens' in Settings._"
                if produced
                else "_The model used all its output tokens while reasoning. Increase 'Max output tokens' in Settings._"
            )


def test_connection(cfg: LLMConfig) -> str:
    small = LLMConfig(**{**cfg.__dict__, "max_tokens": 1024, "timeout": 120})
    return "".join(stream_chat(small, "Reply with the single word: OK", [{"role": "user", "content": "ping"}])).strip()
