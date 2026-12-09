#!/usr/bin/env python3
"""WP0 许可证探针：对 20 个清单仓库调用 GitHub API license 端点，输出 SPDX/缺失情况。"""
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs" / "probes" / "github-licenses.json"

REPOS = [
    (1, "lottiefiles/motion-design-skill"),
    (2, "motiondivision/motion"),
    (3, "remotion-dev/skills"),
    (4, "lucasmarkes/hairline"),
    (5, "wheresryan22/anatomy"),
    (6, "annnguyentt/anatomy-reveal-skill"),
    (7, "blender/blender"),
    (8, "mrdoob/three.js"),
    (9, "pmndrs/react-three-rapier"),
    (10, "pmndrs/react-postprocessing"),
    (11, "Alchemist0823/three.quarks"),
    (12, "cocopon/tweakpane"),
    (13, "greensock/GSAP"),
    (14, "remotion-dev/remotion"),
    (15, "ManimCommunity/manim"),
    (16, "airbnb/lottie-web"),
    (17, "WordPress/openverse"),
    (18, "librosa/librosa"),
    (19, "m-bain/whisperX"),
    (20, "FFmpeg/FFmpeg"),
]


def fetch(repo: str) -> dict:
    req = urllib.request.Request(
        f"https://api.github.com/repos/{repo}/license",
        headers={"User-Agent": "motion-studio-wp0-probe", "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            d = json.load(r)
        lic = d.get("license") or {}
        return {"status": "ok", "spdx": lic.get("spdx_id"), "name": lic.get("name"), "path": d.get("path")}
    except urllib.error.HTTPError as e:
        return {"status": f"http-{e.code}", "spdx": None, "name": None, "path": None}
    except Exception as e:  # noqa: BLE001
        return {"status": f"error:{type(e).__name__}", "spdx": None, "name": str(e)[:120], "path": None}


results = []
for num, repo in REPOS:
    info = fetch(repo)
    entry = {"num": num, "repo": repo, **info}
    results.append(entry)
    print(f"{num:02d} {repo:<45} {info['status']:<10} spdx={info['spdx']} path={info['path']}")
    time.sleep(0.3)

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({"generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"written {OUT}")
