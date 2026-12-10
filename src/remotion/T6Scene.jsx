// T6 竖屏口播卡点字幕：顶部主题卡 + 中部声波可视化 + 底部安全区毛玻璃胶囊逐词卡拉OK高亮。
// 全部逐帧确定性：词高亮由词级时间戳驱动，声波/辉光脉冲由 beat_times 驱动，禁止 rAF 型动画。
import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = '"Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';

// 确定性伪随机（种子化，随 bar 下标变化）
function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function capitalizeFirst(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export const T6Scene = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const theme = props.theme ?? { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const words = props.words ?? [];
  const segments = props.segments ?? [];
  const beats = props.beat_times ?? [];

  // 当前分句：包含 t 的分句；无则回退到最近开始过的分句（字幕保底显示）
  const activeSeg = [...segments].reverse().find((s) => t >= s.start_s) ?? segments[0] ?? null;
  const segWords = activeSeg ? words.filter((w) => w.start_s >= activeSeg.start_s - 1e-6 && w.start_s <= activeSeg.end_s + 1e-6) : [];
  const activeWordIdx = segWords.findIndex((w) => t >= w.start_s && t < w.end_s);
  // WP3 去重：中部只展示当前朗读的 3–5 词焦点窗口（随句滑动），胶囊为 8 词滑动窗口，杜绝整句上下重复
  const nextIdx = activeWordIdx >= 0 ? activeWordIdx : segWords.findIndex((w) => t < w.start_s);
  const anchorIdx = activeWordIdx >= 0 ? activeWordIdx : nextIdx === -1 ? segWords.length - 1 : nextIdx;
  const clampWindow = (size, before) => Math.min(Math.max(0, anchorIdx - before), Math.max(0, segWords.length - size));
  const focusStart = segWords.length ? clampWindow(5, 1) : 0;
  const capStart = segWords.length ? clampWindow(8, 2) : 0;
  const focusWords = segWords.slice(focusStart, focusStart + 5);
  const capWords = segWords.slice(capStart, capStart + 8);

  // 节拍脉冲：距上一拍的衰减（呼吸感），无拍时为 0
  const lastBeat = [...beats].reverse().find((b) => b <= t);
  const pulse = lastBeat === undefined ? 0 : Math.exp(-(t - lastBeat) * 5);
  const speaking = activeWordIdx >= 0;

  // 声波：说话时包络打开，停顿处收低；中心声波随节拍轻跳
  const bars = 44;
  const barEls = [];
  for (let i = 0; i < bars; i++) {
    const centerDist = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
    const base = 0.18 + 0.82 * hash01(i * 3 + Math.floor(t * 6) * 0); // 静态形态由 t 的量化步进轻微变化
    const step = Math.floor(t * 5);
    const amp = (0.25 + 0.75 * hash01(i * 7 + step * 13)) * (speaking ? 1 : 0.25) * (1 - centerDist * 0.35);
    const h = 14 + amp * 300 * (0.55 + 0.45 * base) + pulse * 30 * (1 - centerDist);
    barEls.push(
      <div
        key={i}
        style={{
          width: 11,
          height: Math.round(h),
          borderRadius: 6,
          backgroundColor: centerDist < 0.3 ? theme.accent2 : theme.accent,
          opacity: speaking ? 0.55 + 0.45 * amp : 0.3,
        }}
      />,
    );
  }

  const introP = interpolate(frame, [0, 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const topic = props.topicTitle ?? 'Ask not what your\ncountry can do for you.';
  const topicLines = String(topic).split('\n');

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: FONT }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(820px 620px at 50% 18%, ${theme.accent}${speaking ? '30' : '1d'}, transparent 62%), radial-gradient(700px 520px at 85% 88%, ${theme.accent2}12, transparent 58%), linear-gradient(180deg, #11151f 0%, ${theme.bg} 52%, #090b10 100%)`,
        }}
      />
      {/* 节拍呼吸辉光环 */}
      <div
        style={{
          position: 'absolute',
          top: 545,
          left: '50%',
          width: 580,
          height: 580,
          marginLeft: -290,
          borderRadius: '50%',
          border: `2px solid ${theme.accent}55`,
          opacity: 0.25 + pulse * 0.6,
          transform: `scale(${0.92 + pulse * 0.1})`,
        }}
      />

      {/* 上方主题卡 */}
      <div style={{ position: 'absolute', top: 128, left: 64, right: 64, opacity: introP, transform: `translateY(${(1 - introP) * 34}px)` }}>
        <div style={{ color: theme.accent, fontSize: 25, fontWeight: 700, letterSpacing: '0.34em' }}>{props.topicKicker ?? 'SPEECH'}</div>
        <div style={{ marginTop: 26, backgroundColor: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 32, padding: '40px 44px', boxShadow: '0 28px 70px rgba(0,0,0,0.4)' }}>
          {topicLines.map((line, i) => (
            <div key={i} style={{ fontSize: 62, fontWeight: 800, lineHeight: 1.18, color: theme.fg }}>{line}</div>
          ))}
          <div style={{ marginTop: 22, fontSize: 27, color: theme.muted }}>{props.topicSub ?? ''}</div>
        </div>
      </div>

      {/* 中部声波 */}
      <div style={{ position: 'absolute', top: 715, left: 0, right: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 9, height: 330 }}>
        {barEls}
      </div>
      <div style={{ position: 'absolute', top: 1075, left: 64, right: 64, textAlign: 'center', color: theme.muted, fontSize: 24, letterSpacing: '0.3em' }}>
        {speaking ? 'SPEAKING' : '—'}
      </div>

      {/* 中部焦点大字：只显示当前朗读的 3–5 词窗口，随句切换（WP3 去重） */}
      <div style={{ position: 'absolute', top: 1195, left: 84, right: 84, textAlign: 'center', fontSize: 64, fontWeight: 700, lineHeight: 1.35 }}>
        {focusWords.map((w, i) => {
          const gi = focusStart + i;
          const isActive = gi === activeWordIdx;
          const done = t >= w.end_s;
          return (
            <span key={i} style={{ color: isActive ? theme.accent2 : done ? theme.fg : theme.muted, opacity: isActive || done ? 1 : 0.5 }}>
              {gi === 0 ? capitalizeFirst(w.word) : w.word}{' '}
            </span>
          );
        })}
      </div>

      {/* 底部黄金安全区：毛玻璃胶囊逐词字幕 */}
      <div
        style={{
          position: 'absolute',
          left: 52,
          right: 52,
          bottom: 128,
          backgroundColor: 'rgba(16,20,28,0.72)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 44,
          padding: '34px 42px 38px',
          backdropFilter: 'blur(6px)',
          boxShadow: '0 30px 80px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 4px' }}>
          {capWords.map((w, ci) => {
            const i = capStart + ci;
            const isActive = i === activeWordIdx;
            const done = t >= w.end_s;
            const progress = isActive ? Math.min(1, Math.max(0, (t - w.start_s) / Math.max(0.001, w.end_s - w.start_s))) : 0;
            const scale = isActive ? 1 + 0.1 * Math.sin(progress * Math.PI) : 1;
            const display = i === 0 ? capitalizeFirst(w.word) : w.word;
            const soon = !isActive && !done && t < w.start_s && w.start_s - t <= 0.18;
            return (
              <span
                key={i}
                style={{
                  fontSize: 46,
                  fontWeight: isActive ? 800 : 600,
                  lineHeight: 1.25,
                  padding: isActive ? '2px 16px' : '2px 6px',
                  borderRadius: 999,
                  backgroundColor: isActive ? theme.accent2 : 'transparent',
                  color: isActive ? '#14100A' : soon ? theme.accent : done ? theme.fg : theme.muted,
                  opacity: isActive || done ? 1 : 0.62,
                  transform: `scale(${scale})`,
                  display: 'inline-block',
                }}
              >
                {display}
              </span>
            );
          })}
          {!segWords.length ? <span style={{ fontSize: 42, color: theme.muted }}>{props.captionsFallback ?? ''}</span> : null}
        </div>
      </div>

      {props.creditText ? (
        <div style={{ position: 'absolute', bottom: 52, left: 0, right: 0, textAlign: 'center', fontSize: 20, color: theme.muted, opacity: 0.8 }}>{props.creditText}</div>
      ) : null}
    </AbsoluteFill>
  );
};
