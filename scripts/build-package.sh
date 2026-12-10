#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/stage-release.sh
mkdir -p dist
if [[ -e dist/index.html ]]; then echo 'Unexpected dist/index.html would shadow the backend root; use a clean checkout.' >&2; exit 1; fi
cp public/*.js dist/
cp src/dopame-launch.html dist/
