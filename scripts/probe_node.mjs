// WP0 Node 核心栈最小探针：逐个动态导入 + 安全的微功能测试，结果写 outputs/probes/node-probe.json。
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];

function pkgInfo(name) {
  try {
    const p = JSON.parse(readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8'));
    return { version: p.version, license: p.license ?? '(see LICENSE file)' };
  } catch {
    return { version: null, license: null };
  }
}

async function probe(name, importer, microTest) {
  const t0 = Date.now();
  const info = pkgInfo(name);
  try {
    const mod = await importer();
    let micro = 'import ok';
    if (microTest) micro = await microTest(mod);
    results.push({ name, ...info, status: 'import-ok', ms: Date.now() - t0, micro });
  } catch (e) {
    results.push({ name, ...info, status: 'import-fail', ms: Date.now() - t0, micro: `${e.constructor.name}: ${String(e.message).slice(0, 240)}` });
  }
}

await probe('remotion', () => import('remotion'), (m) => `AbsoluteFill=${typeof m.AbsoluteFill} useCurrentFrame=${typeof m.useCurrentFrame}`);
await probe('@remotion/renderer', () => import('@remotion/renderer'), (m) => `renderMedia=${typeof m.renderMedia} selectComposition=${typeof m.selectComposition}`);
await probe('motion', () => import('motion'), (m) => `animate=${typeof m.animate}`);
await probe('motion/react', () => import('motion/react'), (m) => `motion component=${typeof m.motion}`);
await probe('three', () => import('three'), (m) => {
  const v = new m.Vector3(1, 2, 3).add(new m.Vector3(4, 0, -1));
  return `Vector3 add -> (${v.x},${v.y},${v.z})`;
});
await probe('gsap', () => import('gsap'), (m) => {
  const o = { x: 0 };
  const tw = m.gsap.to(o, { x: 100, duration: 1, paused: true });
  tw.progress(0.5);
  return `gsap.version=${m.gsap.version} tween x@50%=${o.x}`;
});
await probe('lottie-web', () => import('lottie-web'), (m) => `node default keys=${Object.keys(m.default ?? {}).length}, loadAnimation=${typeof m.default?.loadAnimation} (DOM/browser dep; render probe deferred to WP3 headless browser)`);
await probe('tweakpane', () => import('tweakpane'), (m) => `Pane=${typeof m.Pane}`);
await probe('@react-three/fiber', () => import('@react-three/fiber'), (m) => `Canvas=${typeof m.Canvas} createRoot=${typeof m.createRoot}`);
await probe('@react-three/drei', () => import('@react-three/drei'), (m) => `Float=${typeof m.Float} OrbitControls=${typeof m.OrbitControls}`);
await probe('@react-three/rapier', () => import('@react-three/rapier'), (m) => `Physics=${typeof m.Physics} RigidBody=${typeof m.RigidBody}`);
await probe('@react-three/postprocessing', () => import('@react-three/postprocessing'), (m) => `EffectComposer=${typeof m.EffectComposer} Bloom=${typeof m.Bloom}`);
await probe('three.quarks', () => import('three.quarks'), (m) => `ParticleSystem=${typeof m.ParticleSystem} BatchedParticleRenderer=${typeof m.BatchedParticleRenderer}`);
await probe('react', () => import('react'), (m) => `version=${m.default?.version ?? m.version}`);

// Remotion CLI 冒烟：该 CLI 无 --version 子命令，会打印版本+帮助，故按输出文本判定。
{
  const bin = path.join(root, 'node_modules', '.bin', 'remotion');
  const r = spawnSync(bin, ['--version'], { timeout: 60000, encoding: 'utf8' });
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim();
  results.push({
    name: '@remotion/cli (bin)',
    ...pkgInfo('@remotion/cli'),
    status: out.includes('@remotion/cli') ? 'cli-ok' : 'cli-fail',
    ms: 0,
    micro: `exit=${r.status} out=${out.slice(0, 120).replace(/\n/g, ' | ')}`,
  });
}

mkdirSync(path.join(root, 'outputs', 'probes'), { recursive: true });
const outPath = path.join(root, 'outputs', 'probes', 'node-probe.json');
writeFileSync(outPath, JSON.stringify({ generated_at: new Date().toISOString(), node: process.version, exists_lockfile: existsSync(path.join(root, 'package-lock.json')), results }, null, 2));
for (const r of results) console.log(`${r.status.padEnd(11)} ${r.name}@${r.version ?? '?'} (${r.license}) :: ${r.micro}`);
console.log(`\nwritten ${outPath}`);
