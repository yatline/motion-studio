#!/usr/bin/env bash
# 分段成片（≤10s 生成后）一键拼接：把各段 mp4 放到 segments/ 后执行本脚本。
set -euo pipefail
cd "$(dirname "$0")"
ls segments/seg_*.mp4 >/dev/null 2>&1 || { echo 'segments/ 下尚无生成分段，请先按 prompts/ 手动生成'; exit 1; }
for f in segments/seg_*.mp4; do echo "file '$(basename "$f")'"; done > filelist.txt
"/home/ytl/Projects/_worktrees/motion-studio-dev/bin/ffmpeg" -y -v error -f concat -safe 0 -i filelist.txt -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -movflags +faststart merged.mp4
echo done merged.mp4
