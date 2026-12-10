// 意图路由器（WP6）：自然语言一句话 → 选引擎模板 → 可通过 validate.mjs 的 manifest。
// 规则引擎（关键词加权），零外部依赖；置信度不足时回退 T1 并给出理由。
import { assertValidManifest } from '../schema/validate.mjs';
import { resolveSize } from '../schema/validate.mjs';

export const THEMES = {
  klein: { bg: '#0A0E1A', fg: '#F2F4F8', muted: '#8E99B8', accent: '#3B5BFF', accent2: '#FFB03A' },
  obsidian: { bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
  aurora: { bg: '#08131A', fg: '#EAF6F2', muted: '#7FA8A0', accent: '#2FD4C4', accent2: '#FFC857' },
};

const RULES = [
  {
    template: 'T10',
    engine: 'blender',
    keywords: ['blender', 'cycles', 'eevee', '离线光追', '摄影棚渲染', '原生渲染', '光线追踪'],
    reason: '命中「Blender/Cycles」信号 → T10 原生 Blender 模板',
    aspect: '16:9',
  },
  {
    template: 'T9',
    engine: 'sculta-cad',
    keywords: ['cad', 'sculta', '布尔', '建模', '机械零件', '螺纹', '倒角', '硬表面', '3d建模', '参数化'],
    reason: '命中「CAD/Sculta/布尔建模」信号 → T9 参数化 CAD 模板',
    aspect: '16:9',
  },
  {
    template: 'T6',
    engine: 'remotion-t6',
    keywords: ['口播', '字幕', '卡拉OK', '竖屏', 'talking', 'caption', '配音', '朗读', '逐词'],
    reason: '命中「口播/字幕」信号 → T6 词级卡点模板',
    aspect: '9:16',
  },
  {
    template: 'T2',
    engine: 'remotion-t2',
    keywords: ['爆炸', '拆解', '解剖', '镜头组', '产品', 'explode', 'anatomy', '拆开', '结构'],
    reason: '命中「爆炸/拆解」信号 → T2 产品解剖模板',
    aspect: '16:9',
  },
  {
    template: 'T4',
    engine: 'manim',
    keywords: ['傅里叶', '数学', '科普', '公式', '几何', '波形', 'fourier', '动画讲解', '抛物线', '函数'],
    reason: '命中「数学/科普」信号 → T4 Manim 模板',
    aspect: '16:9',
  },
  {
    template: 'T3',
    engine: 'remotion-t3',
    keywords: ['物理', '碰撞', '弹跳', '粒子', '特效', 'physics', 'particle', '刚体', '辉光'],
    reason: '命中「物理/粒子」信号 → T3 物理粒子模板',
    aspect: '16:9',
  },
  {
    template: 'T7',
    engine: 'remotion-t7',
    keywords: ['复刻', '取证', '参考视频', '拆解视频', 'forensics', '还原', '仿拍'],
    reason: '命中「复刻/取证」信号 → T7 参考取证模板',
    aspect: '16:9',
  },
  {
    template: 'T5',
    engine: 'remotion-t5',
    keywords: ['线条', '单线', '等距', '建筑', '线框', 'hairline', '极简线条', '描绘'],
    reason: '命中「线条/等距」信号 → T5 SVG 单线模板',
    aspect: '16:9',
  },
  {
    template: 'T8',
    engine: 'remotion-t8',
    keywords: ['网页', '动效卡片', 'GSAP', 'lottie', '界面动画', '交互动画', '宣传卡', '官网动效'],
    reason: '命中「网页动效」信号 → T8 GSAP×Lottie 模板',
    aspect: '16:9',
  },
  {
    template: 'T1',
    engine: 'remotion-t1',
    keywords: ['动力字', '标题', '文案', 'slogan', '信息图', 'kinetic', '字幕条', '口号', '海报字'],
    reason: '命中「动力字/标题」信号 → T1 动力字模板',
    aspect: '16:9',
  },
];

const DEFAULT_DURATIONS = { T1: 6, T2: 6, T3: 5, T4: 6, T5: 5, T6: 8, T7: 6, T8: 5, T9: 6, T10: 5 };

function detectAspect(text, requested) {
  if (requested && ['16:9', '9:16', '4:5', '1:1'].includes(requested)) return requested;
  if (/竖屏|9\s*:\s*16|手机全屏/.test(text)) return '9:16';
  if (/1\s*:\s*1|方形|正方形/.test(text)) return '1:1';
  return null;
}

function detectTheme(text) {
  if (/极光|青绿|aurora/.test(text)) return 'aurora';
  if (/克莱因|深蓝|klein/.test(text)) return 'klein';
  return 'obsidian';
}

function detectPersonality(text) {
  if (/活泼|弹性|playful|俏皮/.test(text)) return 'playful';
  if (/干脆|利落|snappy|快速|灵敏/.test(text)) return 'snappy';
  return 'premium';
}

function extractTitle(text) {
  const cleaned = text.replace(/^(帮我|请|做一条|做一个|做个|生成|制作)\s*/g, '').trim();
  const lines = cleaned.split(/[，,。.!！?？]/).map((s) => s.trim()).filter(Boolean);
  const t = (lines[0] ?? cleaned).slice(0, 28);
  return t || '未命名视频';
}

export function routeIntent(input = {}) {
  const text = String(input.text ?? input.prompt ?? '');
  const lower = text.toLowerCase();
  let best = null;
  let bestScore = 0;
  const scores = [];
  for (const rule of RULES) {
    let score = 0;
    const hits = [];
    for (const kw of rule.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.length >= 3 ? 2 : 1;
        hits.push(kw);
      }
    }
    scores.push({ template: rule.template, score, hits });
    if (score > bestScore) {
      bestScore = score;
      best = rule;
    }
  }
  if (!best || bestScore === 0) {
    best = RULES.find((r) => r.template === 'T1');
  }
  const aspect = detectAspect(text, input.aspect) ?? best.aspect ?? '16:9';
  const themeName = detectTheme(text);
  const personality = detectPersonality(text);
  const requestedDuration = Number(input.duration_s ?? input.duration ?? 0) || 0;
  const duration = requestedDuration > 0 ? Math.min(30, Math.max(1, requestedDuration)) : (DEFAULT_DURATIONS[best.template] ?? 6);
  const title = extractTitle(text);
  const { width, height } = resolveSize({ aspect });

  const meta = {
    title,
    aspect,
    width,
    height,
    fps: 30,
    theme: THEMES[themeName],
    motionPreset: personality,
  };
  const audio = {
    source: { kind: 'synth', synthPattern: 'drums-chords' },
    bpm: 112,
    beat_times: [],
    subtitles: [],
    target_lufs: -14,
    fade_in_s: 0.15,
    fade_out_s: 0.3,
  };

  let scenes;
  let content = {};
  let params = {};
  const dur = Math.max(1, duration);
  if (best.template === 'T1') {
    const d1 = +(dur * 0.43).toFixed(2);
    const d2 = +(dur * 0.37).toFixed(2);
    const d3 = +(dur - d1 - d2 + 0.4).toFixed(2); // 含 fade 重叠补偿
    scenes = [
      { id: 's1-title', engine: 'remotion-t1', duration_s: d1, transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'title' }, content: { kicker: 'MOTION STUDIO', title: `${title}\n`, subtitle: '先把重要的事，做完。' } },
      { id: 's2-cards', engine: 'remotion-t1', duration_s: d2, transition: { type: 'fade', duration_s: 0.4 }, camera: { type: 'static' }, params: { variant: 'cards', heading: '今日概览', footnote: '完成，比完美更重要。', cards: [
        { label: '今日完成', value: 12, suffix: ' 项', note: '超过昨日四成' },
        { label: '深度专注', value: 94, suffix: '%', note: '无干扰时段占比' },
        { label: '待处理', value: 3, suffix: ' 项', note: '只留三件就够' },
      ] }, content: {} },
      { id: 's3-slogan', engine: 'remotion-t1', duration_s: Math.max(0.6, d3), transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'slogan' }, content: { slogan: '少而重要', subline: '把注意力，花在值得的地方', footer: 'MOTION STUDIO' } },
    ];
  } else if (best.template === 'T6') {
    scenes = [{ id: 'main', engine: 'remotion-t6', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'captions' }, content: {
      topicKicker: 'TALKING HEAD',
      topicTitle: title,
      topicSub: '竖屏口播',
      words: [],
      segments: [],
      beat_times: [],
      creditText: '',
      captionsFallback: '',
    } }];
    audio.source = { kind: 'synth', synthPattern: 'drums' };
  } else if (best.template === 'T2') {
    scenes = [{ id: 'main', engine: 'remotion-t2', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: {}, content: { title: '精密镜头组 · 解剖', subtitle: '合拢 — 爆炸拆解 — 复位' } }];
  } else if (best.template === 'T3') {
    scenes = [{ id: 'main', engine: 'remotion-t3', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: {}, content: { title: '真实碰撞 · 粒子辉光' } }];
  } else if (best.template === 'T4') {
    scenes = [{ id: 'main', engine: 'manim', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { kind: 'fourier', title: '傅里叶级数', subtitle: '圆周叠加 · 绘出任意波形', formula: 'Σ 圆周转动之和 → 任意形状', amplitudes: [1.9, 0.62, 0.3, 0.16, 0.08], frequencies: [1, 2, 3, 4, 5] }, content: {} }];
  } else if (best.template === 'T5') {
    scenes = [{ id: 'main', engine: 'remotion-t5', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { seed: 7 }, content: { caption: '等距线条 · 单线描绘' } }];
  } else if (best.template === 'T7') {
    scenes = [{ id: 'main', engine: 'remotion-t7', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { variant: 'forensics' }, content: { title: '机器取证 · 分镜拆解', shots: [], beat_times: [], accent_times: [], promptLines: [], bpm: null, mediaLine: '', cutLine: '', footNote: '' } }];
  } else if (best.template === 'T10') {
    scenes = [{ id: 'main', engine: 'blender', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { glb: 'samples/sculta/t9_assembly.glb', engine: 'BLENDER_EEVEE_NEXT', samples: 8, threads: 6, timeout_s: 30, native_timeout_s: 300, fallback_engine: 'sculta-cad' }, content: { title: 'Blender 原生光追 · 摄影棚渲染', subtitle: 'Sculta CAD → Blender Native' } }];
  } else if (best.template === 'T9') {
    scenes = [{ id: 'main', engine: 'sculta-cad', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: { script: 'samples/sculta/t9_assembly.sculta', explode: { start: 56, duration: 52, hold: 44, collapse: 28 } }, content: { title: '参数化 CAD · 硬表面建模', subtitle: 'Sculta 编译 → 爆炸拆解', partLabels: { base_plate: '底板 · 四角沉孔 + 中央通孔', flange_hub: '法兰盘 · 六孔阵列 + 倒角', spur_gear: '黄铜齿轮 · 18齿 + 减重孔' } } }];
  } else if (best.template === 'T8') {
    scenes = [{ id: 'main', engine: 'remotion-t8', duration_s: dur, transition: { type: 'cut' }, camera: { type: 'static' }, params: {}, content: {} }];
  }

  const manifest = { schemaVersion: 1, meta, audio, scenes };
  assertValidManifest(manifest);
  return {
    template: best.template,
    engine: best.engine,
    reason: bestScore > 0 ? best.reason : '未命中强信号，默认回退 T1 动力字模板',
    confidence: bestScore > 0 ? Math.min(0.98, 0.55 + bestScore * 0.12) : 0.4,
    scores: scores.filter((s) => s.score > 0),
    themeName,
    personality,
    manifest,
  };
}
