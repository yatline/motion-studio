// manifest 运行时校验：AJV 编译 manifest.schema.json + 宽高与画幅一致性后置校验。
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';

const schema = JSON.parse(readFileSync(new URL('./manifest.schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateFn = ajv.compile(schema);

export const ASPECT_DEFAULT_SIZE = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '4:5': { width: 864, height: 1080 },
  '1:1': { width: 960, height: 960 },
};

const ASPECT_RATIO = { '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1 };

export function resolveSize(meta) {
  const fallback = ASPECT_DEFAULT_SIZE[meta.aspect] ?? ASPECT_DEFAULT_SIZE['16:9'];
  return { width: meta.width ?? fallback.width, height: meta.height ?? fallback.height };
}

export function totalDuration_s(manifest) {
  const scenes = manifest.scenes ?? [];
  let total = scenes.reduce((s, sc) => s + (sc.duration_s ?? 0), 0);
  scenes.forEach((sc, i) => {
    if (i > 0 && sc.transition?.type === 'fade') total -= sc.transition.duration_s ?? 0.4;
  });
  return total;
}

export function validateManifest(manifest) {
  const errors = [];
  if (!validateFn(manifest)) {
    for (const e of validateFn.errors ?? []) {
      errors.push(`${e.instancePath || '(root)'} ${e.message}${e.params?.allowedValues ? ` (allowed: ${e.params.allowedValues.join(', ')})` : ''}`);
    }
    return { ok: false, errors };
  }
  // 后置校验：宽高比必须与 aspect 一致（浮点容差 1%）
  const { width, height } = resolveSize(manifest.meta);
  const expected = ASPECT_RATIO[manifest.meta.aspect];
  if (expected && Math.abs(width / height - expected) / expected > 0.01) {
    errors.push(`meta.width/height=${width}x${height} 与 aspect=${manifest.meta.aspect} 不一致`);
  }
  // scene id 唯一
  const ids = manifest.scenes.map((s) => s.id);
  if (new Set(ids).size !== ids.length) errors.push('scenes[].id 必须唯一');
  // 首场景转场固定 cut
  if (manifest.scenes[0]?.transition?.type && manifest.scenes[0].transition.type !== 'cut') {
    errors.push('首个场景的 transition 必须为 cut');
  }
  // 字幕时间单调与边界
  for (const sub of manifest.audio?.subtitles ?? []) {
    if (sub.end_s <= sub.start_s) errors.push(`subtitles 时间区间无效: ${sub.start_s} -> ${sub.end_s}`);
  }
  return { ok: errors.length === 0, errors };
}

export function assertValidManifest(manifest) {
  const { ok, errors } = validateManifest(manifest);
  if (!ok) throw new Error(`manifest 校验失败:\n- ${errors.join('\n- ')}`);
  return manifest;
}
