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

// 帧精确时间轴（WP2 整改3）：xfade 每次重叠 d 秒，后续场景绝对起始时刻前移 d 秒。
// 所有以绝对秒计的量（scene 起始、beat_times 对齐、字幕戳）必须经本函数核算，禁止按场景时长裸累加。
export function buildTimeline(manifest, fps = manifest.meta?.fps ?? 30) {
  const scenes = manifest.scenes ?? [];
  const overlapFramesOf = (sc, i) => (i > 0 && sc.transition?.type === 'fade' ? Math.round((sc.transition.duration_s ?? 0.4) * fps) : 0);
  const rows = [];
  scenes.forEach((sc, i) => {
    const durationFrames = Math.round((sc.duration_s ?? 0) * fps);
    const overlapInFrames = overlapFramesOf(sc, i);
    // 本场景起始帧 = 上一场景结束帧 - 本场景转场重叠帧（首场景为 0）
    const actualStart = i === 0 ? 0 : rows[i - 1].endFrame - overlapInFrames;
    rows.push({
      id: sc.id,
      engine: sc.engine,
      durationFrames,
      duration_s: durationFrames / fps,
      overlapInFrames,
      startFrame: actualStart,
      endFrame: actualStart + durationFrames,
      start_s: actualStart / fps,
      end_s: (actualStart + durationFrames) / fps,
    });
  });
  const totalFrames = rows.length ? rows[rows.length - 1].endFrame : 0;
  return { fps, totalFrames, total_s: totalFrames / fps, scenes: rows };
}

export function totalDuration_s(manifest) {
  return buildTimeline(manifest).total_s;
}

// 把时长吸附到不早于目标的下一拍（卡点对齐辅助）：在 beatTimes 中找 >= duration_s 的最小值。
export function snapDurationToBeat(duration_s, beatTimes = []) {
  const sorted = [...beatTimes].sort((a, b) => a - b);
  const hit = sorted.find((t) => t >= duration_s - 1e-9);
  return hit ?? duration_s;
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
  // 使用合成阶段相同的帧数校验。正秒数可能不足一帧，长转场会让后一个镜头提前到前一个镜头之前。
  const timeline = buildTimeline(manifest);
  for (const [i, row] of timeline.scenes.entries()) {
    if (row.durationFrames < 1) errors.push(`scenes[${i}] 时长不足一帧`);
    if (i === 0 || manifest.scenes[i].transition?.type !== 'fade') continue;
    const limit = Math.min(row.durationFrames, timeline.scenes[i - 1].durationFrames);
    if (row.overlapInFrames < 1 || row.overlapInFrames > limit) {
      errors.push(`scenes[${i}] 淡入淡出时长至少为一帧，且不能超过相邻镜头的时长`);
    }
  }
  // 字幕时间区间与绝对输出边界（总长已扣 xfade 重叠）。
  const totalS = timeline.total_s;
  for (const sub of manifest.audio?.subtitles ?? []) {
    if (sub.end_s <= sub.start_s) errors.push(`subtitles 时间区间无效: ${sub.start_s} -> ${sub.end_s}`);
    if (sub.end_s > totalS + 0.05) errors.push(`subtitles end_s=${sub.end_s} 超出总时长 ${totalS.toFixed(2)}s（含 xfade 重叠已扣）`);
  }
  return { ok: errors.length === 0, errors };
}

export function assertValidManifest(manifest) {
  const { ok, errors } = validateManifest(manifest);
  if (!ok) throw new Error(`manifest 校验失败:\n- ${errors.join('\n- ')}`);
  return manifest;
}
