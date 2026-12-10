// Blender 硬表面门控适配器（WP5 + WP8 方案一）：
// 优先级：云端 muse-vm（/home/hatch）→ 本地 BLENDER_BIN → 优雅降级 sculta-cad / remotion-t2。
// 每条路径都落结构化审计记录，绝不让整条管线崩溃。不下载 377MB 安装包（派单铁律）。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function resolveAssetPath(manifestPath, p) {
  if (!p) return null;
  const manifestDir = path.dirname(manifestPath ?? path.join(ROOT, 'samples/manifests/t9_demo.json'));
  const relToManifest = path.resolve(manifestDir, p);
  if (existsSync(relToManifest)) return relToManifest;
  const relToRoot = path.resolve(ROOT, p);
  if (existsSync(relToRoot)) return relToRoot;
  return relToManifest;
}

export function findBlenderBin() {
  const fromEnv = process.env.BLENDER_BIN;
  if (fromEnv) {
    // 严格模式：显式指定的路径不存在就直接判缺失，绝不静默回退本机（防假绿）
    return existsSync(fromEnv) ? fromEnv : null;
  }
  const localOpt = path.join(process.env.HOME ?? '', '.local/bin/blender');
  if (localOpt && existsSync(localOpt)) return localOpt;
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8' });
  if (probe.status === 0) {
    const first = String(probe.stdout ?? '').trim().split(/\r?\n/)[0];
    if (first) return first;
  }
  return null;
}

function bundleDirFor(outPath) {
  return path.dirname(outPath);
}

function writeAudit(auditPath, record) {
  mkdirSync(path.dirname(auditPath), { recursive: true });
  writeFileSync(auditPath, JSON.stringify(record, null, 2), 'utf8');
}

// 探测 muse.ai 云端 VM：muse-cli status 输出 JSON（含 vm_id）；401/不可用秒级识别，不阻塞管线。
export function probeMuseVm(timeoutMs = 15000) {
  const cli = process.env.MUSE_CLI_BIN || 'muse-cli';
  const probe = spawnSync(cli, ['status'], { encoding: 'utf8', timeout: timeoutMs });
  const out = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`;
  if (/401|cookies expired|auth error/i.test(out)) {
    return { online: false, cloud_status: 'auth_expired_401', vm_id: null, detail: out.trim().slice(0, 200) };
  }
  try {
    const data = JSON.parse(probe.stdout ?? '{}');
    if (data.vm_id) {
      return { online: true, cloud_status: 'online', vm_id: data.vm_id, sessions: data.sessions ?? null, detail: '' };
    }
  } catch { /* fallthrough */ }
  if (probe.error?.code === 'ENOENT') {
    return { online: false, cloud_status: 'cli_missing', vm_id: null, detail: 'muse-cli not found in PATH' };
  }
  return { online: false, cloud_status: 'unreachable', vm_id: null, detail: out.trim().slice(0, 200) };
}

// 云端派发闭环（在线时真执行）：wake → send（含无头 blender 指令）→ files 轮询 → download 拉回。
// 任一步失败/超时都返回 { ok:false, reason } 由上层降级，不抛穿管线。
export function dispatchCloudBlender({ scene, manifest, outPath, timeoutS = 120, probe }) {
  rmSync(outPath, { force: true }); // 派发前清旧产物，防残留误报 cloud-rendered
  const cli = process.env.MUSE_CLI_BIN || 'muse-cli';
  const run = (args, timeoutMs) => spawnSync(cli, args, { encoding: 'utf8', timeout: timeoutMs });
  const steps = [];
  const wake = run(['wake'], 30000);
  steps.push({ step: 'wake', exit: wake.status ?? -1 });
  if (wake.status !== 0) return { ok: false, reason: 'cloud-wake-failed', steps, detail: String(wake.stderr ?? '').slice(0, 300) };

  const script = (scene.params?.script ?? 'bpy.ops.wm.read_factory_settings(use_empty=True)').replace(/'/g, '');
  const prompt = [
    '请在 /home/hatch 无头执行 Blender 渲染并回传结果文件：',
    `blender -b -noaudio -P render_job.py（脚本要点：${script}），输出到 /home/hatch/render_out.mp4，完成后用一句话回复文件路径与用时。`,
    '若 Blender 未安装，请直接回复 BINARY_MISSING，不要伪造产物。',
  ].join('\n');
  const dlDir = path.dirname(outPath);
  mkdirSync(dlDir, { recursive: true });
  const send = run(['send', '--wait', String(Math.min(timeoutS, 300)), '--download', dlDir, prompt], (timeoutS + 30) * 1000);
  steps.push({ step: 'send', exit: send.status ?? -1 });
  const sendOut = `${send.stdout ?? ''}\n${send.stderr ?? ''}`;
  if (/BINARY_MISSING/.test(sendOut)) return { ok: false, reason: 'cloud-blender-missing', steps, detail: sendOut.slice(0, 300) };
  if (send.status !== 0) return { ok: false, reason: 'cloud-send-failed', steps, detail: String(send.stderr ?? '').slice(0, 300) };
  const files = run(['files', '--limit', '5'], 30000);
  steps.push({ step: 'files', exit: files.status ?? -1 });
  if (!existsSync(outPath)) {
    return { ok: false, reason: 'cloud-output-missing', steps, detail: String(files.stdout ?? '').slice(0, 300) };
  }
  return { ok: true, steps, vm_id: probe?.vm_id ?? null };
}

export async function renderBlenderScene(ctx) {
  const { manifest, scene, outPath } = ctx;
  const params = scene.params ?? {};
  const mode = params.cloud_provider ?? null; // "muse-vm" 时优先云端
  const fallbackEngine = params.fallback_engine ?? (mode === 'muse-vm' ? 'sculta-cad' : 'remotion-t2');
  const timeoutS = params.timeout_s ?? 30;
  const auditPath = path.join(path.dirname(outPath), `${path.basename(outPath, path.extname(outPath))}.blender-gate.json`);
  const baseRecord = {
    requested_engine: 'blender',
    cloud_provider: mode,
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
    const fallbackScene = { ...scene, engine: fallbackEngine, params: { script: params.script ?? (fallbackEngine === 'sculta-cad' ? '../sculta/t9_assembly.sculta' : undefined), ...(scene.content ? { ...scene.content } : {}), ...(scene.params ?? {}) } };
    await fallbackFn({ ...ctx, scene: fallbackScene });
    return outPath;
  };

  // ① 云端优先（方案一）：探测在线 → wake/send/files/download；离线/401 秒级回退。
  if (mode === 'muse-vm') {
    const probe = probeMuseVm();
    if (!probe.online) {
      return degrade(probe.cloud_status === 'auth_expired_401' ? 'cloud-auth-expired' : 'cloud-unreachable', {
        cloud_status: probe.cloud_status,
        cloud_vm_id: probe.vm_id,
        cloud_detail: probe.detail,
      });
    }
    // 在线但云端实测无 Blender（见 STATE 云端家底）：派发前先短探针，避免无谓长等；
    // 探针命令经 send 发出，云端回复 BINARY_MISSING 即按 cloud-blender-missing 降级。
    const dispatched = dispatchCloudBlender({ scene, manifest, outPath, timeoutS: params.cloud_timeout_s ?? 120, probe });
    if (!dispatched.ok) {
      return degrade(dispatched.reason, {
        cloud_status: 'online',
        cloud_vm_id: probe.vm_id,
        cloud_steps: dispatched.steps,
        cloud_detail: dispatched.detail ?? '',
      });
    }
    writeAudit(auditPath, { ...baseRecord, degraded: false, reason: 'cloud-rendered', cloud_status: 'online', cloud_vm_id: probe.vm_id, cloud_steps: dispatched.steps });
    return outPath;
  }

  // ② 本地 Blender
  const bin = findBlenderBin();
  if (!bin) {
    return degrade('blender-binary-missing', { blender_bin: null });
  }
  const blendPath = params.blend_path ? path.resolve(path.dirname(manifest._path ?? ROOT), params.blend_path) : null;
  // 原生无头渲染链（WP9 零降级主路径）：scene 声明 glb（Sculta 编译产物）→ 调 blender_render_scene.py 逐帧渲染
  const glbInput = params.glb ?? scene.content?.glb ?? null;
  if (!blendPath && glbInput) {
    const glbAbs = resolveAssetPath(manifest._path, glbInput);
    const framesDir = path.join(path.dirname(outPath), `${path.basename(outPath, path.extname(outPath))}_frames`);
    mkdirSync(framesDir, { recursive: true });
    const engineName = params.engine ?? 'BLENDER_EEVEE_NEXT';
    const nativeTimeoutS = params.native_timeout_s ?? Math.max(timeoutS, 120);
    const t0n = Date.now();
    const script = path.join(ROOT, 'src/engines/blender_render_scene.py');
    const r = spawnSync(bin, ['-t', String(params.threads ?? 6), '--background', '--python', script, '--',
      '--glb', glbAbs,
      '--out-dir', framesDir,
      '--engine', engineName,
      '--width', String(ctx.width ?? 1280),
      '--height', String(ctx.height ?? 720),
      '--fps', String(ctx.fps ?? 30),
      '--frames', String(Math.round(scene.duration_s * (ctx.fps ?? 30))),
      '--samples', String(params.samples ?? 16),
      '--threads', String(params.threads ?? 6),
    ], { encoding: 'utf8', timeout: nativeTimeoutS * 1000 });
    const elapsedN = Date.now() - t0n;
    if (r.error?.code === 'ETIMEDOUT' || (r.error && elapsedN >= nativeTimeoutS * 1000 - 100)) {
      return degrade('blender-render-timeout', { blender_bin: bin, elapsed_ms: elapsedN, timeout_s: nativeTimeoutS, engine_used: 'blender-native-attempt' });
    }
    if (r.status !== 0) {
      return degrade('blender-render-failed', { blender_bin: bin, elapsed_ms: elapsedN, exit_code: r.status ?? null, stderr_tail: String(r.stderr ?? '').slice(-800) });
    }
    // 帧序列 → 片段 mp4（无音轨，终合成混音）
    const fpsN = ctx.fps ?? 30;
    const ffmpegBin = existsSync(path.join(ROOT, 'bin/ffmpeg')) ? path.join(ROOT, 'bin/ffmpeg') : 'ffmpeg';
    const titleText = scene.content?.title ?? 'Blender 原生光追 · 摄影棚渲染';
    const titleFile = path.join(framesDir, '_title.txt');
    const subFile = path.join(framesDir, '_sub.txt');
    writeFileSync(titleFile, titleText, 'utf8');
    writeFileSync(subFile, 'NATIVE BLENDER 4.2 LTS', 'utf8');
    const fontScale = (ctx.height ?? 720) / 720;
    const titleFs = Math.round(34 * fontScale);
    const subFs = Math.round(19 * fontScale);
    const vf = `drawtext=textfile=${titleFile}:x=56:y=44:fontsize=${titleFs}:fontcolor=white@0.92:fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc,drawtext=textfile=${subFile}:x=56:y=${44 + titleFs + 14}:fontsize=${subFs}:fontcolor=white@0.62:fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc`;
    const enc = spawnSync(ffmpegBin, ['-y', '-v', 'error', '-framerate', String(fpsN), '-i', path.join(framesDir, 'frame_%04d.png'),
      '-vf', vf,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', outPath], { encoding: 'utf8', timeout: 300000 });
    if (enc.status !== 0 || !existsSync(outPath)) {
      return degrade('blender-output-missing', { blender_bin: bin, elapsed_ms: elapsedN, ffmpeg_tail: String(enc.stderr ?? '').slice(-500) });
    }
    writeAudit(auditPath, { ...baseRecord, degraded: false, reason: 'native-rendered', engine_used: 'blender-native', blender_bin: bin, render_engine: engineName, elapsed_ms: elapsedN, frames_dir: framesDir });
    return outPath;
  }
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
