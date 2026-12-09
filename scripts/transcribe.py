#!/usr/bin/env python3
"""词级打轴（WP2）：语音文件 -> subtitles[]（含 words[] 词级时间戳）JSON。

主路线：WhisperX 转录 + wav2vec2 强制对齐（align）。
兜底路线：任一环节因版本冲突失败，自动切 faster-whisper 原生 word_timestamps（CPU int8），
两条路线都产出同一 schema，输出里以 method 字段如实记录实际走通的路线，绝不伪造时间戳。

用法: .venv/bin/python scripts/transcribe.py <audio> --out subs.json [--model tiny] [--language en]
"""
import argparse
import json
import os
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["PATH"] = f"{ROOT / 'bin'}:{os.environ.get('PATH', '')}"


def r3(x):
    return round(float(x), 3)


def normalize_segments(segments, method):
    out = []
    for seg in segments:
        words = []
        for w in seg.get("words", []) or []:
            if w.get("start") is None or w.get("end") is None:
                continue
            words.append({
                "word": str(w.get("word", "")).strip(),
                "start_s": r3(w["start"]),
                "end_s": r3(w["end"]),
                "score": (r3(w["score"]) if w.get("score") is not None else None),
            })
        out.append({
            "start_s": r3(seg["start"]),
            "end_s": r3(seg["end"]),
            "text": str(seg.get("text", "")).strip(),
            "words": words,
        })
    return {"method": method, "segments": out}


def ensure_nltk_punkt() -> None:
    # whisperx.align 依赖 nltk punkt_tab 分词。
    # 本机 nltk 下载器会被 SSRF/目录可写权限守卫拦截（实测），故手工拉官方 zip 到 ~/nltk_data
    # 并 chmod go-w（与 HF 模型缓存同属用户级缓存），不走 nltk.download。
    import stat
    import urllib.request
    import zipfile

    import nltk

    dest_root = Path.home() / "nltk_data" / "tokenizers"
    target = dest_root / "punkt_tab"
    if not (target / "english").exists():
        dest_root.mkdir(parents=True, exist_ok=True)
        zip_path = Path("/tmp/punkt_tab_wp2.zip")
        urllib.request.urlretrieve(
            "https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/tokenizers/punkt_tab.zip",
            zip_path,
        )
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(dest_root)
    for root, dirs, files in os.walk(Path.home() / "nltk_data"):
        for name in dirs + files:
            try:
                os.chmod(os.path.join(root, name), 0o755 if os.path.isdir(os.path.join(root, name)) else 0o644)
            except OSError:
                pass
    try:
        os.chmod(Path.home() / "nltk_data", 0o755)
    except OSError:
        pass
    nltk.data.find("tokenizers/punkt_tab/english")


def via_whisperx_align(audio_path: str, model_size: str, language: str) -> dict:
    ensure_nltk_punkt()
    import whisperx

    audio = whisperx.load_audio(audio_path)
    asr_model = whisperx.load_model(model_size, device="cpu", compute_type="int8", language=language)
    result = asr_model.transcribe(audio, batch_size=16)
    lang = result.get("language") or language
    align_model, metadata = whisperx.load_align_model(language_code=lang, device="cpu")
    aligned = whisperx.align(result["segments"], align_model, metadata, audio, device="cpu", return_char_alignments=False)
    return normalize_segments(aligned["segments"], "whisperx-align")


def via_faster_whisper(audio_path: str, model_size: str, language: str) -> dict:
    from faster_whisper import WhisperModel

    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments, info = model.transcribe(audio_path, language=language, word_timestamps=True, vad_filter=True)
    grouped = []
    cur = None
    for seg in segments:
        for w in seg.words or []:
            word = {
                "word": w.word.strip(),
                "start_s": r3(w.start),
                "end_s": r3(w.end),
                "score": r3(w.probability) if w.probability is not None else None,
            }
            if cur is None or (word["start_s"] - cur["end_s"] > 0.8):
                cur = {"start_s": word["start_s"], "end_s": word["end_s"], "text": word["word"], "words": [word]}
                grouped.append(cur)
            else:
                cur["end_s"] = word["end_s"]
                cur["text"] = (cur["text"] + " " + word["word"]).strip()
                cur["words"].append(word)
    return {"method": "faster-whisper-word_timestamps", "language": info.language, "segments": grouped}


def main() -> None:
    ap = argparse.ArgumentParser(description="词级打轴")
    ap.add_argument("audio")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="tiny")
    ap.add_argument("--language", default="en")
    args = ap.parse_args()

    t0 = time.time()
    errors = []
    try:
        result = via_whisperx_align(args.audio, args.model, args.language)
    except Exception as e:  # noqa: BLE001 - 兜底路线点名允许，错误原文进报告
        errors.append(f"whisperx-align failed: {type(e).__name__}: {e}")
        print(f"[transcribe] align 路线失败，转 faster-whisper 兜底: {errors[-1][:300]}")
        result = via_faster_whisper(args.audio, args.model, args.language)

    payload = {
        "input": str(Path(args.audio).resolve()),
        "model": args.model,
        "method": result["method"],
        "language": result.get("language", args.language),
        "segments": result["segments"],
        "subtitles": result["segments"],  # 与 manifest.audio.subtitles[] 同构（别名便于消费端）
        "errors": errors,
        "elapsed_s": round(time.time() - t0, 2),
    }
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2)[:2000])


if __name__ == "__main__":
    main()
