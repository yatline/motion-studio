#!/usr/bin/env bash
# 将 segments/seg_01.mp4 等文件按编号拼接，支持将整个资料包移至另一台电脑。
set -euo pipefail
cd -- "$(dirname -- "$0")"
shopt -s nullglob
clips=(segments/seg_*.mp4)
if (( ${#clips[@]} == 0 )); then
  echo 'segments/ 下尚无生成分段，请先按 prompts/ 手动生成' >&2
  exit 1
fi
for clip in "${clips[@]}"; do
  if [[ ! "$clip" =~ ^segments/seg_[[:alnum:]_.-]+\.mp4$ ]]; then
    echo '请按 seg_01.mp4 格式命名分段文件，避免空格和特殊字符。' >&2
    exit 1
  fi
done
printf '%s\n' "${clips[@]}" | LC_ALL=C sort -V | while IFS= read -r clip; do
  printf "file '%s'\n" "$clip"
done > filelist.txt
"${FFMPEG:-ffmpeg}" -y -v error -f concat -safe 1 -i filelist.txt -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -movflags +faststart merged.mp4
echo done merged.mp4
