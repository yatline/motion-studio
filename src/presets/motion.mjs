// 代码级动效预设：来自 docs/presets-from-skills.md 01 节（motion-design-skill，MIT）的纪律编码。
// 供 manifest 的 meta.motionPreset 与各引擎适配器共同引用，禁止各引擎自创缓动。

// 三档签名缓动（Material 曲线系）：入场减速、出场加速、标准居中。
export const EASING_PRESETS = {
  decelerate: { bezier: [0.0, 0.0, 0.2, 1.0], note: '入场：先快后稳' },
  accelerate: { bezier: [0.4, 0.0, 1.0, 1.0], note: '出场：先稳后快离场' },
  standard: { bezier: [0.4, 0.0, 0.2, 1.0], note: '场景内位移的标准曲线' },
  'emphasized-decelerate': { bezier: [0.05, 0.7, 0.1, 1.0], note: '大面积运动的强调入场' },
  'emphasized': { bezier: [0.2, 0.0, 0.0, 1.0], note: '强调型标准曲线' },
};

// Remotion spring() 兼容的弹簧预设（overshoot 由 damping 控制，越小越弹）。
export const SPRING_PRESETS = {
  gentle: { stiffness: 120, damping: 20, mass: 1 },
  premium: { stiffness: 90, damping: 22, mass: 1 },
  snappy: { stiffness: 240, damping: 24, mass: 1 },
  playful: { stiffness: 180, damping: 12, mass: 1 }, // 明显过冲，适合签名性破屏动作
  'no-overshoot': { stiffness: 170, damping: 26, mass: 1 },
};

// 时长调色板（毫秒）：先满足情感（快速反馈要短），再谈距离。
export const DURATION_PALETTE_MS = {
  micro: 100, // 微反馈
  quick: 180, // 按钮/切换
  standard: 320, // 标准转场
  slow: 650, // 大面积移动
  dramatic: 900, // 戏剧性揭示（视频场景的入场上限参考）
};

// 距离放大时长：100px 基准，200px 约 1.3x，400px 约 1.6x（按 px 线性外推封顶 2.2x）。
export function durationForDistance(px, baseMs = DURATION_PALETTE_MS.standard) {
  if (px <= 100) return baseMs;
  if (px <= 200) return Math.round(baseMs * 1.3);
  if (px <= 400) return Math.round(baseMs * 1.6);
  return Math.round(baseMs * 2.2);
}

// 运动人格：签名缓动 + 弹簧 + 错峰密度， Emotional target 的代码化身。
export const PERSONALITY_PRESETS = {
  playful: { easing: 'emphasized', spring: 'playful', staggerFrames: 4, overshoot: true },
  premium: { easing: 'emphasized-decelerate', spring: 'premium', staggerFrames: 6, overshoot: false },
  corporate: { easing: 'standard', spring: 'no-overshoot', staggerFrames: 5, overshoot: false },
  energetic: { easing: 'decelerate', spring: 'snappy', staggerFrames: 3, overshoot: true },
};

export const DEFAULT_PERSONALITY = 'premium';

// 1/3 规则：同一时刻运动的元素数不超过总数的约 1/3 时才算克制。
export const MAX_SIMULTANEOUS_RATIO = 1 / 3;

// 错峰计划：每个元素起始帧 = base + index * staggerFrames。
export function planEntrance(count, { staggerFrames = PERSONALITY_PRESETS[DEFAULT_PERSONALITY].staggerFrames, baseFrame = 0 } = {}) {
  return Array.from({ length: count }, (_, i) => baseFrame + i * staggerFrames);
}

// 纯函数贝塞尔缓动（供非 Remotion 引擎逐帧求值；x 单调，用二分法解参数 t）。
export function cubicBezierEasing([x1, y1, x2, y2]) {
  const bx = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const by = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 40; i++) {
      t = (lo + hi) / 2;
      if (bx(t) < x) lo = t; else hi = t;
    }
    return by(t);
  };
}

export function getEasing(name = 'decelerate') {
  const preset = EASING_PRESETS[name] ?? EASING_PRESETS.decelerate;
  return { name: EASING_PRESETS[name] ? name : 'decelerate', bezier: preset.bezier, fn: cubicBezierEasing(preset.bezier) };
}

export function getSpring(name = 'premium') {
  return SPRING_PRESETS[name] ?? SPRING_PRESETS.premium;
}

export function getPersonality(name = DEFAULT_PERSONALITY) {
  return PERSONALITY_PRESETS[name] ?? PERSONALITY_PRESETS[DEFAULT_PERSONALITY];
}
