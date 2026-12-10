// Sculta CAD 适配器（WP8）：.sculta 源码/内联 Pipe → sculta-3d WASM 编译 → 水密 GLB 零件 →
// 拷贝到 Remotion publicDir 供 T9Scene 的 GLTFLoader 加载，逐零件爆炸拆解由场景组件按帧驱动。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSculta } from 'sculta-3d';
import { renderRemotionScene, defaultTheme } from './remotion-shared.mjs';
import { resolveAssetPath } from './blender.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function compileScultaToGlb(code, outGlbPath) {
  const engine = await loadSculta();
  const session = engine.createSession();
  try {
    const obs = session.eval(code, { strict: true });
    if (!obs.ok) throw new Error(`sculta eval failed: ${obs.text?.slice(0, 400)}`);
    const inv = session.invariants();
    if (!inv.watertight) throw new Error(`sculta part not watertight (NM=${inv.non_manifold_edges})`);
    const bytes = session.exportSceneBytes('glb');
    mkdirSync(path.dirname(outGlbPath), { recursive: true });
    writeFileSync(outGlbPath, bytes);
    return { bytes: bytes.length, invariants: inv };
  } finally {
    session.free();
  }
}

export async function renderScultaCadScene(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const manifestDir = path.dirname(manifest._path ?? path.join(ROOT, 'samples/manifests/t9_demo.json'));
  const params = scene.params ?? {};
  const content = scene.content ?? {};
  const inline = content.scultaCode ?? params.scultaCode ?? null;
  const scriptPath = params.script ? resolveAssetPath(manifest._path, params.script) : null;
  const code = inline ?? (scriptPath && existsSync(scriptPath) ? readFileSync(scriptPath, 'utf8') : null);
  if (!code) throw new Error('sculta-cad 场景缺少 content.scultaCode 或 params.script');

  const publicDir = path.join(bundleDir, 'public');
  const glbName = `sculta_${scene.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.glb`;
  const glbPath = path.join(publicDir, glbName);
  const compiled = await compileScultaToGlb(code, glbPath);
  console.log(`[sculta-cad] compiled ${glbName} (${compiled.bytes}B, WT=${compiled.invariants.watertight})`);

  // GLB 节点名→中文标签映射（manifest content.partLabels 优先，未命中按名直显）
  const partLabels = content.partLabels ?? {};
  const explodeFrames = params.explode ?? { start: 56, duration: 52, hold: 44, collapse: 28 };

  const props = {
    glbFile: glbName,
    partLabels,
    title: content.title ?? '参数化 CAD · 硬表面建模',
    subtitle: content.subtitle ?? 'Sculta-Pipe 编译 → 爆炸拆解',
    explodeFrames,
    theme: defaultTheme(manifest),
    motionPreset: manifest.meta.motionPreset ?? 'premium',
  };
  return renderRemotionScene({
    bundleDir,
    compositionId: 'T9Scene',
    props,
    outPath,
    width,
    height,
    fps,
    duration_s: scene.duration_s,
  });
}
