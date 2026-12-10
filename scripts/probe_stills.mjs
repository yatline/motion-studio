// WP3 探针：bundle 一次，渲染各引擎关键帧 still 并目检（正式渲染前拦错）。
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/remotion/index.jsx'), outDir: path.join(ROOT, 'outputs/work/wp3-probe-bundle') });
const chrome = '/usr/bin/google-chrome';
mkdirSync('/tmp/wp3probe', { recursive: true });

const shots = [
  ['T2Scene', 30, 1280, 720, 180, '/tmp/wp3probe/t2_f30.png'],
  ['T2Scene', 120, 1280, 720, 180, '/tmp/wp3probe/t2_f120.png'],
  ['T3Scene', 60, 1280, 720, 150, '/tmp/wp3probe/t3_f60.png'],
  ['T3Scene', 140, 1280, 720, 150, '/tmp/wp3probe/t3_f140.png'],
  ['T5Scene', 40, 1280, 720, 150, '/tmp/wp3probe/t5_f40.png'],
  ['T5Scene', 140, 1280, 720, 150, '/tmp/wp3probe/t5_f140.png'],
  ['T8Scene', 45, 1280, 720, 150, '/tmp/wp3probe/t8_f45.png'],
  ['T8Scene', 125, 1280, 720, 150, '/tmp/wp3probe/t8_f125.png'],
];

for (const [id, frame, width, height, dur, out] of shots) {
  const t0 = Date.now();
  const base = await selectComposition({ serveUrl, id, browserExecutable: chrome });
  await renderStill({
    serveUrl,
    composition: { ...base, width, height, fps: 30, durationInFrames: dur },
    output: out,
    frame,
    browserExecutable: chrome,
    overwrite: true,
    logLevel: 'warn',
  });
  console.log(`still ${id} f${frame} -> ${out} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
