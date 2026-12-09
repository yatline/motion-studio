#!/usr/bin/env bash
# 在项目内 .venv 复现 WP0 Python 环境（不污染宿主机全局；重任务请串行执行本脚本）。
# 注意 whisperx 以 --no-deps 安装以避开其默认 CUDA torch 依赖链，torch 走 CPU 索引。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export HTTP_PROXY="${HTTP_PROXY:-http://127.0.0.1:7897}"
export HTTPS_PROXY="${HTTPS_PROXY:-http://127.0.0.1:7897}"

python3 -m venv "$ROOT/.venv"
"$ROOT/.venv/bin/python" -m pip install -q --upgrade pip

# 1) CPU 版 torch/torchaudio（避开 PyPI 默认的 nvidia CUDA 轮子）
"$ROOT/.venv/bin/pip" install --no-cache-dir \
  --index-url https://download.pytorch.org/whl/cpu \
  "torch==2.8.0" "torchaudio==2.8.0"

# 2) whisperx 本体（--no-deps）+ 其余直接依赖（见 requirements.txt）
"$ROOT/.venv/bin/pip" install -q --no-cache-dir --no-deps "whisperx==3.8.6"
"$ROOT/.venv/bin/pip" install --no-cache-dir -r "$ROOT/requirements.txt"

echo "venv ready: $ROOT/.venv"
"$ROOT/.venv/bin/python" -c "import librosa, manim, whisperx, torch; print('librosa', librosa.__version__, '| manim', manim.__version__, '| torch', torch.__version__)"
