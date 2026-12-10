#!/usr/bin/env node
// WP7 全画廊总验收：缺片串行补渲 → 8 片逐一 verify_video.py → 串联 3 套子测试 → 汇总报告。
// 串行执行（重渲染任务逐条），退出码 0 仅当全部 ALL PASS。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPORT_PATH = path.join(ROOT, 'outputs/evidence/WP7_final_gallery_audit.json');

const GALLERY = [
  { template: 'T1', file: 'T1_kinetic_typo.mp4', manifest: 't1_demo.json', w: 1280, h: 720, dur: 6, evidence: 'T1_kinetic_typo' },
  { template: 'T2', file: 'T2_product_anatomy.mp4', manifest: 't2_demo.json', w: 1280, h: 720, dur: 6, evidence: 'T2_product_anatomy' },
  { template: 'T3', file: 'T3_3d_physics_fx.mp4', manifest: 't3_demo.json', w: 1280, h: 720, dur: 5, evidence: 'T3_3d_physics_fx' },
  { template: 'T4', file: 'T4_manim_math.mp4', manifest: 't4_demo.json', w: 1280, h: 720, dur: 6, evidence: 'T4_manim_math' },
  { template: 'T5', file: 'T5_svg_hairline.mp4', manifest: 't5_demo.json', w: 1280, h: 720, dur: 5, evidence: 'T5_svg_hairline' },
  { template: 'T6', file: 'T6_talking_head_captions.mp4', manifest: 't6_demo.json', w: 1080, h: 1920, dur: 8, evidence: 'T6_talking_head_captions' },
  { template: 'T7', file: 'T7_reference_forensics.mp4', manifest: 't7_demo.json', w: 1280, h: 720, dur: 6, evidence: 'T7_reference_forensics' },
  { template: 'T8', file: 'T8_gsap_lottie.mp4', manifest: 't8_demo.json', w: 1280, h: 720, dur: 5, evidence: 'T8_gsap_lottie' },
  { template: 'T9', file: 'T9_sculta_cad.mp4', manifest: 't9_demo.json', w: 1280, h: 720, dur: 6, evidence: 'T9_sculta_cad' },
  { template: 'T10', file: 'T10_blender_native.mp4', manifest: 't10_demo.json', w: 1280, h: 720, dur: 5, evidence: 'T10_blender_native' },
];

function run(cmd, args, opts = {}) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: opts.timeout ?? 900000,
    env: { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH ?? ''}` },
  });
  return { code: r.status ?? -1, ms: Date.now() - t0, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const started = Date.now();
const audit = {
  generated_at: new Date().toISOString(),
  root: ROOT,
  gallery: [],
  suites: {},
  all_pass: false,
};

// 1) 补渲缺片（串行）
for (const g of GALLERY) {
  const mp4 = path.join(ROOT, 'outputs/gallery', g.file);
  if (!existsSync(mp4)) {
    console.log(`[gallery] missing ${g.file} -> serial re-render`);
    const res = run(process.execPath, ['src/cli.mjs', 'render', path.join('samples/manifests', g.manifest), '--out', path.join('outputs/gallery', g.file)]);
    console.log(`[gallery] re-render ${g.template} exit=${res.code} ${(res.ms / 1000).toFixed(1)}s`);
    if (res.code !== 0) console.log((res.stderr + res.stdout).slice(-1200));
    g.rerendered = res.code === 0;
  } else {
    g.rerendered = false;
  }
}

// 2) 逐片验收（期望规格 + 音轨）
for (const g of GALLERY) {
  const mp4 = path.join(ROOT, 'outputs/gallery', g.file);
  const evidenceDir = path.join(ROOT, 'outputs/evidence', g.evidence);
  const res = run('python3', [
    'scripts/verify_video.py', mp4,
    '--expected-width', String(g.w),
    '--expected-height', String(g.h),
    '--expected-duration', String(g.dur),
    '--duration-tolerance', '0.35',
    '--expect-audio',
    '--evidence-dir', evidenceDir,
  ], { timeout: 300000 });
  let report = null;
  try { report = JSON.parse(readFileSync(path.join(evidenceDir, 'report.json'), 'utf8')); } catch { /* ignore */ }
  const entry = {
    template: g.template,
    file: g.file,
    rerendered: g.rerendered === true,
    evidence_dir: path.relative(ROOT, evidenceDir),
    verify_exit: res.code,
    ok: report?.ok === true && res.code === 0,
    duration_s: report?.duration_s ?? null,
    pix_fmt: report?.video_stream?.pix_fmt ?? null,
    loudness: report?.loudness ?? null,
    max_adjacent_frame_diff: report?.max_adjacent_frame_diff ?? null,
    checks_passed: report?.checks?.filter((c) => c.pass).length ?? 0,
    checks_total: report?.checks?.length ?? 0,
  };
  audit.gallery.push(entry);
  console.log(`[gallery] ${g.template} ok=${entry.ok} dur=${entry.duration_s}s pix=${entry.pix_fmt} checks=${entry.checks_passed}/${entry.checks_total} mindiff=${entry.max_adjacent_frame_diff}`);
}

// 3) 子测试串联
const suites = [
  { name: 'timeline', cmd: process.execPath, args: ['scripts/test_timeline.mjs'] },
  { name: 'blender-gate', cmd: process.execPath, args: ['scripts/test_blender_gate.mjs'] },
  { name: 'workbench-ui', cmd: process.execPath, args: ['scripts/verify_workbench_ui.mjs'] },
];
for (const s of suites) {
  console.log(`[suite] ${s.name} …`);
  const res = run(s.cmd, s.args);
  audit.suites[s.name] = {
    exit: res.code,
    ms: res.ms,
    tail: (res.stdout + res.stderr).trim().split(/\r?\n/).slice(-3).join(' | ').slice(0, 500),
  };
  console.log(`[suite] ${s.name} exit=${res.code} (${(res.ms / 1000).toFixed(1)}s)`);
}

audit.all_pass = audit.gallery.every((g) => g.ok) && Object.values(audit.suites).every((s) => s.exit === 0);
audit.elapsed_s = Math.round((Date.now() - started) / 100) / 10;
mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
writeFileSync(REPORT_PATH, JSON.stringify(audit, null, 2), 'utf8');
console.log(`\n[verify-all] ALL PASS=${audit.all_pass} gallery=${audit.gallery.filter((g) => g.ok).length}/10 elapsed=${audit.elapsed_s}s report=${REPORT_PATH}`);
process.exit(audit.all_pass ? 0 : 1);
