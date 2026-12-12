#!/usr/bin/env sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
NODE="$ROOT/runtime/node/bin/node"
if [ ! -x "$NODE" ]; then
  echo "The portable Node.js runtime is missing or not executable. Re-download and extract the full Leaf ZIP." >&2
  exit 1
fi
exec "$NODE" "$ROOT/launch.mjs"
