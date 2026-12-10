// 单帧探针：node scripts/probe_one.mjs <CompositionId> <frame> <out.png> [width height duration]
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [id, frameStr, out, wStr = '1280', hStr = '720', dStr = '180'] = process.argv.slice(2);
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/remotion/index.jsx'), outDir: path.join(ROOT, 'outputs/work/wp3-probe-bundle') });
const base = await selectComposition({ serveUrl, id, browserExecutable: '/usr/bin/google-chrome' });
await renderStill({
  serveUrl,
  composition: { ...base, width: Number(wStr), height: Number(hStr), fps: 30, durationInFrames: Number(dStr) },
  output: out,
  frame: Number(frameStr),
  browserExecutable: '/usr/bin/google-chrome',
  overwrite: true,
  logLevel: 'warn',
  onBrowserLog: (log) => console.log('[browser]', log.text?.slice(0, 300)),
});
console.log('done', out);
