#!/usr/bin/env python3
"""客观视频验收器：ffprobe 规格核查 + 全片解码 + 音轨响度 + 均匀抽取关键帧 + JSON 报告。

用法:
  python3 scripts/verify_video.py <video.mp4> \
      [--expected-width 1080] [--expected-height 1920] \
      [--expected-duration 6.0] [--duration-tolerance 0.6] \
      [--expect-audio | --no-audio] \
      [--evidence-dir outputs/evidence/<name>] [--frames 4]

ffmpeg/ffprobe 解析顺序: 项目根 ./bin -> PATH。
退出码 0 = 全部硬检查通过；1 = 有硬检查失败；2 = 工具本身不可用/输入不存在。
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def find_tool(name: str) -> str | None:
    local = PROJECT_ROOT / "bin" / name
    if local.exists():
        return str(local)
    return shutil.which(name)


def run(cmd: list[str], timeout: int = 300) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def frame_gray_stats(ffmpeg: str, png: str, width: int = 160) -> tuple[float, float]:
    """把 PNG 缩成小灰度图经管道读回，返回 (mean, pstdev)。纯标准库，无 PIL 依赖。"""
    import statistics

    proc = subprocess.run(
        [ffmpeg, "-v", "error", "-i", png, "-vf", f"scale={width}:-2,format=gray", "-f", "rawvideo", "-"],
        capture_output=True, timeout=60,
    )
    data = proc.stdout
    if proc.returncode != 0 or not data:
        return (-1.0, -1.0)
    mean = sum(data) / len(data)
    var = statistics.pvariance(data)
    return (mean, var ** 0.5)


def mean_abs_diff(a: bytes, b: bytes) -> float:
    if not a or len(a) != len(b):
        return 0.0
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a)


def frame_gray_bytes(ffmpeg: str, png: str, width: int = 160) -> bytes:
    proc = subprocess.run(
        [ffmpeg, "-v", "error", "-i", png, "-vf", f"scale={width}:-2,format=gray", "-f", "rawvideo", "-"],
        capture_output=True, timeout=60,
    )
    return proc.stdout or b""


def parse_fraction(value: str | None) -> float | None:
    if not value:
        return None
    if "/" in value:
        num, _, den = value.partition("/")
        try:
            den_f = float(den)
            return float(num) / den_f if den_f else None
        except ValueError:
            return None
    try:
        return float(value)
    except ValueError:
        return None


def main() -> int:
    ap = argparse.ArgumentParser(description="客观视频验收器")
    ap.add_argument("video", help="待验收的 MP4 路径")
    ap.add_argument("--expected-width", type=int, default=None)
    ap.add_argument("--expected-height", type=int, default=None)
    ap.add_argument("--expected-duration", type=float, default=None)
    ap.add_argument("--duration-tolerance", type=float, default=0.6)
    ap.add_argument("--expect-audio", action="store_true", help="要求必须有音轨(默认:不强制)")
    ap.add_argument("--no-audio", action="store_true", help="要求必须无音轨")
    ap.add_argument("--evidence-dir", default=None, help="关键帧与报告输出目录")
    ap.add_argument("--frames", type=int, default=4)
    ap.add_argument("--allow-static", action="store_true",
                    help="豁免 frames_have_motion 硬检查(静态画面合法时显式使用)")
    ap.add_argument("--blank-stddev-threshold", type=float, default=3.0,
                    help="关键帧灰度标准差下限(低于此值判全黑/纯色崩帧),默认 3.0")
    ap.add_argument("--motion-threshold", type=float, default=1.0,
                    help="相邻关键帧平均绝对像素差下限(灰度级),默认 1.0")
    args = ap.parse_args()

    video = Path(args.video).expanduser().resolve()
    ffmpeg = find_tool("ffmpeg")
    ffprobe = find_tool("ffprobe")
    if not ffmpeg or not ffprobe:
        print(json.dumps({"ok": False, "error": "ffmpeg/ffprobe not found (./bin or PATH)"}, ensure_ascii=False, indent=2))
        return 2
    if not video.exists():
        print(json.dumps({"ok": False, "error": f"video not found: {video}"}, ensure_ascii=False, indent=2))
        return 2

    evidence_dir = Path(args.evidence_dir).expanduser() if args.evidence_dir else PROJECT_ROOT / "outputs" / "evidence" / video.stem
    if not evidence_dir.is_absolute():
        evidence_dir = (Path.cwd() / evidence_dir).resolve()
    evidence_dir.mkdir(parents=True, exist_ok=True)

    checks: list[dict] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        checks.append({"name": name, "pass": bool(ok), "detail": detail})

    # 1) ffprobe 规格
    probe = run([ffprobe, "-v", "error", "-show_format", "-show_streams", "-of", "json", str(video)])
    if probe.returncode != 0:
        print(json.dumps({"ok": False, "error": "ffprobe failed", "stderr": probe.stderr[-1000:]}, ensure_ascii=False, indent=2))
        return 1
    data = json.loads(probe.stdout)
    streams = data.get("streams", [])
    vst = next((s for s in streams if s.get("codec_type") == "video"), None)
    ast = next((s for s in streams if s.get("codec_type") == "audio"), None)
    fmt = data.get("format", {})
    duration = float(fmt.get("duration", 0) or 0)
    fps = parse_fraction(vst.get("avg_frame_rate") or vst.get("r_frame_rate")) if vst else None

    check("has_video_stream", vst is not None)
    if vst:
        if args.expected_width:
            check("width", vst.get("width") == args.expected_width, f"actual={vst.get('width')} expected={args.expected_width}")
        if args.expected_height:
            check("height", vst.get("height") == args.expected_height, f"actual={vst.get('height')} expected={args.expected_height}")
        check("fps_positive", bool(fps and fps > 0), f"fps={fps}")
    if args.expected_duration:
        check("duration", abs(duration - args.expected_duration) <= args.duration_tolerance,
              f"actual={duration:.3f}s expected={args.expected_duration}±{args.duration_tolerance}")
    if args.expect_audio:
        check("has_audio_stream", ast is not None)
    if args.no_audio:
        check("no_audio_stream", ast is None)

    # 2) 全片解码
    dec = run([ffmpeg, "-v", "error", "-i", str(video), "-f", "null", "-"])
    check("full_decode", dec.returncode == 0, (dec.stderr.strip().splitlines() or [""])[-1][:300])

    # 3) 音轨响度(volumedetect)
    loudness = None
    if ast:
        vol = run([ffmpeg, "-hide_banner", "-i", str(video), "-vn", "-af", "volumedetect", "-f", "null", "-"])
        m_mean = re.search(r"mean_volume:\s*(-?[\d.]+) dB", vol.stderr)
        m_max = re.search(r"max_volume:\s*(-?[\d.]+) dB", vol.stderr)
        loudness = {
            "mean_volume_db": float(m_mean.group(1)) if m_mean else None,
            "max_volume_db": float(m_max.group(1)) if m_max else None,
        }
        check("loudness_parsed", loudness["mean_volume_db"] is not None, json.dumps(loudness))
        check("loudness_not_silent", loudness["mean_volume_db"] is not None and loudness["mean_volume_db"] > -60,
              f"mean={loudness['mean_volume_db']}dB")

    # 4) 均匀抽取关键帧
    frames: list[str] = []
    if vst and duration > 0 and args.frames > 0:
        for i in range(args.frames):
            ts = duration * (i + 0.5) / args.frames
            out = evidence_dir / f"frame_{i+1:02d}_t{ts:.2f}s.png"
            fr = run([ffmpeg, "-y", "-v", "error", "-ss", f"{ts:.3f}", "-i", str(video), "-frames:v", "1", "-q:v", "2", str(out)])
            if fr.returncode == 0 and out.exists():
                frames.append(str(out))
        check("frames_extracted", len(frames) == args.frames, f"{len(frames)}/{args.frames}")

    # 5) 黑屏/纯色崩帧与静止死帧检测(WP1 加固,整段默认硬检查)
    frame_stats: list[dict] = []
    max_pair_diff = None
    if frames:
        gray_frames: list[bytes] = []
        for fr_path in frames:
            mean, std = frame_gray_stats(ffmpeg, fr_path)
            frame_stats.append({"frame": fr_path, "mean": round(mean, 2), "stddev": round(std, 2)})
            gray_frames.append(frame_gray_bytes(ffmpeg, fr_path))
        min_std = min(s["stddev"] for s in frame_stats) if frame_stats else -1.0
        check("frames_not_blank", min_std > args.blank_stddev_threshold,
              f"min_stddev={min_std:.2f} threshold={args.blank_stddev_threshold} (全黑/纯色帧 stddev≈0)")
        if len(gray_frames) >= 2:
            diffs = [mean_abs_diff(gray_frames[i], gray_frames[i + 1]) for i in range(len(gray_frames) - 1)]
            max_pair_diff = round(max(diffs) if diffs else 0.0, 3)
            if args.allow_static:
                check("frames_have_motion", True, f"allow-static 豁免; max_pair_diff={max_pair_diff} diffs={[round(d,2) for d in diffs]}")
            else:
                check("frames_have_motion", max_pair_diff > args.motion_threshold,
                      f"max_adjacent_diff={max_pair_diff} threshold={args.motion_threshold} diffs={[round(d,2) for d in diffs]}")
        elif args.allow_static:
            check("frames_have_motion", True, "allow-static 豁免(仅1帧)")
        else:
            check("frames_have_motion", False, "可用关键帧少于2张,无法判定运动")

    report = {
        "video": str(video),
        "ffmpeg": ffmpeg,
        "ffprobe": ffprobe,
        "video_stream": None if not vst else {
            "codec": vst.get("codec_name"), "width": vst.get("width"), "height": vst.get("height"),
            "fps": fps, "pix_fmt": vst.get("pix_fmt"),
        },
        "audio_stream": None if not ast else {"codec": ast.get("codec_name"), "sample_rate": ast.get("sample_rate"), "channels": ast.get("channels")},
        "duration_s": round(duration, 3),
        "size_bytes": video.stat().st_size,
        "loudness": loudness,
        "frames": frames,
        "frame_stats": frame_stats,
        "max_adjacent_frame_diff": max_pair_diff,
        "allow_static": bool(args.allow_static),
        "decode_stderr_tail": dec.stderr.strip()[-500:],
        "checks": checks,
        "ok": all(c["pass"] for c in checks),
    }
    report_path = evidence_dir / "report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    report["report_path"] = str(report_path)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
