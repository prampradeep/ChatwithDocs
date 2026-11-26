"""Install Python dependencies, OFFLINE from vendor/wheels when possible.

Run once in a Cloudera AI session (or as the AMP's first step):  python scripts/install_deps.py
vendor/wheels holds Linux x86_64 wheels for Python 3.10-3.13. On other platforms
(e.g. a Mac for local testing) the offline install can't match, so it falls back to PyPI.
"""
import subprocess
import sys
from pathlib import Path

try:
    root = Path(__file__).resolve().parent.parent
except NameError:  # IPython kernel (Cloudera AI): starts in the project root
    root = Path.cwd()
wheels = root / "vendor" / "wheels"
base = [sys.executable, "-m", "pip", "install", "--no-cache-dir", "-r", str(root / "requirements.txt")]

installed = False
if wheels.is_dir() and any(wheels.glob("*.whl")):
    offline = base[:4] + ["--no-index", "--find-links", str(wheels)] + base[4:]
    print(" ".join(offline), flush=True)
    installed = subprocess.call(offline) == 0
    if not installed:
        print("Offline install failed (no matching wheels for this platform/Python). Trying the package index…", flush=True)
else:
    print("vendor/wheels not found: installing from the package index.", flush=True)

if not installed:
    print(" ".join(base), flush=True)
    subprocess.check_call(base)
