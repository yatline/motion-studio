// Blender 硬表面门控适配器（WP5）：本机无 Blender 时按 params.fallback_engine 平滑降级，
// 每条路径都落结构化审计记录，绝不让整条管线崩溃。不下载 377MB 安装包（派单铁律）。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function findBlenderBin() {
  const fromEnv = process.env.BLENDER_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  if (fromEnv && !path.isAbsolute(fromEnv)) return fromEnv; // 允许 PATH 风格（不存在时由 spawn 报错走降级）
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8' });
  if (probe.status === 0) {
    const first = String(probe.stdout ?? '').trim().split(/\r?\n/)[0];
    if (first) return first;
  }
  return null;
}

function writeAudit(auditPath, record) {
  mkdirSync(path.dirname(auditPath), { recursive: true });
  writeFileSync(auditPath, JSON.stringify(record, null, 2), 'utf8');
}

export async function renderBlenderScene(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const params = scene.params ?? {};
  const fallbackEngine = params.fallback_engine ?? 'remotion-t2';
  const timeoutS = params.timeout_s ?? 30;
  const auditPath = path.join(path.dirname(outPath), `${path.basename(outPath, path.extname(outPath))}.blender-gate.json`);
  const baseRecord = {
    requested_engine: 'blender',
    scene_id: scene.id,
    fallback_engine: fallbackEngine,
    timeout_s: timeoutS,
    probed_at: new Date().toISOString(),
  };

  const degrade = async (reason, extra = {}) => {
    const record = { ...baseRecord, degraded: true, reason, ...extra };
    writeAudit(auditPath, record);
    console.warn(`[blender-gate] scene ${scene.id} 降级 -> ${fallbackEngine}: ${reason}`);
    const { getEngine } = await import('./index.mjs');
    const fallbackFn = getEngine(fallbackEngine);
    // 降级场景的 variant 固定走原引擎默认内容（content 透传；若原 params 带 blender 专属键由各引擎忽略）
    const fallbackScene = { ...scene, engine: fallbackEngine, params: { ...(scene.content ? { ...scene.content } : {}), ...(scene.params ?? {}) } };
    await fallbackFn({ ...ctx, scene: fallbackScene });
    return outPath;
  };

  const bin = findBlenderBin();
  if (!bin) {
    return degrade('blender-binary-missing', { blender_bin: null });
  }

  // 有二进制：无头渲染（headless）。job script 由可选 params.blend_path 提供；无 blend 时仍跑版本探针验证可执行性，
  // 探针通过但无场景文件时按 missing-scene 降级（门控的重点是探测+熔断+降级全链路诚实）。
  const blendPath = params.blend_path ? path.resolve(path.dirname(manifest._path ?? ROOT), params.blend_path) : null;
  const t0 = Date.now();
  const args = blendPath
    ? ['-b', blendPath, '-o', outPath.replace(/\.[^.]+$/, ''), '-f', '1']
    : ['--version'];
  const r = spawnSync(bin, args, { encoding: 'utf8', timeout: timeoutS * 1000 });
  const elapsedMs = Date.now() - t0;
  if (r.error?.code === 'ETIMEDOUT' || (r.error && elapsedMs >= timeoutS * 1000 - 50)) {
    return degrade('blender-render-timeout', { blender_bin: bin, elapsed_ms: elapsedMs, timeout_s: timeoutS });
  }
  if (r.status !== 0) {
    return degrade('blender-render-failed', {
      blender_bin: bin,
      elapsed_ms: elapsedMs,
      exit_code: r.status ?? null,
      stderr_tail: String(r.stderr ?? '').slice(-800),
    });
  }
  if (!blendPath) {
    return degrade('blender-missing-scene-file', {
      blender_bin: bin,
      elapsed_ms: elapsedMs,
      probe_output: String(r.stdout ?? '').slice(0, 200),
    });
  }
  if (!existsSync(outPath)) {
    return degrade('blender-output-missing', { blender_bin: bin, elapsed_ms: elapsedMs });
  }
  writeAudit(auditPath, { ...baseRecord, degraded: false, reason: 'rendered', blender_bin: bin, elapsed_ms: elapsedMs });
  return outPath;
}
