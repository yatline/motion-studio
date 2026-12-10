#!/usr/bin/env bash
# 一键启动 Motion Studio 工作台（默认 127.0.0.1:7788，PORT 可覆盖）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
export PORT="${PORT:-7788}"
exec node "$ROOT/src/server/workbench.mjs"
