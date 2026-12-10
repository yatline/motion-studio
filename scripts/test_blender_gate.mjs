#!/usr/bin/env node
// WP5 Blender 门控自动测试（双路径）：
//  路径A 二进制缺失（BLENDER_BIN 指向不存在路径）→ 自动降级 remotion-t2 出片 + 审计记录
//  路径B 假二进制超时（sleep 60，timeout_s=2）→ 超时熔断后自动降级出片 + 审计记录
// 两条路径只用 1s 片段（duration 1s）以控时；通过标准：审计 degraded=true 且 reason 正确、产物存在。
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = path.join(ROOT, 'outputs/work/blender-gate-test');
mkdirSync(tmpDir, { recursive: true });

// 假二进制：无条件睡 60s（模拟无头渲染挂起）
const fakeBin = path.join(tmpDir, 'fake-blender');
writeFileSync(fakeBin, '#!/usr/bin/env bash\nsleep 60\n', 'utf8');
chmodSync(fakeBin, 0o755);

function makeManifest(sceneId, engine, params) {
  return {
    schemaVersion: 1,
    meta: {
      title: '门控测试',
      aspect: '16:9',
      width: 320,
      height: 180,
      fps: 30,
      theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
      motionPreset: 'premium',
    },
    _path: path.join(ROOT, 'samples/manifests/gate-test.json'),
    scenes: [
      {
        id: sceneId,
        engine,
        duration_s: 1,
        transition: { type: 'cut' },
        camera: { type: 'static' },
        params,
        content: { title: '门控降级片段', subtitle: '1s' },
      },
    ],
  };
}

async function runCase(name, manifest, outBase) {
  const { getEngine } = await import(path.join(ROOT, 'src/engines/index.mjs'));
  const fn = getEngine(manifest.scenes[0].engine);
  const outPath = path.join(tmpDir, `${outBase}.mp4`);
  const t0 = Date.now();
  await fn({
    manifest,
    scene: manifest.scenes[0],
    outPath,
    bundleDir: path.join(tmpDir, 'bundle'),
    width: 320,
    height: 180,
    fps: 30,
    sceneStart_s: 0,
    sceneStartFrame: 0,
    nextOverlapFrames: 0,
    overlapInFrames: 0,
  });
  const auditPath = path.join(tmpDir, `${outBase}.blender-gate.json`);
  const audit = JSON.parse(readFileSync(auditPath, 'utf8'));
  const ok = existsSync(outPath) && (audit.degraded === true || audit.reason === 'cloud-rendered' || audit.reason === 'native-rendered');
  console.log(`[gate-test] ${name}: elapsed=${((Date.now() - t0) / 1000).toFixed(1)}s degraded=${audit.degraded} reason=${audit.reason} fallback=${audit.fallback_engine} outExists=${existsSync(outPath)} -> ${ok ? 'PASS' : 'FAIL'}`);
  return { ok, audit, outPath };
}

const results = [];

// 路径 A：二进制缺失
process.env.BLENDER_BIN = path.join(tmpDir, 'no-such-blender-binary');
results.push(await runCase('A-missing-binary', makeManifest('gate-a', 'blender', { fallback_engine: 'remotion-t2' }), 'gate_a'));

// 路径 B：假二进制超时熔断（timeout_s=2）
process.env.BLENDER_BIN = fakeBin;
results.push(await runCase('B-timeout-fuse', makeManifest('gate-b', 'blender', { fallback_engine: 'remotion-t2', timeout_s: 2 }), 'gate_b'));

// 路径 C：云端 muse-vm 探测（真实在线时记录在线态，无 Blender 时派发探针后降级 sculta-cad；401 时记录 auth_expired_401）
process.env.BLENDER_BIN = '';
const cloudManifest = makeManifest('gate-c', 'blender', { cloud_provider: 'muse-vm', fallback_engine: 'sculta-cad', timeout_s: 30 });
cloudManifest.scenes[0].content = {
  title: 'CAD 门控降级片段',
  subtitle: '云端探测回退',
  scultaCode: 'units("mm")\nbox(30, 20, 8, z0=0) | bevel(all, 1.0) | cut(cyl(4, 12), at=[(0,0,4)])',
};
results.push(await runCase('C-cloud-muse-vm', cloudManifest, 'gate_c'));

// 路径 D：原生 Blender 真渲染（小尺寸 320x180/0.5s，degraded=false, engine_used=blender-native）
process.env.BLENDER_BIN = path.join(process.env.HOME ?? '', '.local/bin/blender');
const nativeManifest = makeManifest('gate-d', 'blender', {
  glb: '../../samples/sculta/t9_assembly.glb',
  engine: 'BLENDER_EEVEE_NEXT',
  samples: 8,
  threads: 6,
  timeout_s: 30,
  native_timeout_s: 300,
  fallback_engine: 'sculta-cad',
});
nativeManifest.scenes[0].duration_s = 0.5;
results.push(await runCase('D-native-blender', nativeManifest, 'gate_d'));

const assertA = results[0].ok && results[0].audit.degraded === true && ['blender-binary-missing', 'blender-missing-scene-file'].includes(results[0].audit.reason);
const assertB = results[1].ok && results[1].audit.reason === 'blender-render-timeout';
const cAudit = results[2].audit;
// 云端在线时可能出现两种合规结局：派发回产物（degraded=false, cloud-rendered，产物为远程片段）
// 或无 Blender/超时降级（degraded=true, fallback=sculta-cad）；两者都 PASS。401 时亦须如实记录并降级。
const cCloudOk = results[2].ok && ['online', 'auth_expired_401', 'unreachable', 'cli_missing'].includes(cAudit.cloud_status ?? '');
const cRendered = cCloudOk && cAudit.degraded === false && cAudit.reason === 'cloud-rendered';
const cDegraded = cCloudOk && cAudit.degraded === true && cAudit.fallback_engine === 'sculta-cad' && typeof cAudit.reason === 'string' && cAudit.reason.length > 0;
const assertC = cRendered || cDegraded;
const dAudit = results[3].audit;
const assertD = results[3].ok && dAudit.degraded === false && dAudit.engine_used === 'blender-native' && dAudit.reason === 'native-rendered';
console.log(`[gate-test] A=${assertA ? 'PASS' : 'FAIL'} B=${assertB ? 'PASS' : 'FAIL'} C=${assertC ? 'PASS' : 'FAIL'} D=${assertD ? 'PASS' : 'FAIL'} (cloud_status=${cAudit.cloud_status} reason=${cAudit.reason}; native_reason=${dAudit.reason} engine_used=${dAudit.engine_used})`);
if (!assertA || !assertB || !assertC || !assertD) process.exit(1);
console.log('[gate-test] ALL PASS (A/B/C/D)');
