// Remotion 共享渲染内核：bundle 一次（按 bundleDir 缓存于模块级），逐场景出片。
// 系统 Chrome 优先（browserExecutable 两处都传），失败带 --no-sandbox 重试一次且不吞错。
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENTRY = path.join(ROOT, 'src/remotion/index.jsx');
const SYSTEM_CHROME = '/usr/bin/google-chrome';
const browserExecutable = existsSync(SYSTEM_CHROME) ? SYSTEM_CHROME : undefined;

const bundleCache = new Map();

export function ensureBundle(bundleDir) {
  if (!bundleCache.has(bundleDir)) {
    bundleCache.set(bundleDir, bundle({ entryPoint: ENTRY, outDir: bundleDir }));
  }
  return bundleCache.get(bundleDir);
}

export async function renderRemotionScene({ bundleDir, compositionId, props, outPath, width, height, fps, duration_s }) {
  const serveUrl = await ensureBundle(bundleDir);
  const base = await selectComposition({ serveUrl, id: compositionId, browserExecutable });
  const frames = Math.max(1, Math.round(duration_s * fps));
  // 实测纪律：手工传入 composition 时以 composition.props 为准（见 WP1 STATE 坑记录）
  const composition = {
    ...base,
    durationInFrames: frames,
    width,
    height,
    fps,
    props: { ...(base.props ?? base.defaultProps ?? {}), ...props },
  };
  const attempt = (extraFlags) =>
    renderMedia({
      serveUrl,
      composition,
      codec: 'h264',
      crf: 18,
      pixelFormat: 'yuv420p',
      outputLocation: outPath,
      overwrite: true,
      concurrency: 4,
      browserExecutable,
      chromiumOptions: extraFlags ? { flags: extraFlags } : undefined,
      logLevel: 'warn',
    });
  try {
    await attempt(undefined);
  } catch (err) {
    console.error(`[remotion] ${compositionId} 首次渲染失败，带 --no-sandbox 重试: ${String(err?.message ?? err).slice(0, 300)}`);
    await attempt({ 'no-sandbox': true, 'disable-gpu': true });
  }
  return outPath;
}

export function defaultTheme(manifest) {
  return {
    bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A',
    ...(manifest.meta.theme ?? {}),
  };
}
