// 时间轴核算自测：xfade 重叠必须被严格扣除，beat/字幕对齐以此为准。
import { readFileSync } from 'node:fs';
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
console.log('timeline self-test PASS');
