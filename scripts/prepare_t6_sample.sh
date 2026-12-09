#!/usr/bin/env bash
# T6 真实语音样本：官方 Whisper 测试语音 jfk.flac（JFK 就职演讲节选）裁到 8s，单声道 16k。
# 源文件优先复用探针已下载的 outputs/probes/jfk.flac，缺失时从 GitHub 下载。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$ROOT/bin:$PATH"
mkdir -p "$ROOT/samples/audio"
SRC="$ROOT/outputs/probes/jfk.flac"
if [ ! -f "$SRC" ]; then
  curl -sL -o "$SRC" "https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac"
fi
ffmpeg -y -v error -i "$SRC" -t 8 -ac 1 -ar 16000 "$ROOT/samples/audio/jfk_8s.wav"
echo "wrote samples/audio/jfk_8s.wav"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$ROOT/samples/audio/jfk_8s.wav"
