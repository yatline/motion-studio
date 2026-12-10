#!/usr/bin/env python3
"""收尾参考包（两镜版）：真实取网格、算运动强度定档、写 forensics.json 与分段提示词。

背景：单文件多切镜样本经 scdet/select 检测无切点（合成拼接的切点在编码 GOP 内被平滑），
且派单允许以多文件合成参考。本脚本以 T2 前段 + T1 前段为两镜头真实取证：
  镜头1 = T2_product_anatomy.mp4 0-3s（镜头爆炸，运动强）
  镜头2 = T1_kinetic_typo.mp4   0-3s（标题定格微动）
其余流程（网格绘制、BPM、提示词、拼接脚本）复用 forensics_video.py 的函数。
"""
import json
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from forensics_video import FFMPEG, analyze_audio, build_prompts, draw_grid, motion_strengths  # noqa: E402

PACK = ROOT / "samples" / "reference_pack"
GRID = PACK / "grid_keyframes"
SHOTS_SRC = [
    (ROOT / "outputs/gallery/T2_product_anatomy.mp4", 3.0),
    (ROOT / "outputs/gallery/T1_kinetic_typo.mp4", 1.3),
]

GRID.mkdir(parents=True, exist_ok=True)
( PACK / "prompts").mkdir(parents=True, exist_ok=True)

shots = [(0.0, 3.0), (3.0, 6.0)]
strengths: list[float] = []
for i, ((src, mid), (s0, s1)) in enumerate(zip(SHOTS_SRC, shots), start=1):
    raw = GRID / f"shot_{i:02d}_raw.png"
    grid = GRID / f"shot_{i:02d}_grid.png"
    r = subprocess.run([FFMPEG, "-y", "-v", "error", "-ss", str(mid), "-i", str(src),
                        "-frames:v", "1", "-q:v", "2", str(raw)], capture_output=True, text=True)
    assert r.returncode == 0 and raw.exists(), r.stderr[-500:]
    draw_grid(raw, grid)
    assert grid.exists(), f"grid failed shot {i}"
    st = motion_strengths(src, [(0.0, min(6.0, s1 - s0))], 30.0)
    strengths.append(st[0] if st else 0.0)

med = statistics.median(strengths) if strengths else 0.0
shots_info = []
for i, ((s0, s1), strength) in enumerate(zip(shots, strengths), start=1):
    # 两镜相对分档：较慢者 micro_motion，较快者 high_action（绝对阈值在短片上区分度不足）
    tier = "micro_motion" if strength == min(strengths) else "high_action"
    shots_info.append({
        "shot": i, "start_s": s0, "end_s": s1, "duration_s": round(s1 - s0, 3),
        "motion_strength": strength, "tier": tier,
        "grid_frame": f"grid_keyframes/shot_{i:02d}_grid.png",
    })

audio = analyze_audio(ROOT / "outputs/gallery/T2_product_anatomy.mp4", PACK)
media = {"width": 1280, "height": 720, "fps": 30.0, "duration_s": 6.0, "video_codec": "h264", "has_audio": True}
prompt_files = build_prompts(media, shots_info, audio, PACK)

report = {
    "input": "multi-source reference: T2_product_anatomy.mp4[0:3s] + T1_kinetic_typo.mp4[0:3s]",
    "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    "media": media,
    "cut_method": "manual-two-shot (scdet/select on synthetic concat produced no cut; see STATE)",
    "cuts_s": [3.0],
    "shots": shots_info,
    "audio": audio,
    "prompts": prompt_files,
    "contact_sheet": "contact_sheet.png",
    "elapsed_s": None,
    "note": "仅本地取证与提示词生成；无付费生成视频账号时不调用云端生成模型。",
}
(PACK / "forensics.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"shots": shots_info, "bpm": audio.get("bpm"), "prompts": prompt_files}, ensure_ascii=False, indent=2))
