# Chat with Docs

A chat app for your documents, built for Cloudera AI. Upload files, then ask questions and get answers with cited sources.

It runs fully offline. The Python packages, the embedding model and the web UI are all included in this repo. The only outside connection is to your chat model, which can be any OpenAI-compatible endpoint, such as Cloudera AI Inference.

## Deploy on Cloudera AI

1. **Copy the project** into Cloudera AI, either from your internal Git server or as an uploaded archive:
   ```bash
   git archive -o chatdocs.zip HEAD
   ```
2. **Install and start** the app in one of two ways:
   - **As an AMP:** create the project from it. [.project-metadata.yaml](.project-metadata.yaml) installs everything and starts the app.
   - **By hand:** in a session with Python 3.10–3.13, run `python scripts/install_deps.py`. Then go to **Applications → New Application** and set the script to `launch_app.py`. 2 vCPU / 4 GiB is enough.
3. **Connect your model:** open the app and go to **Settings**. Enter the endpoint's `/v1` base URL, the model name and your API key, then click **Test connection**.

The app keeps its knowledge bases and chats in a `data/` folder, which it creates on first run. To move them from an earlier install, copy that install's `data/` folder into the new project.

### Optional environment variables

| Variable | Purpose |
|---|---|
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Pre-fill the model settings. |
| `LLM_CA_BUNDLE` | Path to your internal CA certificate. |
| `LLM_VERIFY_SSL=false` | Turn off TLS verification (testing only). |
| `HTTPS_PROXY`, `NO_PROXY` | Proxy settings. |
| `EMBED_THREADS` | CPU threads used for embedding. |
| `CHATDOCS_DATA_DIR` | Where app data is stored (default `./data`). |

## Run locally

```bash
python3 scripts/install_deps.py
python3 launch_app.py        # opens on http://127.0.0.1:8000
```

To test with a free local model, use [Ollama](https://ollama.com): set the base URL to `http://localhost:11434/v1` and the model to `llama3.1:8b`.

To change the UI (needs Node and internet access):
```bash
cd frontend && npm install && npm run build    # rebuilds frontend/out
```

## Features

- Upload PDF, DOCX, HTML, CSV, TXT, MD and JSON files by drag and drop.
- Choose how documents are split into chunks, and preview the chunks before indexing.
- Answers stream in with numbered citations. Click one to see the exact passage and page.
- Chat history with search, rename and delete.
- A summary of each knowledge base with suggested starter questions.
- Light and dark themes.

## Chunking strategies

| Strategy | How it splits |
|---|---|
| Recursive | By paragraph, then line, sentence and word. The best default. |
| Sentence | Groups whole sentences. |
| Fixed size | Every N characters. |
| Page / section | One chunk per PDF page or Markdown heading. |

A good starting point is 800–1200 characters with 10–15% overlap.

## Project layout

```
launch_app.py           app entry point
server/                 API server
rag/                    document loading, chunking, embeddings, search, chat
models/                 bundled embedding model
vendor/wheels/          offline Python packages
frontend/               web UI source; frontend/out is the built UI
scripts/                install and packaging scripts
```

## Limits

- All users share the same knowledge bases and chat history.
- Scanned PDFs need OCR before upload.
- The offline packages are for Linux x86_64. To rebuild them for another platform, run `scripts/vendor_wheels.sh` on a machine with internet access.
