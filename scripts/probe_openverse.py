#!/usr/bin/env python3
"""WP0 Openverse 探针：免 Key 公开音频检索连通性（匿名限流档）。"""
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs" / "probes" / "openverse-probe.json"

q = urllib.parse.urlencode({"q": "ocean waves", "page_size": 2, "fields": "title,license,url,creator"})
url = f"https://api.openverse.org/v1/audio/?{q}"
req = urllib.request.Request(url, headers={"User-Agent": "motion-studio-wp0-probe/0.1"})
t0 = time.time()
with urllib.request.urlopen(req, timeout=30) as r:
    data = json.load(r)
elapsed = time.time() - t0
result = {
    "url": url,
    "elapsed_s": round(elapsed, 2),
    "result_count": data.get("result_count"),
    "results": [{k: it.get(k) for k in ("title", "license", "url", "creator")} for it in data.get("results", [])[:2]],
    "pass": data.get("result_count", 0) > 0,
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False, indent=2))
