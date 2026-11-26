"""Entry point for a Cloudera AI Application (also works locally).

Cloudera AI routes the application URL to 127.0.0.1:$CDSW_APP_PORT. One uvicorn
process serves both the API (/api/*) and the pre-built Next.js UI (frontend/out).
"""
import os
import sys
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

if not (ROOT / "frontend" / "out" / "index.html").exists():
    print("WARNING: frontend/out is missing. Build the UI: cd frontend && npm install && npm run build", flush=True)

port = int(os.environ.get("CDSW_APP_PORT", "8000"))
host = "127.0.0.1" if "CDSW_APP_PORT" in os.environ else os.environ.get("HOST", "127.0.0.1")
print(f"Chat with Docs on http://{host}:{port}", flush=True)
uvicorn.run("server.main:app", host=host, port=port, log_level="info", timeout_keep_alive=75)
