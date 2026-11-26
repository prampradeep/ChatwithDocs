# Chat with Docs (CPU, air-gapped) — a Cloudera AI Application

A retrieval-augmented chat app. You upload documents, choose how they are chunked, and chat with them, with cited sources.

**Everything is self-contained.** The Python wheels, the embedding model and the built web UI ship in this repo, so nothing is downloaded at install or run time. The only external connection is to **your OpenAI-compatible model endpoint**, for example Cloudera AI Inference.

| Piece | What it uses | Ships in |
|---|---|---|
| Web UI | Next.js static build (fonts included) | `frontend/out` (1.5 MB) |
| API server | Starlette + uvicorn | `vendor/wheels` |
| Vector database | SQLite (Python stdlib) + numpy exact cosine search | `data/index.sqlite` at runtime |
| Embedding model | `BAAI/bge-small-en-v1.5`, quantized ONNX, run by onnxruntime on CPU; WordPiece tokenizer in pure Python | `models/bge-small-en-v1.5` (66 MB) |
| Document parsing | pypdf for PDF; Python stdlib for DOCX, HTML, CSV, TXT, MD, JSON | `vendor/wheels` |
| Chat model | Any OpenAI-compatible `/v1/chat/completions` endpoint, called with Python stdlib `urllib` | (external) |

The runtime needs 6 Python packages (14 including their dependencies, about 145 MB installed): `starlette`, `uvicorn`, `python-multipart`, `numpy`, `onnxruntime` and `pypdf`.

## Deploy on Cloudera AI (air-gapped)

### Deployment checklist
1. **Package** the project, about 232 MB. Leave out the local-only folders `frontend/node_modules/`, `.venv/`, `frontend/.next/` and `data/`. With Git, `.gitignore` already leaves them out. Make sure `vendor/wheels/`, `models/` and `frontend/out/` are included.
   ```bash
   git init && git add . && git commit -m "Chat with Docs"           # then push to your internal Git server
   # or, as an archive:
   tar czf chatdocs.tgz --exclude=frontend/node_modules --exclude=.venv --exclude=frontend/.next --exclude=data .
   ```
2. **Create the project** in Cloudera AI from the Git URL (as an AMP or a plain project), or upload the archive.
3. **Optional: bring existing knowledge bases and chats.** Copy these into the project's `data/` folder:
   - `data/index.sqlite`
   - `data/chats/`
   - `data/kb_meta/`
   - `data/settings.json`

   `data/vectordb/` is the old ChromaDB copy and isn't needed.
4. **Install and start** the app, following the steps below.
5. **Verify:**
   - Open the application URL.
   - In **Settings**, run **Test connection**.
   - Ask one question.
   - Upload one small file.

### Install and start
1. Copy this project into Cloudera AI from an internal Git server or as an uploaded archive. Include `vendor/`, `models/` and `frontend/out/`.
2. **As an AMP:** create the project from it. [.project-metadata.yaml](.project-metadata.yaml) installs the wheels offline and starts the app.
   **By hand:**
   - In a session with a Python 3.10–3.13 runtime, run:
     ```bash
     python scripts/install_deps.py     # pip install --no-index --find-links vendor/wheels
     ```
   - Then go to **Applications → New Application**, set the script to `launch_app.py`, and use the same runtime. 2 vCPU / 4 GiB is enough; more vCPUs speed up indexing.
3. Open the app, then **Settings**. Enter the endpoint's `/v1` base URL, the model name and your key or token. Click **Test connection**.

Optional environment variables:

| Variable | Purpose |
|---|---|
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Pre-fill the model settings. Without `LLM_API_KEY`, each user's key is kept in their browser only. |
| `LLM_CA_BUNDLE=/path/ca.pem` | Trust your internal CA for the model endpoint. |
| `LLM_VERIFY_SSL=false` | Turn off TLS verification (testing only). |
| `HTTPS_PROXY` / `NO_PROXY` | Standard proxy settings. |
| `EMBED_THREADS` | CPU threads used for embedding. |
| `CHATDOCS_DATA_DIR` | Where runtime data is stored (default `./data`). |

### Preparing the bundle (on a connected machine)
`vendor/wheels` holds wheels for Linux x86_64 (manylinux ≤ 2.28, which covers RHEL 8 and Ubuntu 20.04+ runtimes) and Python 3.10–3.13. To regenerate the wheels or add a platform:
```bash
scripts/vendor_wheels.sh                                   # default set
PY_VERSIONS="3.11" scripts/vendor_wheels.sh                # trim to your runtime's Python (~45 MB)
ARCH=aarch64 scripts/vendor_wheels.sh                      # ARM runtimes
```
The bundle is about 166 MB of wheels plus the 66 MB model. Each file is under GitHub's 100 MB limit. Git LFS is optional.

## Run locally
```bash
python3 -m venv .venv && .venv/bin/python scripts/install_deps.py   # uses vendor/wheels on Linux; PyPI otherwise
.venv/bin/python launch_app.py                                       # http://127.0.0.1:8000
```
To test with a free local model, use **Ollama**: set the base URL to `http://localhost:11434/v1` and the model to `llama3.1:8b` (or any model you have pulled).

To change the UI, you need Node on a connected machine:
```bash
cd frontend && npm install && npm run build     # writes frontend/out; commit it
npm run dev                                     # hot reload on :3000; sends /api requests to :8000
```

## Features
- **Workspace in three panels:**
  - Left sidebar, which you can collapse: chat history grouped by date (search, rename, delete), **New chat**, and a **Knowledge** tab.
  - Center: the chat.
  - Right: a **Source inspector**.
- **Knowledge-base overview:** a summary of under 50 words written by your chat model, plus stat tiles (documents, pages, chunks, words, size, last updated), file-type chips, and starter questions. Without a model configured, it shows a keyword summary instead.
- **Inline citations:** each [n] in an answer becomes a badge. Hover over it for a preview; click it to see the exact excerpt with its page number and relevance score.
- **Visible retrieval:** "Searching N documents…" then "Found K passages" before the answer streams in.
- **Streaming controls:** Stop (keeps the partial answer), Copy, Regenerate, and 👍/👎 feedback.
- **Documents:**
  - Drag and drop files to upload them. Each file shows a status (Uploading %, Indexing, Ready, Error).
  - You can set the chunking strategy, size and overlap, and preview the chunks before indexing.
  - A per-document switch controls which documents the chat searches.
- **Other:** light and dark themes. Keyboard: Enter sends, Shift+Enter adds a new line, Esc closes. Links like `?kb=<name>&chat=<id>` open a specific knowledge base or chat.

## Chunking strategies
| Strategy | Behaviour |
|---|---|
| Recursive | Splits on paragraphs, then lines, sentences and words. This is the best general default. |
| Sentence | Packs whole sentences; the overlap is made of whole sentences. |
| Fixed size | Cuts every N characters with overlap. |
| Page / section | One chunk per PDF page or per Markdown heading; oversized ones are split recursively. |

Sizes are in characters (about 4 characters per token). A good start is 800–1200 characters with 10–15% overlap.

## Adding another embedding model (optional)
Create a folder `models/<name>/` containing:
- `model.onnx`: a BERT-style encoder export
- `vocab.txt`: its WordPiece vocabulary
- `model.json`: `{"name", "dim", "max_length", "pooling": "cls" | "mean", "lowercase"}`

The model then appears in **New knowledge base**.

## Project layout
```
launch_app.py           entry point (local + Cloudera AI Application)
server/main.py          Starlette: REST + NDJSON streaming chat API, serves frontend/out
rag/                    loaders, chunking, embeddings (ONNX + WordPiece), store (SQLite + numpy),
                        llm (OpenAI-compatible, stdlib), pipeline, chats, overview
models/                 bundled embedding model
vendor/wheels/          offline Python wheels
frontend/               Next.js source; frontend/out is the built UI
scripts/                install_deps.py (offline), vendor_wheels.sh (bundle builder)
.project-metadata.yaml  AMP definition
```

## Notes and limits (POC)
- Vector search is exact (brute force). It is fast up to a few hundred thousand chunks: about 1 ms for 1,400 chunks.
- This is single-tenant: everyone who opens the app shares the knowledge bases and chat history.
- Scanned PDFs (images only) need OCR first.
