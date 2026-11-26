"""Turn uploaded files into text segments.

Each loader returns a list of Segment(text, meta). PDFs yield one segment per
page so answers can cite page numbers. Only PDF needs a third-party package
(pypdf, pure Python); DOCX and HTML are parsed with the standard library.
"""
from __future__ import annotations

import csv
import io
import re
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from xml.etree import ElementTree

SUPPORTED_EXTENSIONS = ["pdf", "docx", "txt", "md", "csv", "html", "htm", "json", "log"]


@dataclass
class Segment:
    text: str
    meta: dict = field(default_factory=dict)


def _clean(text: str) -> str:
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _load_pdf(data: bytes) -> list[Segment]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    segs = []
    for i, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:  # malformed page; skip rather than fail the file
            text = ""
        text = _clean(text)
        if text:
            segs.append(Segment(text, {"page": i}))
    return segs


_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _load_docx(data: bytes) -> list[Segment]:
    """Paragraph and table text from word/document.xml, in document order."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = ElementTree.fromstring(z.read("word/document.xml"))
    body = root.find(f"{_W}body")
    parts: list[str] = []

    def para_text(p) -> str:
        out = []
        for node in p.iter():
            if node.tag == f"{_W}t" and node.text:
                out.append(node.text)
            elif node.tag == f"{_W}tab":
                out.append("\t")
            elif node.tag in (f"{_W}br", f"{_W}cr"):
                out.append("\n")
        return "".join(out)

    for el in body if body is not None else []:
        if el.tag == f"{_W}p":
            t = para_text(el)
            if t.strip():
                parts.append(t)
        elif el.tag == f"{_W}tbl":
            for row in el.iter(f"{_W}tr"):
                cells = [" ".join(para_text(p) for p in tc.iter(f"{_W}p")).strip() for tc in row.iter(f"{_W}tc")]
                if any(cells):
                    parts.append(" | ".join(cells))
    return [Segment(_clean("\n\n".join(parts)))]


def _load_csv(data: bytes) -> list[Segment]:
    reader = csv.DictReader(io.StringIO(data.decode("utf-8", errors="replace")))
    rows = ["; ".join(f"{k}: {v}" for k, v in row.items() if k is not None) for row in reader]
    return [Segment("\n".join(rows))]  # one row per line keeps rows intact when splitting


class _HTMLText(HTMLParser):
    SKIP = {"script", "style", "noscript", "head", "svg"}
    BLOCK = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "table", "pre"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self.skip += 1
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self.skip:
            self.skip -= 1
        elif tag in self.BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.out.append(data)


def _load_html(data: bytes) -> list[Segment]:
    p = _HTMLText()
    p.feed(data.decode("utf-8", errors="replace"))
    return [Segment(_clean("".join(p.out)))]


def _load_text(data: bytes) -> list[Segment]:
    return [Segment(_clean(data.decode("utf-8", errors="replace")))]


def load_file(filename: str, data: bytes) -> list[Segment]:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    loader = {"pdf": _load_pdf, "docx": _load_docx, "csv": _load_csv, "html": _load_html, "htm": _load_html}
    segs = loader.get(ext, _load_text)(data)
    return [s for s in segs if s.text]
