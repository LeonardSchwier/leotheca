#!/usr/bin/env bash
set -eu
cd "$(git rev-parse --show-toplevel)"
exec semgrep scan --config p/typescript --config p/rust \
  --severity WARNING --severity ERROR --error --metrics off \
  --exclude '*.test.*' src src-tauri/src
