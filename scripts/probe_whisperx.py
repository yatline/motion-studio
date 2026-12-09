#!/usr/bin/env python3
"""WP0 WhisperX CPU int8 探针：tiny 模型转录官方 jfk 测试语音（en）。"""
import json
import os
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs" / "probes" / "whisperx-probe.json"
SAMPLE = ROOT / "outputs" / "probes" / "jfk.flac"
URL = "https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac"

if not SAMPLE.exists():
    SAMPLE.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(URL, SAMPLE)

os.environ.setdefault("PATH", f"{ROOT / 'bin'}:{os.environ.get('PATH', '')}")

import whisperx  # noqa: E402

t0 = time.time()
model = whisperx.load_model("tiny", device="cpu", compute_type="int8", language="en")
t_load = time.time() - t0

t1 = time.time()
audio = whisperx.load_audio(str(SAMPLE))
result = model.transcribe(audio, batch_size=16)
t_transcribe = time.time() - t1

text = " ".join(seg.get("text", "") for seg in result.get("segments", [])).strip()
result_data = {
    "whisperx_file": whisperx.__file__,
    "device": "cpu",
    "compute_type": "int8",
    "model": "tiny",
    "sample": str(SAMPLE),
    "sample_bytes": SAMPLE.stat().st_size,
    "load_s_incl_download": round(t_load, 2),
    "transcribe_s": round(t_transcribe, 2),
    "language": result.get("language"),
    "text": text,
    "pass": "fellow americans" in text.lower(),
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(result_data, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result_data, ensure_ascii=False, indent=2))
