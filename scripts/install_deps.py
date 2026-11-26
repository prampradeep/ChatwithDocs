"""Install Python dependencies, OFFLINE from vendor/wheels when possible.

Run once in a Cloudera AI session (or as the AMP's first step):  python scripts/install_deps.py
vendor/wheels holds Linux x86_64 wheels for Python 3.10-3.13. On other platforms
(e.g. a Mac for local testing) the offline install can't match, so it falls back to PyPI.
"""
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
wheels = root / "vendor" / "wheels"
base = [sys.executable, "-m", "pip", "install", "--no-cache-dir", "-r", str(root / "requirements.txt")]

if wheels.is_dir() and any(wheels.glob("*.whl")):
    offline = base[:4] + ["--no-index", "--find-links", str(wheels)] + base[4:]
    print(" ".join(offline), flush=True)
    if subprocess.call(offline) == 0:
        sys.exit(0)
    print("Offline install failed (no matching wheels for this platform/Python). Trying the package index…", flush=True)
else:
    print("vendor/wheels not found: installing from the package index.", flush=True)

print(" ".join(base), flush=True)
subprocess.check_call(base)
