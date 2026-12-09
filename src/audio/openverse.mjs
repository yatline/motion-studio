// Openverse 合规配乐检索：免 Key 调公开 API，仅保留可商用无限制许可白名单，
// 下载缓存到 outputs/cache/openverse/，并维护 attribution.json 署名台账。网络失败时返回 synth 兜底标记。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ALLOWED_LICENSES = ['cc0', 'pdm', 'by', 'by-sa'];
const CACHE_DIR = path.join(ROOT, 'outputs/cache/openverse');

export async function searchOpenverse({ query, pageSize = 8, timeoutMs = 20000 } = {}) {
  const params = new URLSearchParams({ q: query, page_size: String(pageSize), fields: 'title,license,url,creator,foreign_landing_url' });
  const url = `https://api.openverse.org/v1/audio/?${params}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'motion-studio/0.1 (wp2-openverse-resolver)' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const data = await res.json();
  const results = (data.results ?? []).filter((r) => ALLOWED_LICENSES.includes(String(r.license ?? '').toLowerCase()));
  return { resultCount: data.result_count ?? 0, results };
}

function loadAttribution() {
  const p = path.join(CACHE_DIR, 'attribution.json');
  if (existsSync(p)) {
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return []; }
  }
  return [];
}

function recordAttribution(rec) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const list = loadAttribution();
  const existing = list.find((x) => x.url === rec.url);
  if (existing) Object.assign(existing, rec);
  else list.push(rec);
  writeFileSync(path.join(CACHE_DIR, 'attribution.json'), JSON.stringify(list, null, 2), 'utf8');
  return list;
}

// 下载到缓存（已存在则复用）；用系统 curl 以便走统一代理环境与断点/进度。成功返回本地路径。
export function downloadToCache(track) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const safeId = String(track.id ?? track.url.split('/').pop() ?? Date.now()).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(new URL(track.url).pathname) || '.mp3';
  const dest = path.join(CACHE_DIR, `${safeId}${ext}`);
  if (!existsSync(dest)) {
    const r = spawnSync('curl', ['-sL', '-m', '120', '-o', dest, track.url], { encoding: 'utf8' });
    if (r.status !== 0 || !existsSync(dest)) throw new Error(`音频下载失败: ${track.url} (${(r.stderr ?? '').slice(-200)})`);
  }
  recordAttribution({
    title: track.title ?? '',
    creator: track.creator ?? '',
    license: track.license ?? '',
    url: track.url,
    foreign_landing_url: track.foreign_landing_url ?? '',
    file: path.relative(ROOT, dest),
  });
  return dest;
}

// CLI 用：检索→白名单→下载首选；任何失败返回 { fallback: 'synth' } 由上层平滑兜底，绝不抛穿管线。
export async function resolveOpenverseBgm({ query, fallbackPattern = 'drums-chords' } = {}) {
  try {
    const { results, resultCount } = await searchOpenverse({ query });
    if (!results.length) {
      console.warn(`[openverse] query="${query}" 白名单内无结果（原始 ${resultCount} 条全被许可过滤），回退合成 BGM`);
      return { file: null, fallback: 'synth', pattern: fallbackPattern, query, resultCount };
    }
    const track = results[0];
    const file = downloadToCache(track);
    console.log(`[openverse] chosen "${track.title}" by ${track.creator} license=${track.license} -> ${file}`);
    return { file, fallback: null, track: { title: track.title, creator: track.creator, license: track.license, url: track.url }, query, resultCount };
  } catch (err) {
    console.warn(`[openverse] 检索/下载失败，回退合成 BGM: ${String(err?.message ?? err).slice(0, 200)}`);
    return { file: null, fallback: 'synth', pattern: fallbackPattern, query, error: String(err?.message ?? err).slice(0, 200) };
  }
}
