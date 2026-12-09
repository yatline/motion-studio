#!/usr/bin/env bash
# 生成 2 秒合成测试片（640x360 图案 + 880Hz 正弦波），供 verify_video.py 自测。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH="$ROOT/bin:$PATH"
mkdir -p "$ROOT/samples"
ffmpeg -y -v error \
  -f lavfi -i "testsrc2=size=640x360:rate=30:duration=2" \
  -f lavfi -i "sine=frequency=880:duration=2" \
  -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest \
  "$ROOT/samples/test_tone_2s.mp4"
echo "wrote $ROOT/samples/test_tone_2s.mp4"
