"""Exercise the exported pack after moving it, using only the synthetic fixture."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from forensics_video import ROOT, build_prompts, probe_media


class ReferencePack(unittest.TestCase):
    def test_segment_manifest_and_merge(self):
        with tempfile.TemporaryDirectory() as directory:
            pack = Path(directory) / "moved reference pack"
            build_prompts({}, [], {}, pack)
            script = pack / "concat_segments.sh"
            self.assertEqual(script.read_bytes(), (ROOT / "samples/reference_pack/concat_segments.sh").read_bytes())
            missing = subprocess.run(["bash", script], capture_output=True)
            self.assertNotEqual(missing.returncode, 0)
            (pack / "segments").mkdir()
            fixture = ROOT / "samples/test_tone_2s.mp4"
            for name in ("seg_10.mp4", "seg_2.mp4"):
                shutil.copyfile(fixture, pack / "segments" / name)
            subprocess.run(["bash", script], check=True, timeout=60)
            self.assertEqual((pack / "filelist.txt").read_text().splitlines(), [
                "file 'segments/seg_2.mp4'",
                "file 'segments/seg_10.mp4'",
            ])
            result = probe_media(pack / "merged.mp4")
            self.assertAlmostEqual(result["duration_s"], 4, delta=0.15)


if __name__ == "__main__":
    unittest.main()
