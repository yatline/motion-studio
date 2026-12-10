#!/usr/bin/env node
// 把取证包 forensics.json 组装成 T7 manifest（shots/节拍/grid 图路径相对项目根，Remotion staticFile 引用）。
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packDir = path.join(ROOT, 'samples/reference_pack');
const f = JSON.parse(readFileSync(path.join(packDir, 'forensics.json'), 'utf8'));

const shots = f.shots.map((s) => ({
  shot: s.shot,
  start_s: s.start_s,
  end_s: s.end_s,
  tier: s.tier,
  motion_strength: s.motion_strength,
  gridImage: path.join('reference_pack', s.grid_frame).split(path.sep).join('/'),
}));
const promptLinesOf = (rel) => readFileSync(path.join(packDir, rel), 'utf8').split('\n').filter((l) => l.trim()).slice(0, 5);
const promptLines = promptLinesOf(f.prompts[0]);
const promptByShot = {};
for (const s of f.shots) {
  const rel = (f.prompts ?? []).find((p) => p.includes(`shot${String(s.shot).padStart(2, '0')}`));
  if (rel) promptByShot[String(s.shot)] = promptLinesOf(rel);
}

const manifest = {
  schemaVersion: 1,
  meta: {
    title: '机器取证 · 分镜拆解 T7',
    aspect: '16:9',
    width: 1280,
    height: 720,
    fps: 30,
    theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
    motionPreset: 'premium',
  },
  audio: {
    source: { kind: 'synth', synthPattern: 'drums' },
    bpm: f.audio.bpm ?? 110,
    beat_times: f.audio.beat_times ?? [],
    accent_times: f.audio.accent_times ?? [],
    subtitles: [],
    target_lufs: -14,
    fade_in_s: 0.15,
    fade_out_s: 0.3,
  },
  scenes: [
    {
      id: 'main',
      engine: 'remotion-t7',
      duration_s: 6,
      transition: { type: 'cut' },
      camera: { type: 'static' },
      params: { variant: 'forensics' },
      content: {
        title: '机器取证 · 分镜拆解',
        shots,
        beat_times: f.audio.beat_times ?? [],
        accent_times: f.audio.accent_times ?? [],
        bpm: f.audio.bpm ?? null,
        mediaLine: `${f.media.width}x${f.media.height} · ${f.media.fps}fps · ${f.media.duration_s}s · ${f.media.video_codec}`,
        cutLine: `切镜点 ${(f.cuts_s ?? []).map((c) => `${c.toFixed(1)}s`).join(', ') || '—'}`,
        promptLines,
        promptByShot,
        footNote: '完整提示词包见 samples/reference_pack/prompts/（每镜一卡，≤10s 分段）；无生成账号时以提示词包交付。',
      },
    },
  ],
};

const outPath = path.join(ROOT, 'samples/manifests/t7_demo.json');
writeFileSync(outPath, JSON.stringify(manifest, null, 2), 'utf8');
console.log(`[t7-prepare] wrote ${outPath} shots=${shots.length} bpm=${f.audio.bpm} beats=${manifest.audio.beat_times.length}`);
