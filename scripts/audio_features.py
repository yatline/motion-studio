#!/usr/bin/env python3
"""音频特征提取（WP2）：librosa 提取 bpm / beat_times[] / accent_times[]，供 Node 编排与卡点吸附。

用法: .venv/bin/python scripts/audio_features.py <audio> [--out features.json] [--start-bpm 112]
输出 JSON: {input, duration_s, bpm, beat_times[], accent_times[], elapsed_s}
分镜时长吸附到节拍网格的逻辑在 JS 侧 src/schema/validate.mjs:snapDurationToBeat。
"""
import argparse
import json
import os
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["PATH"] = f"{ROOT / 'bin'}:{os.environ.get('PATH', '')}"  # audioread 解 mp3 用本仓 ffmpeg


def main() -> None:
    ap = argparse.ArgumentParser(description="librosa 音频特征提取")
    ap.add_argument("audio")
    ap.add_argument("--out", default=None)
    ap.add_argument("--start-bpm", type=float, default=120.0)
    args = ap.parse_args()

    import librosa
    import numpy as np

    t0 = time.time()
    y, sr = librosa.load(args.audio, sr=22050, mono=True)
    duration = float(librosa.get_duration(y=y, sr=sr))
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, start_bpm=args.start_bpm, units="time")
    bpm = float(np.atleast_1d(tempo)[0])

    onset_env = librosa.onset.onset_strength(y=y, sr=sr)
    onset_frames = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, units="frames", backtrack=False)
    accent_times: list[float] = []
    if len(onset_frames):
        values = onset_env[onset_frames]
        thr = float(np.percentile(values, 60))
        accent_times = [round(float(librosa.frames_to_time(int(f), sr=sr)), 3) for f, v in zip(onset_frames, values) if v >= thr]

    result = {
        "input": str(Path(args.audio).resolve()),
        "duration_s": round(duration, 3),
        "bpm": round(bpm, 2),
        "beat_times": [round(float(b), 3) for b in np.atleast_1d(beat_frames)],
        "accent_times": accent_times,
        "elapsed_s": round(time.time() - t0, 2),
        "librosa_version": librosa.__version__,
    }
    if args.out:
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
