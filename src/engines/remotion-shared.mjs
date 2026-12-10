// Remotion 共享渲染内核：bundle 一次（按 bundleDir 缓存于模块级），逐场景出片。
// 系统 Chrome 优先（browserExecutable 两处都传），失败带 --no-sandbox 重试一次且不吞错。
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ENTRY = path.join(ROOT, 'src/remotion/index.jsx');
const SYSTEM_CHROME = '/usr/bin/google-chrome';
const browserExecutable = existsSync(SYSTEM_CHROME) ? SYSTEM_CHROME : undefined;

// 持久化 bundle 缓存（指纹=src/remotion+src/presets+package-lock 内容哈希）。
// 命中时直接复用 outputs/cache/remotion-bundle/<hash>/（含 public 静态文件），
// 场景级动态文件（sculta glb / reference_pack）仍写入该缓存 bundle 的 public/（文件名已唯一）。
const CACHE_ROOT = path.join(ROOT, 'outputs/cache/remotion-bundle');
const bundleCache = new Map();

function listFilesRecursive(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRecursive(p));
    else if (ent.isFile()) out.push(p);
  }
  return out.sort();
}

export function bundleFingerprint() {
  const hash = createHash('sha256');
  const files = [
    ...listFilesRecursive(path.join(ROOT, 'src/remotion')),
    ...listFilesRecursive(path.join(ROOT, 'src/presets')),
    path.join(ROOT, 'package-lock.json'),
    ENTRY,
  ];
  for (const f of files) {
    if (!existsSync(f)) continue;
    hash.update(path.relative(ROOT, f));
    hash.update(readFileSync(f));
  }
  return hash.digest('hex').slice(0, 16);
}

export function ensureBundle(bundleDir) {
  if (bundleCache.has(bundleDir)) return bundleCache.get(bundleDir);
  const noCache = process.env.REMOTION_NO_BUNDLE_CACHE === '1';
  if (!noCache) {
    const hash = bundleFingerprint();
    const cachedDir = path.join(CACHE_ROOT, hash);
    const cachedBundleJs = path.join(cachedDir, 'bundle.js');
    if (existsSync(cachedBundleJs)) {
      // 命中：刷新 bundle.js/chunks 到当前 hash（force:true），但 filter 保护预写入的动态 GLB 不被覆写
      cpSync(cachedDir, bundleDir, {
        recursive: true,
        force: true,
        filter: (src) => !/^sculta_.*\.glb$/.test(path.basename(src)),
      });
      // 同步仓库 ROOT/public 最新静态资产（如刚取证的新关键帧），同样不覆盖已存在动态文件
      const rootPublic = path.join(ROOT, 'public');
      if (existsSync(rootPublic)) {
        cpSync(rootPublic, path.join(bundleDir, 'public'), { recursive: true, force: false });
      }
      const p = Promise.resolve(bundleDir);
      bundleCache.set(bundleDir, p);
      console.log(`[remotion-cache] hit ${hash} -> ${bundleDir}`);
      return p;
    }
    const p = bundle({ entryPoint: ENTRY, outDir: bundleDir }).then(async (serveUrl) => {
      mkdirSync(cachedDir, { recursive: true });
      // 写缓存时排除动态产物（sculta 编译 GLB 与上传目录），防旧场景资产污染缓存
      cpSync(bundleDir, cachedDir, {
        recursive: true,
        filter: (src) => {
          const rel = path.relative(bundleDir, src);
          if (!rel || rel === '.') return true;
          const parts = rel.split(path.sep);
          if (parts[0] === 'public' && parts[1] === 'uploads') return false;
          if (parts[0] === 'public' && /^sculta_.*\.glb$/.test(parts[1] ?? '')) return false;
          return true;
        },
      });
      console.log(`[remotion-cache] miss ${hash} built + cached`);
      return serveUrl;
    });
    bundleCache.set(bundleDir, p);
    return p;
  }
  const p = bundle({ entryPoint: ENTRY, outDir: bundleDir });
  bundleCache.set(bundleDir, p);
  return p;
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
