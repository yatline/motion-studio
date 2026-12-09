#!/usr/bin/env python3
"""WP0 librosa 探针：合成 120 BPM 点击轨 -> librosa.beat.beat_track 估速实测。"""
import json
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import librosa

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs" / "probes" / "librosa-probe.json"
WAV = ROOT / "outputs" / "probes" / "click_120bpm_4s.wav"

sr = 22050
dur = 4.0
t = np.arange(int(sr * dur)) / sr
y = np.zeros_like(t)
for beat_t in np.arange(0.25, dur, 0.5):  # 120 BPM = 每 0.5s 一拍
    idx = (t >= beat_t) & (t < beat_t + 0.06)
    y[idx] += 0.8 * np.sin(2 * np.pi * 1000 * t[idx]) * np.exp(-60 * (t[idx] - beat_t))
WAV.parent.mkdir(parents=True, exist_ok=True)
sf.write(str(WAV), y.astype(np.float32), sr)

t0 = time.time()
tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units="time")
elapsed = time.time() - t0
tempo_val = float(np.atleast_1d(tempo)[0])
result = {
    "librosa_version": librosa.__version__,
    "input_wav": str(WAV),
    "expected_bpm": 120.0,
    "estimated_bpm": round(tempo_val, 2),
    "error_bpm": round(abs(tempo_val - 120.0), 2),
    "beats_s": [round(float(b), 3) for b in np.atleast_1d(beats)],
    "elapsed_s": round(elapsed, 2),
    "pass": abs(tempo_val - 120.0) <= 3.0,
}
OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False, indent=2))
