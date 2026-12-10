#!/usr/bin/env node
// 生成 Sculta 教学零件资产（5 件，含真实布尔孔位/倒角/抽壳特征）：.sculta 源码 + .glb 落盘 samples/sculta/。
// 语义均为本仓自创设计讨论（非上游示例复刻）；坐标系 Z-up（mm），导出 glTF Y-up。
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSculta } from 'sculta-3d';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'samples/sculta');
mkdirSync(OUT, { recursive: true });

const PARTS = [
  {
    file: 'base_plate',
    code: `
units("mm")
base_plate = box(80, 56, 10, z0=0)
  | mat("anodized", color=(0.16,0.18,0.22), metallic=0.85, roughness=0.35)
  | bevel(all, 1.2)
  | cut(cyl(5.5, 14), at=[(-32,-20,5),(-32,20,5),(32,-20,5),(32,20,5)])
  | cut(cyl(11, 14), at=[(0,0,5)])
`,
  },
  {
    file: 'lens_barrel',
    code: `
units("mm")
lens_barrel = cyl(24, 46)
  | mat("barrel", color=(0.1,0.11,0.13), metallic=0.9, roughness=0.3)
  | bevel(top_rim, 1.6)
  | bevel(bottom_rim, 1.6)
  | cut(cyl(19, 52))
  | cut(cyl(9, 52))
`,
  },
  {
    file: 'spur_gear',
    code: `
units("mm")
spur_gear = gear(18, m=4, h=14, bore=9)
  | mat("brass", color=(0.72,0.55,0.2), metallic=0.95, roughness=0.28)
  | bevel(top_rim, 0.8)
  | cut(cyl(3.2, 20), at=[(22,0,7),(-22,0,7),(0,22,7),(0,-22,7)])
`,
  },
  {
    file: 'flange_hub',
    code: `
units("mm")
flange_hub = cyl(30, 12)
  | mat("steel", color=(0.55,0.68,0.85), metallic=0.9, roughness=0.25)
  | bevel(top_rim, 1.4)
  | cut(cyl(10, 18))
  | cut(cyl(4.2, 18), at=[(21*cos(2*pi*i/6), 21*sin(2*pi*i/6), 6) for i in range(6)])
`,
  },
  {
    file: 'bracket_shell',
    code: `
units("mm")
bracket_shell = box(64, 40, 8, z0=0)
  | mat("housing", color=(0.2,0.24,0.3), metallic=0.8, roughness=0.4)
  | bevel(all, 1.5)
  | cut(box(40, 22, 12), at=[(0,0,4)])
  | cut(cyl(6, 14), at=[(-24,-12,4),(-24,12,4),(24,-12,4),(24,12,4)])
`,
  },
];

const engine = await loadSculta();
const summary = [];
for (const part of PARTS) {
  const session = engine.createSession();
  const t0 = Date.now();
  const obs = session.eval(part.code, { strict: true });
  const glb = session.exportSceneBytes('glb');
  const preview = session.exportScenePngBytes(512, 'iso');
  const srcPath = path.join(OUT, `${part.file}.sculta`);
  const glbPath = path.join(OUT, `${part.file}.glb`);
  const pngPath = path.join(OUT, `${part.file}.preview.png`);
  writeFileSync(srcPath, part.code.trim() + '\n', 'utf8');
  writeFileSync(glbPath, glb);
  writeFileSync(pngPath, preview);
  const inv = session.invariants();
  const lint = session.lint();
  const entry = {
    file: part.file,
    ok: obs.ok,
    ms: Date.now() - t0,
    watertight: inv.watertight,
    non_manifold: inv.non_manifold_edges,
    genus: inv.genus,
    volume: Math.round(inv.signed_volume),
    size_mm: inv.size.map((v) => Math.round(v * 10) / 10),
    glb_bytes: glb.length,
    lint_clean: lint.clean,
  };
  summary.push(entry);
  console.log(`[sculta] ${part.file} ok=${entry.ok} WT=${entry.watertight} NM=${entry.non_manifold} g=${entry.genus} vol=${entry.volume} size=${entry.size_mm.join('x')} glb=${entry.glb_bytes}B lint=${entry.lint_clean}`);
  if (!entry.ok || !entry.watertight) process.exitCode = 1;
  session.free();
}
writeFileSync(path.join(OUT, 'parts-manifest.json'), JSON.stringify({ generated_at: new Date().toISOString(), engine: 'sculta-3d', license: 'GPL-3.0-or-later', parts: summary }, null, 2), 'utf8');
console.log(`[sculta] wrote ${summary.length} parts to ${OUT}`);
