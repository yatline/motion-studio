#!/usr/bin/env node
// 组装 T6 manifest：词级字幕(samples/subtitles_t6.json) + Openverse 合规 BGM + librosa 节拍网格。
// BGM 起点选在第一个 >=8s 的节拍处（环境钢琴前段稀疏），beat_times 平移到成片时间轴。
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveOpenverseBgm } from '../src/audio/openverse.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DURATION_S = 8;

const subs = JSON.parse(readFileSync(path.join(ROOT, 'samples/subtitles_t6.json'), 'utf8'));
const words = subs.segments.flatMap((s) => s.words);

const bgm = await resolveOpenverseBgm({ query: 'calm ambient piano', fallbackPattern: 'drums-chords' });
let beatTimes = [];
let accents = [];
let bpm = 92;
let bgmOffset = 0;
if (bgm.file) {
  const featPath = path.join(ROOT, 'outputs/probes/audio-features-bgm.json');
  const py = path.join(ROOT, '.venv/bin/python');
  const r = spawnSync(py, [path.join(ROOT, 'scripts/audio_features.py'), bgm.file, '--out', featPath], { encoding: 'utf8', env: { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH}` } });
  if (r.status !== 0) throw new Error(`audio_features 失败: ${(r.stderr ?? '').slice(-800)}`);
  const feat = JSON.parse(readFileSync(featPath, 'utf8'));
  bpm = feat.bpm;
  const firstDenseBeat = feat.beat_times.find((t) => t >= 8);
  bgmOffset = firstDenseBeat ? Math.round((firstDenseBeat - 0.3) * 1000) / 1000 : 0;
  beatTimes = feat.beat_times.filter((t) => t >= bgmOffset && t < bgmOffset + DURATION_S).map((t) => Math.round((t - bgmOffset) * 1000) / 1000);
  accents = feat.accent_times.filter((t) => t >= bgmOffset && t < bgmOffset + DURATION_S).map((t) => Math.round((t - bgmOffset) * 1000) / 1000);
  console.log(`[t6-prepare] bgm features bpm=${bpm} offset=${bgmOffset}s beatsInClip=${beatTimes.length}`);
} else {
  const spb = 60 / bpm;
  beatTimes = Array.from({ length: Math.floor(DURATION_S / spb) }, (_, i) => Math.round((spb / 2 + i * spb) * 1000) / 1000);
  console.warn('[t6-prepare] BGM 回退合成节拍网格');
}

const creditText = bgm.track ? `BGM · ${bgm.track.title} — ${bgm.track.creator} · CC ${bgm.track.license.toUpperCase()}` : '';
const manifest = {
  schemaVersion: 1,
  meta: {
    title: '就职演讲节选 · T6 竖屏卡点字幕',
    aspect: '9:16',
    width: 1080,
    height: 1920,
    fps: 30,
    theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
    motionPreset: 'premium',
  },
  audio: {
    source: { kind: bgm.file ? 'openverse' : 'synth', query: 'calm ambient piano', synthPattern: 'drums-chords', start_offset_s: bgmOffset },
    voice: { kind: 'file', path: '../audio/jfk_8s.wav' },
    bpm,
    beat_times: beatTimes,
    subtitles: subs.segments,
    burn_in: false,
    target_lufs: -14,
    fade_in_s: 0.2,
    fade_out_s: 0.4,
  },
  scenes: [
    {
      id: 'main',
      engine: 'remotion-t6',
      duration_s: DURATION_S,
      transition: { type: 'cut' },
      camera: { type: 'static' },
      params: { variant: 'captions' },
      content: {
        topicKicker: 'JFK · INAUGURAL ADDRESS',
        topicTitle: 'Ask not what your\ncountry can do for you.',
        topicSub: '就职演讲 · 节选',
        words,
        segments: subs.segments,
        beat_times: beatTimes,
        accent_times: accents,
        creditText,
        captionsFallback: 'And so my fellow Americans…',
      },
    },
  ],
};

const outPath = path.join(ROOT, 'samples/manifests/t6_demo.json');
writeFileSync(outPath, JSON.stringify(manifest, null, 2), 'utf8');
console.log(`[t6-prepare] wrote ${outPath} bpm=${bpm} beats=${beatTimes.length} accents=${accents.length} bgmKind=${bgm.file ? 'openverse' : 'synth-fallback'}`);
if (bgm.track) console.log(`[t6-prepare] bgm track: ${bgm.track.title} / ${bgm.track.creator} / ${bgm.track.license}`);
