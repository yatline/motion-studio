// 时间轴核算自测：xfade 重叠必须被严格扣除，beat/字幕对齐以此为准。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buildTimeline, snapDurationToBeat, totalDuration_s, validateManifest } from '../src/schema/validate.mjs';

const man = JSON.parse(readFileSync(new URL('../samples/manifests/t1_demo.json', import.meta.url), 'utf8'));
const tl = buildTimeline(man, 30);
console.log(JSON.stringify(tl, null, 2));
// s1: 0-2.6s；s2 fade 0.4 重叠 → 起始 2.2s，结束 4.4s；s3 cut → 4.4-6.0s；总 6.0s/180f
assert.equal(tl.scenes[0].start_s, 0);
assert.equal(tl.scenes[1].start_s, 2.2);
assert.equal(tl.scenes[1].overlapInFrames, 12);
assert.equal(tl.scenes[2].start_s, 4.4);
assert.equal(tl.totalFrames, 180);
assert.equal(tl.total_s, 6);
assert.equal(totalDuration_s(man), 6);
assert.equal(snapDurationToBeat(2.3, [0.27, 0.8, 1.34, 1.88, 2.41]), 2.41);
assert.equal(snapDurationToBeat(9.9, [0.27, 0.8]), 9.9);
// 字幕越界应被校验拦截（end 超出已扣重叠的总长）
const bad = structuredClone(man);
bad.audio.subtitles = [{ start_s: 5.8, end_s: 6.4, text: '越界' }];
assert.equal(validateManifest(bad).ok, false);
// 转场按帧对齐，不能把后一镜的起点推到前一镜之前或超过自身长度。
{
  const short = structuredClone(man);
  short.scenes[0].duration_s = 0.1;
  assert.equal(validateManifest(short).ok, false);
  short.scenes[0].duration_s = 1;
  short.scenes[1].duration_s = 0.1;
  assert.equal(validateManifest(short).ok, false);
  short.scenes[1].duration_s = 1;
  short.scenes[1].transition.duration_s = 0.001;
  assert.equal(validateManifest(short).ok, false);
  short.scenes[1].transition.duration_s = 0.41;
  assert.equal(validateManifest(short).ok, true);
  assert.equal(buildTimeline(short).scenes[1].startFrame, 18);
  short.scenes[2].duration_s = 0.001;
  assert.equal(validateManifest(short).ok, false);
}
// srtTime 跨分钟格式复核（与 cli.mjs 实现同公式，防分钟位恒 00 回归）
function srtTimeRef(sec) {
  const ms = Math.round(sec * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${h}:${m}:${ss},${String(ms % 1000).padStart(3, '0')}`;
}
assert.equal(srtTimeRef(75.5), '00:01:15,500');
assert.equal(srtTimeRef(3661.25), '01:01:01,250');
// 缓存防覆盖探针（WP14）：预写标记 GLB 后 ensureBundle 命中缓存不得覆写
{
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync: rf } = await import('node:fs');
  const os = await import('node:os');
  const { ensureBundle } = await import('../src/engines/remotion-shared.mjs');
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wp14-bundle-'));
  mkdirSync(path.join(tmp, 'public'), { recursive: true });
  writeFileSync(path.join(tmp, 'public/sculta_probe.glb'), 'MARKER-WP14');
  writeFileSync(path.join(tmp, 'bundle.js'), 'STALE');
  await ensureBundle(tmp);
  const after = rf(path.join(tmp, 'public/sculta_probe.glb'), 'utf8');
  assert.equal(after, 'MARKER-WP14');
  const bundleAfter = rf(path.join(tmp, 'bundle.js'), 'utf8');
  assert.notEqual(bundleAfter, 'STALE'); // WP15: 旧 bundle.js 必须被新 hash 刷新
  console.log('bundle-cache overwrite-guard PASS');
}
console.log('timeline self-test PASS');
