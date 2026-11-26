#!/usr/bin/env bash
# Download every runtime wheel into vendor/wheels so the app installs with NO network access.
# Run on a machine with internet, commit/copy vendor/wheels with the project.
#
#   scripts/vendor_wheels.sh                       # Linux x86_64, Python 3.10-3.13 (Cloudera AI runtimes)
#   PY_VERSIONS="3.11" ARCH=aarch64 scripts/vendor_wheels.sh
#   PLATFORMS="macosx_11_0_arm64" PY_VERSIONS="3.12" scripts/vendor_wheels.sh   # e.g. a Mac
set -euo pipefail
cd "$(dirname "$0")/.."
ARCH="${ARCH:-x86_64}"
PY_VERSIONS="${PY_VERSIONS:-3.10 3.11 3.12 3.13}"
# manylinux <= 2.28 runs on RHEL 8 / Ubuntu 20.04+ based runtime images.
PLATFORMS="${PLATFORMS:-manylinux_2_28_${ARCH} manylinux_2_27_${ARCH} manylinux_2_17_${ARCH} manylinux2014_${ARCH}}"
PLAT_ARGS=(); for p in $PLATFORMS; do PLAT_ARGS+=(--platform "$p"); done
mkdir -p vendor/wheels
for v in $PY_VERSIONS; do
  echo "== Python $v ($PLATFORMS)"
  python3 -m pip download -q --only-binary=:all: --implementation cp --python-version "$v" \
    "${PLAT_ARGS[@]}" -r requirements.txt -d vendor/wheels
done
ls vendor/wheels | wc -l | xargs echo "wheels:"; du -sh vendor/wheels
