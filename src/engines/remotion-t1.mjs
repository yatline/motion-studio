// T1 适配器（Remotion）：bundle 一次，逐场景 renderMedia 出分镜片段。
// 本机优先用系统 Chrome（/usr/bin/google-chrome）避免 Remotion 再下载无头浏览器。
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENTRY = path.join(ROOT, 'src/remotion/index.jsx');
const SYSTEM_CHROME = '/usr/bin/google-chrome';

let bundlePromise = null;

function ensureBundle(bundleDir) {
  if (!bundlePromise) {
    bundlePromise = bundle({ entryPoint: ENTRY, outDir: bundleDir });
  }
  return bundlePromise;
}

function sceneProps(manifest, scene) {
  const theme = {
    bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A',
    ...(manifest.meta.theme ?? {}),
  };
  return {
    ...(scene.content ?? {}),
    ...(scene.params ?? {}),
    variant: scene.params?.variant ?? 'title',
    theme,
    motionPreset: manifest.meta.motionPreset ?? 'premium',
  };
}

async function renderOnce({ serveUrl, composition, inputProps, outPath, fps, extraFlags }) {
    await renderMedia({
    serveUrl,
    composition,
    codec: 'h264',
    crf: 18,
    pixelFormat: 'yuv420p',
    outputLocation: outPath,
    overwrite: true,
    concurrency: 4,
    browserExecutable: existsSync(SYSTEM_CHROME) ? SYSTEM_CHROME : undefined,
    chromiumOptions: extraFlags ? { flags: extraFlags } : undefined,
    logLevel: 'warn',
  });
}

export async function renderRemotionT1Scene(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const serveUrl = await ensureBundle(bundleDir);
  const base = await selectComposition({
    serveUrl,
    id: 'T1Scene',
    browserExecutable: existsSync(SYSTEM_CHROME) ? SYSTEM_CHROME : undefined,
  });
  const frames = Math.max(1, Math.round(scene.duration_s * fps));
  const inputProps = sceneProps(manifest, scene);
  // 实测（Remotion 4.0.549）：手工传入 composition 对象时，渲染器以 composition.props 为准，
  // 单独传 inputProps 不会覆盖 defaultProps。故把场景 props 合并进 composition.props。
  const composition = {
    ...base,
    durationInFrames: frames,
    width,
    height,
    fps,
    props: { ...(base.props ?? base.defaultProps ?? {}), ...inputProps },
  };
  try {
    await renderOnce({ serveUrl, composition, inputProps, outPath, fps });
  } catch (err) {
    // 系统 Chrome 在部分沙箱环境需 --no-sandbox；失败后带旗标重试一次（不静默吞错）
    console.error(`[remotion-t1] scene ${scene.id} 首次渲染失败，带 --no-sandbox 重试: ${String(err?.message ?? err).slice(0, 300)}`);
    await renderOnce({ serveUrl, composition, inputProps, outPath, fps, extraFlags: { 'no-sandbox': true, 'disable-gpu': true } });
  }
  return outPath;
}
