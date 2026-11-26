"""Entry point for a Cloudera AI Application (also works locally).

Cloudera AI routes the application URL to 127.0.0.1:$CDSW_APP_PORT. One uvicorn
process serves both the API (/api/*) and the pre-built Next.js UI (frontend/out).

Cloudera AI runs this script inside an IPython kernel, where __file__ is not
defined and an event loop is already running. So the project root falls back to
the working directory, and uvicorn runs as a separate process.
"""
import os
import subprocess
import sys
from pathlib import Path

try:
    ROOT = Path(__file__).resolve().parent
except NameError:  # IPython kernel (Cloudera AI): starts in the project root
    ROOT = Path.cwd()
os.chdir(ROOT)

if not (ROOT / "frontend" / "out" / "index.html").exists():
    print("WARNING: frontend/out is missing. Build the UI: cd frontend && npm install && npm run build", flush=True)

port = os.environ.get("CDSW_APP_PORT", "8000")
host = "127.0.0.1" if "CDSW_APP_PORT" in os.environ else os.environ.get("HOST", "127.0.0.1")
print(f"Chat with Docs on http://{host}:{port}", flush=True)

proc = subprocess.Popen([
    sys.executable, "-m", "uvicorn", "server.main:app",
    "--host", host, "--port", port,
    "--log-level", "info", "--timeout-keep-alive", "75",
], cwd=ROOT)
try:
    proc.wait()
except KeyboardInterrupt:
    proc.terminate()
    proc.wait()
