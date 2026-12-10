// T5 SVG Hairline：等距线条建筑群，strokeDashoffset 逐帧渐进描绘 + 镜头巡演（特写→全景）。
// 全部由 frame 驱动（确定性），路径长度归一 pathLength=100 与描绘进度解耦。
import React, { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISO_PX = 42;
const iso = (x, y, z) => [(x - y) * 0.866 * ISO_PX, ((x + y) * 0.5 - z) * ISO_PX];

function buildScene(seed) {
  const rand = mulberry32(seed);
  const edges = [];
  let order = 0;
  const push = (a, b, kind, width = 2.2) => edges.push({ a, b, kind, width, order: order++ });
  // 地面网格
  for (let g = -6; g <= 6; g += 2) {
    push(iso(g, -6, 0), iso(g, 6, 0), 'grid', 1.1);
    push(iso(-6, g, 0), iso(6, g, 0), 'grid', 1.1);
  }
  // 建筑群
  const buildings = [];
  const spots = [];
  for (let bx = -5; bx <= 5; bx += 2.5) for (let by = -5; by <= 5; by += 2.5) spots.push([bx, by]);
  // 确定性洗牌取前 9 个位置（英雄建筑固定在中心附近）
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const chosen = spots.slice(0, 9);
  chosen.forEach(([cx, cy], bi) => {
    const w = 1.1 + rand() * 0.7;
    const d = 1.1 + rand() * 0.7;
    const h = bi === 0 ? 4.6 : 1.4 + rand() * 2.6;
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
    const base = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]];
    const top = base.map(([x, y]) => [x, y, h]);
    const kind = bi === 0 ? 'hero' : 'bldg';
    for (let i = 0; i < 4; i++) {
      push(iso(...base[i]), iso(...base[(i + 1) % 4]), kind, kind === 'hero' ? 3 : 2.2);
      push(iso(...top[i]), iso(...top[(i + 1) % 4]), kind, kind === 'hero' ? 3 : 2.2);
      push(iso(...base[i]), iso(...top[i]), kind, kind === 'hero' ? 3 : 2.2);
    }
    // 顶部十字天线（仅英雄建筑）
    if (bi === 0) {
      push(iso(cx, cy, h), iso(cx, cy, h + 1.3), 'hero', 2.6);
      push(iso(cx - 0.5, cy, h + 1.3), iso(cx + 0.5, cy, h + 1.3), 'hero', 2.2);
    }
    buildings.push({ cx, cy, h, center: iso(cx, cy, h / 2) });
  });
  return { edges, buildings, hero: buildings[0] };
}

// 相机巡演关键帧：[帧, scale, tx, ty]
const TOUR = [
  [0, 2.05, 0, 60],
  [45, 2.05, 0, 60],
  [80, 1.35, 60, 6],
  [110, 0.95, 0, -34],
  [150, 0.88, 0, -42],
];

function tourAt(frame) {
  for (let i = 1; i < TOUR.length; i++) {
    const [f1, s1, x1, y1] = TOUR[i - 1];
    const [f2, s2, x2, y2] = TOUR[i];
    if (frame <= f2) {
      const p = Easing.bezier(0.4, 0, 0.2, 1)((frame - f1) / (f2 - f1));
      return { scale: s1 + (s2 - s1) * p, tx: x1 + (x2 - x1) * p, ty: y1 + (y2 - y1) * p };
    }
  }
  return { scale: 1, tx: 0, ty: 0 };
}

export const T5Scene = (props) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const theme = props.theme ?? { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const { edges, hero } = useMemo(() => buildScene(props.seed ?? 7), [props.seed]);
  const { scale, tx, ty } = tourAt(frame);
  const cx = width / 2;
  const cy = height / 2 + 90;
  // 以英雄建筑为巡演初期焦点：平移使英雄点靠画面中心
  const focusX = -hero.center[0] * 1.0;
  const focusY = -hero.center[1] * 1.0;
  const focusBlend = interpolate(frame, [45, 110], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const transform = `translate(${cx + tx + focusX * focusBlend} ${cy + ty + focusY * focusBlend}) scale(${scale})`;
  const chipP = interpolate(frame, [86, 108], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sunP = interpolate(frame, [18, 58], [0, 1], { easing: Easing.bezier(0, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const captionP = interpolate(frame, [112, 136], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const renderPath = (e, ghost) => {
    const start = 6 + e.order * 0.55;
    const p = interpolate(frame, [start, start + 20], [0, 1], { easing: Easing.bezier(0, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const stroke = e.kind === 'hero' ? theme.accent2 : e.kind === 'grid' ? theme.accent : theme.fg;
    return (
      <line
        key={`${e.order}-${ghost}`}
        x1={e.a[0]} y1={e.a[1]} x2={e.b[0]} y2={e.b[1]}
        stroke={stroke}
        strokeWidth={e.width * (ghost ? 2.6 : 1)}
        strokeLinecap="round"
        opacity={ghost ? 0.0 + p * 0.28 : e.kind === 'grid' ? 0.35 + p * 0.3 : 0.25 + p * 0.75}
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={100 * (1 - p)}
      />
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: '"Noto Sans CJK SC","Noto Sans SC",sans-serif' }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 600px at 78% 12%, ${theme.accent}1f, transparent 60%), linear-gradient(180deg, #10141d 0%, ${theme.bg} 70%)` }} />
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0 }}>
        <g transform={transform}>
          <circle cx={330} cy={-300} r={54} fill="none" stroke={theme.accent2} strokeWidth={2.4} pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - sunP)} opacity={0.35 + sunP * 0.6} />
          <circle cx={330} cy={-300} r={54} fill="none" stroke={theme.accent2} strokeWidth={7} pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - sunP)} opacity={sunP * 0.16} />
          {edges.map((e) => renderPath(e, true))}
          {edges.map((e) => renderPath(e, false))}
        </g>
      </svg>
      <div style={{ position: 'absolute', top: 44, left: 56, opacity: chipP, zIndex: 5 }}>
        <div style={{ color: theme.muted, fontSize: 17, letterSpacing: '0.34em' }}>MOTION STUDY</div>
        <div style={{ color: theme.fg, fontSize: 30, fontWeight: 800, marginTop: 6 }}>等距线条 · 单线描绘</div>
      </div>
      <div style={{ position: 'absolute', left: 56, bottom: 48, opacity: captionP }}>
        <div style={{ color: theme.muted, fontSize: 21, letterSpacing: '0.34em' }}>FIG. 05 — ISOMETRIC LINE STUDY</div>
        <div style={{ color: theme.fg, fontSize: 34, fontWeight: 700, marginTop: 10 }}>{props.caption ?? '等距线条 · 单线描绘'}</div>
      </div>
    </AbsoluteFill>
  );
};
