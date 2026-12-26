#!/usr/bin/env python3
"""参考视频机器取证（WP4，LiEvancool 拆解法落地）。

用法: .venv/bin/python scripts/forensics_video.py <input.mp4> --out-dir <pack_dir>
也可经 CLI: node src/cli.mjs forensics <input.mp4> --out-dir <pack_dir>

产出（纯 ASCII 文件名）：
  forensics.json          ffprobe 硬指标 + 切镜点 + 每镜头运动分档 + BPM/节拍峰值
  contact_sheet.png       2fps 全片带时间戳接触表
  grid_keyframes/shot_XX_grid.png  每镜头代表帧（10% 坐标网格，供读坐标）
  prompts/seg_01_*.txt    ≤10s 分段复刻提示词包（按镜头边界切分，超限均分）
  concat_segments.sh      分段成片一键拼接脚本（需生成模型账号时才有分段文件）

说明：本工具只做本地取证与提示词生成。无付费生成视频账号时绝不调用云端生成模型、不冒充已生成。
"""
import argparse
import json
import os
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"
os.environ["PATH"] = f"{ROOT / 'bin'}:{os.environ.get('PATH', '')}"


def run(cmd: list[str], timeout: int = 300) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout)


def run_raw(cmd: list[str], timeout: int = 300) -> subprocess.CompletedProcess:
    """二进制 stdout(rawvideo)专用入口：不走 text 解码，避免灰度字节被 utf-8 拒绝。"""
    return subprocess.run(cmd, capture_output=True, timeout=timeout)


def probe_media(path: Path) -> dict:
    r = run([FFPROBE, "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)])
    data = json.loads(r.stdout)
    vst = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
    ast = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    fps_str = vst.get("avg_frame_rate") or vst.get("r_frame_rate") or "0/1"
    num, _, den = fps_str.partition("/")
    fps = float(num) / float(den) if den and float(den) else 0.0
    return {
        "width": vst.get("width"),
        "height": vst.get("height"),
        "fps": round(fps, 3),
        "duration_s": round(float(data.get("format", {}).get("duration", 0) or 0), 3),
        "bitrate_kbps": round(int(data.get("format", {}).get("bitrate", 0) or 0) / 1000, 1),
        "video_codec": vst.get("codec_name"),
        "color_space": vst.get("color_space"),
        "pix_fmt": vst.get("pix_fmt"),
        "has_audio": ast is not None,
    }


def detect_cuts(path: Path, duration: float) -> tuple[list[float], list[float]]:
    """scdet 切镜检测；scdet 不可用时回退到 signalstats 的 YAVG 差峰值。"""
    r = run([FFMPEG, "-hide_banner", "-i", str(path), "-vf", "scdet=threshold=10", "-f", "null", "-"])
    cuts: list[float] = []
    for line in r.stderr.splitlines():
        if "lavfi.scd.score" in line and "lavfi.scd.m homogeneous" in line:
            parts = line.split()
            for tok in parts:
                if tok.startswith("pts_time:"):
                    cuts.append(round(float(tok.split(":", 1)[1]), 3))
    if cuts:
        return sorted(set(cuts)), ["scdet"]
    # 回退（WP6 增强）：4x4 分块局部最大帧差。暗底占画面大部分时全帧均差被稀释，
    # 故逐块算帧间平均绝对差，取最大块；峰值 > 全片中位数×4.0 且与上个切点间隔 ≥1.0s 判切。
    r2 = run_raw([FFMPEG, "-hide_banner", "-i", str(path), "-vf", "fps=10,scale=128:72,format=gray", "-f", "rawvideo", "-"])
    raw = r2.stdout or b""
    W, H, GW, GH = 128, 72, 4, 4
    bw, bh = W // GW, H // GH
    frame_size = W * H
    frames = [raw[i:i + frame_size] for i in range(0, len(raw) - frame_size + 1, frame_size)]
    block_series: list[list[float]] = [[] for _ in range(GW * GH)]
    for prev, cur in zip(frames, frames[1:]):
        for gy in range(GH):
            for gx in range(GW):
                total = 0
                cnt = 0
                for yy in range(gy * bh, (gy + 1) * bh):
                    base = yy * W + gx * bw
                    for xx in range(bw):
                        total += abs(cur[base + xx] - prev[base + xx])
                        cnt += 1
                block_series[gy * GW + gx].append(total / max(1, cnt))
    max_diffs = [max(block_series[b][i] for b in range(GW * GH)) for i in range(max(0, len(frames) - 1))]
    if max_diffs:
        med = statistics.median(max_diffs)
        thr = med * 4.0
        last = -10.0
        for i, d in enumerate(max_diffs):
            t = round((i + 1) / 10, 2)
            if d >= thr and t - last >= 1.0:
                cuts.append(t)
                last = t
    return sorted(set(cuts)), ["block-max-diff-fallback"]


def motion_strengths(path: Path, shots: list[tuple[float, float]], fps_probe: float) -> list[float]:
    """每镜头运动强度：镜头内相邻帧灰度平均绝对差均值（小图采样）。"""
    strengths = []
    for start, end in shots:
        dur = max(0.2, end - start)
        r = run_raw([FFMPEG, "-v", "error", "-ss", str(start), "-t", str(dur), "-i", str(path),
                 "-vf", "fps=6,scale=96:54,format=gray", "-f", "rawvideo", "-"])
        raw = r.stdout or b""
        fs = 96 * 54
        frames = [raw[i:i + fs] for i in range(0, len(raw) - fs + 1, fs)]
        if len(frames) < 2:
            strengths.append(0.0)
            continue
        diffs = []
        for a, b in zip(frames, frames[1:]):
            diffs.append(sum(abs(x - y) for x, y in zip(a, b)) / len(a))
        strengths.append(round(statistics.mean(diffs), 3) if diffs else 0.0)
    return strengths


def probe_png_size(png: Path) -> tuple[int, int]:
    r = run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(png)])
    parts = (r.stdout or "").strip().split(",")
    try:
        return int(parts[0]), int(parts[1])
    except (ValueError, IndexError):
        return 1280, 720


def draw_grid(src_png: Path, dst_png: Path) -> None:
    """在关键帧上叠加 10% 坐标网格（ffmpeg drawgrid + drawtext 刻度）。

    本机构建的 drawtext 不接受 iw/ih 表达式（实测解析失败），故先 ffprobe 尺寸再用像素坐标。
    """
    w, h = probe_png_size(src_png)
    filters = ["drawgrid=w=iw/10:h=ih/10:t=2:c=white@0.6"]
    for pct in range(10, 100, 10):
        x = int(w * pct / 100) - 14
        y = int(h * pct / 100) - 9
        filters.append(f"drawtext=text='{pct}':x={x}:y=6:fontsize=15:fontcolor=white@0.85:box=1:boxcolor=black@0.45:boxborderw=3")
        filters.append(f"drawtext=text='{pct}':x=6:y={y}:fontsize=15:fontcolor=white@0.85:box=1:boxcolor=black@0.45:boxborderw=3")
    r = run([FFMPEG, "-y", "-v", "error", "-i", str(src_png), "-vf", ",".join(filters), "-frames:v", "1", str(dst_png)])
    if r.returncode != 0:
        # 兜底：至少保留 drawgrid 本体（刻度文字不可用时网格仍在）
        run([FFMPEG, "-y", "-v", "error", "-i", str(src_png), "-vf", "drawgrid=w=iw/10:h=ih/10:t=2:c=white@0.6", "-frames:v", "1", str(dst_png)])


def analyze_audio(path: Path, pack: Path) -> dict:
    wav = pack / "audio_16k.wav"
    r = run([FFMPEG, "-y", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", "16000", str(wav)])
    if r.returncode != 0 or not wav.exists():
        return {"bpm": None, "beat_times": [], "accent_times": [], "note": "no audio track"}
    import librosa
    import numpy as np

    y, sr = librosa.load(str(wav), sr=16000, mono=True)
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, units="time")
    env = librosa.onset.onset_strength(y=y, sr=sr)
    onset_frames = librosa.onset.onset_detect(onset_envelope=env, sr=sr, units="frames")
    accents = []
    if len(onset_frames):
        vals = env[onset_frames]
        thr = float(np.percentile(vals, 65))
        accents = [round(float(librosa.frames_to_time(int(f), sr=sr)), 3) for f, v in zip(onset_frames, vals) if v >= thr]
    return {
        "bpm": round(float(np.atleast_1d(tempo)[0]), 2),
        "beat_times": [round(float(b), 3) for b in np.atleast_1d(beat_frames)],
        "accent_times": accents,
    }


def build_prompts(media: dict, shots_info: list[dict], audio: dict, pack: Path) -> list[str]:
    """按镜头切分 ≤10s 段（超限均分），每段一张填好的复刻提示词卡。"""
    prompts_dir = pack / "prompts"
    prompts_dir.mkdir(parents=True, exist_ok=True)
    segments: list[dict] = []
    seg_idx = 1
    for shot in shots_info:
        s0, s1 = shot["start_s"], shot["end_s"]
        n = max(1, int(-(-(s1 - s0) // 10)))  # ceil
        step = (s1 - s0) / n
        for k in range(n):
            segments.append({
                "seg": f"seg_{seg_idx:02d}",
                "shot": shot["shot"],
                "tier": shot["tier"],
                "start_s": round(s0 + k * step, 3),
                "end_s": round(s0 + (k + 1) * step, 3),
            })
            seg_idx += 1
    for seg in segments:
        dur = seg["end_s"] - seg["start_s"]
        tier_zh = "微生理档（近景微表情/一镜到底）" if seg["tier"] == "micro_motion" else "强动词档（全身动作/多镜卡点）"
        body = f"""【{seg['seg']}】{seg['tier']} · {tier_zh}
严格以上传首帧 segments/{seg['seg']}_first_frame.png 作为第 0 帧（纯 ASCII 文件名，图在前文在后），
保持人物、服装、场景、构图与曝光一致。
生成 {dur:.2f}s、{media['width']}x{media['height']}@{media['fps']}fps 视频（时间轴 {seg['start_s']:.2f}s -> {seg['end_s']:.2f}s）。
所有左右均以观看者视角为准；机位固定、无数字变焦；实时 1 倍速、无慢动作。
【节拍】BPM {audio.get('bpm')}，强拍落在 {', '.join(str(a) for a in (audio.get('accent_times') or [seg['start_s']])[:6])}s 附近。
【动作时间轴】在上述时间区间内按均匀节拍完成镜头的核心动作（见 grid_keyframes/shot_{seg['shot']:02d}_grid.png 坐标锚点）。
【声音】显式写出环境底噪与拟音；纯节拍稳住动作；原曲进后期替换。
【负面】禁止换脸、多手指、肢体穿模、突然切镜、慢动作、文字、字幕、水印、Logo。
"""
        (prompts_dir / f"{seg['seg']}_shot{seg['shot']:02d}.txt").write_text(body, encoding="utf-8")
    concat = pack / "concat_segments.sh"
    concat.write_text(r"""#!/usr/bin/env bash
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
""", encoding="utf-8")
    concat.chmod(0o755)
    return [str(p.relative_to(pack)) for p in sorted(prompts_dir.glob("*.txt"))]


def main() -> int:
    ap = argparse.ArgumentParser(description="参考视频机器取证")
    ap.add_argument("input")
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--scdet-threshold", type=float, default=10.0)
    args = ap.parse_args()

    src = Path(args.input).expanduser().resolve()
    if not src.exists():
        print(json.dumps({"ok": False, "error": f"input not found: {src}"}, ensure_ascii=False))
        return 2
    pack = Path(args.out_dir).expanduser()
    if not pack.is_absolute():
        pack = (Path.cwd() / pack).resolve()
    pack.mkdir(parents=True, exist_ok=True)
    t0 = time.time()

    media = probe_media(src)
    duration = media["duration_s"]

    # 接触表：2fps + tile 4x3（单图上限覆盖前 6s；长片另存多页由 ffmpeg 自动编号则取首张拼接）
    sheet = pack / "contact_sheet.png"
    run([FFMPEG, "-y", "-v", "error", "-i", str(src), "-vf", "fps=2,scale=320:-1,tile=4x3:margin=4:padding=4",
         "-frames:v", "1", str(sheet)])

    cuts, cut_method = detect_cuts(src, duration)
    bounds = [0.0] + [c for c in cuts if 0 < c < duration] + [duration]
    shots = [(round(bounds[i], 3), round(bounds[i + 1], 3)) for i in range(len(bounds) - 1)]
    strengths = motion_strengths(src, shots, media["fps"] or 30)
    med = statistics.median(strengths) if strengths else 0.0
    shots_info = []
    grid_dir = pack / "grid_keyframes"
    grid_dir.mkdir(exist_ok=True)
    for i, ((s0, s1), strength) in enumerate(zip(shots, strengths), start=1):
        tier = "micro_motion" if strength <= max(med * 1.6, 1.2) else "high_action"
        mid = (s0 + s1) / 2
        raw = grid_dir / f"shot_{i:02d}_raw.png"
        grid = grid_dir / f"shot_{i:02d}_grid.png"
        run([FFMPEG, "-y", "-v", "error", "-ss", f"{mid:.3f}", "-i", str(src), "-frames:v", "1", "-q:v", "2", str(raw)])
        if raw.exists():
            draw_grid(raw, grid)
        shots_info.append({
            "shot": i, "start_s": s0, "end_s": s1, "duration_s": round(s1 - s0, 3),
            "motion_strength": strength, "tier": tier,
            "grid_frame": str(grid.relative_to(pack)) if grid.exists() else None,
        })

    audio = analyze_audio(src, pack)
    prompt_files = build_prompts(media, shots_info, audio, pack)

    report = {
        "input": str(src),
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "media": media,
        "cut_method": cut_method,
        "cuts_s": cuts,
        "shots": shots_info,
        "audio": audio,
        "prompts": prompt_files,
        "contact_sheet": "contact_sheet.png" if sheet.exists() else None,
        "elapsed_s": round(time.time() - t0, 2),
        "note": "仅本地取证与提示词生成；无付费生成视频账号时不调用云端生成模型。",
    }
    (pack / "forensics.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"ok": True, "pack": str(pack), "media": media, "shots": len(shots_info),
                      "cuts_s": cuts, "tiers": [s["tier"] for s in shots_info],
                      "bpm": audio.get("bpm"), "prompts": prompt_files}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
