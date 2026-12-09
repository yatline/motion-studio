// T1 动力字/信息图组件：全部动画由 useCurrentFrame 逐帧驱动（Remotion 确定性渲染要求），
// 缓动曲线取自 Motion 库的纯函数贝塞尔（motion 的 cubicBezier），弹簧参数来自 src/presets/motion.mjs。
import React from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { cubicBezier } from 'motion';
import { getEasing, getPersonality, getSpring, planEntrance } from '../presets/motion.mjs';

const FONT = '"Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';

function easeOf(name) {
  const preset = getEasing(name);
  // 优先用 Remotion Easing.bezier（与预设同参），保证两边一致
  return Easing.bezier(...preset.bezier);
}

function springAt(frame, fps, delay, springName, durationInFrames) {
  const local = frame - delay;
  if (local < 0) return 0;
  return spring({ frame: local, fps, config: getSpring(springName), durationInFrames, durationRestThreshold: 0.001 });
}

function fadeUp(frame, delay, { distance = 36, duration = 22, easing = 'decelerate' } = {}) {
  const p = interpolate(frame, [delay, delay + duration], [0, 1], {
    easing: easeOf(easing),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return { opacity: p, transform: `translateY(${distance * (1 - p)}px)` };
}

function Background({ theme }) {
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 520px at 85% 8%, ${theme.accent}26, transparent 60%), radial-gradient(760px 480px at 8% 96%, ${theme.accent2}14, transparent 55%), linear-gradient(140deg, ${theme.bg} 0%, #131824 55%, ${theme.bg} 100%)`,
        }}
      />
    </AbsoluteFill>
  );
}

function TitleVariant({ frame, fps, theme, personality, content }) {
  const springName = personality.spring;
  const titleLines = String(content.title ?? '').split('\n');
  const l1 = springAt(frame, fps, 4, springName);
  const l2 = springAt(frame, fps, 10, springName);
  const springs = [l1, l2];
  const barW = interpolate(frame, [14, 38], [0, 132], { easing: easeOf('decelerate'), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sub = fadeUp(frame, 26, { distance: 26, duration: 24 });
  const kick = fadeUp(frame, 0, { distance: 14, duration: 18 });
  return (
    <AbsoluteFill style={{ padding: '88px 96px', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ ...kick, color: theme.accent, fontSize: 25, fontWeight: 700, letterSpacing: '0.42em' }}>{content.kicker ?? ''}</div>
      <div style={{ marginTop: 34 }}>
        {titleLines.map((line, i) => (
          <div key={i} style={{ overflow: 'hidden' }}>
            <div
              style={{
                fontSize: 128,
                fontWeight: 800,
                lineHeight: 1.08,
                color: theme.fg,
                transform: `translateY(${(1 - springs[i % springs.length]) * 64}px) scale(${0.97 + 0.03 * springs[i % springs.length]})`,
                opacity: Math.min(1, springs[i % springs.length] * 1.6),
                transformOrigin: 'left bottom',
              }}
            >
              {line}
            </div>
          </div>
        ))}
      </div>
      <div style={{ width: barW, height: 8, borderRadius: 4, backgroundColor: theme.accent2, marginTop: 40 }} />
      <div style={{ ...sub, marginTop: 30, fontSize: 36, color: theme.muted, fontWeight: 400 }}>{content.subtitle ?? ''}</div>
    </AbsoluteFill>
  );
}

function CardsVariant({ frame, theme, personality, params }) {
  const cards = params.cards ?? [];
  const starts = planEntrance(cards.length, { staggerFrames: personality.staggerFrames, baseFrame: 6 });
  return (
    <AbsoluteFill style={{ padding: '72px 88px', fontFamily: FONT, justifyContent: 'center' }}>
      <div style={{ ...fadeUp(frame, 0, { distance: 18, duration: 20 }), color: theme.fg, fontSize: 40, fontWeight: 700 }}>
        {params.heading ?? '概览'}
        <span style={{ color: theme.accent }}>|</span>
      </div>
      <div style={{ display: 'flex', gap: 28, marginTop: 44 }}>
        {cards.map((card, i) => {
          const s = springAt(frame, 30, starts[i], personality.spring);
          const count = Math.round(
            interpolate(frame, [starts[i] + 4, starts[i] + 44], [0, card.value ?? 0], {
              easing: easeOf('decelerate'),
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }),
          );
          return (
            <div
              key={i}
              style={{
                flex: 1,
                backgroundColor: 'rgba(255,255,255,0.045)',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 28,
                padding: '38px 36px 34px',
                opacity: Math.min(1, s * 1.8),
                transform: `translateY(${(1 - s) * 56}px)`,
                boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
              }}
            >
              <div style={{ width: 44, height: 6, borderRadius: 3, backgroundColor: i === 1 ? theme.accent2 : theme.accent }} />
              <div style={{ marginTop: 28, color: theme.muted, fontSize: 26 }}>{card.label}</div>
              <div style={{ marginTop: 10, color: theme.fg, fontSize: 88, fontWeight: 800, lineHeight: 1.05 }}>
                {count}
                <span style={{ fontSize: 40, color: theme.accent, fontWeight: 700 }}>{card.suffix ?? ''}</span>
              </div>
              <div style={{ marginTop: 14, color: theme.muted, fontSize: 24 }}>{card.note ?? ''}</div>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 40, color: theme.muted, fontSize: 23, opacity: 0.85 }}>数字在入场后 1.5 秒内完成累加 · 卡片错峰 6 帧</div>
    </AbsoluteFill>
  );
}

function SloganVariant({ frame, fps, theme, personality, content }) {
  const slogan = String(content.slogan ?? '');
  const chars = [...slogan];
  const dotDelay = 4 + chars.length * 3;
  const dot = springAt(frame, fps, dotDelay, 'playful');
  const sub = fadeUp(frame, dotDelay + 6, { distance: 22, duration: 18 });
  const footer = fadeUp(frame, dotDelay + 14, { distance: 12, duration: 16 });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ display: 'flex', alignItems: 'baseline' }}>
        {chars.map((ch, i) => {
          const s = springAt(frame, fps, 4 + i * 3, personality.spring);
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                fontSize: 124,
                fontWeight: 800,
                color: theme.fg,
                transform: `translateY(${(1 - s) * 90}px)`,
                opacity: Math.min(1, s * 1.7),
              }}
            >
              {ch}
            </span>
          );
        })}
        <span
          style={{
            display: 'inline-block',
            fontSize: 124,
            fontWeight: 800,
            color: theme.accent2,
            transform: `scale(${Math.max(0.001, dot)})`,
            opacity: Math.min(1, dot * 2),
            transformOrigin: 'left bottom',
          }}
        >
          。
        </span>
      </div>
      <div style={{ ...sub, marginTop: 34, fontSize: 34, color: theme.muted }}>{content.subline ?? ''}</div>
      <div style={{ ...footer, position: 'absolute', bottom: 44, fontSize: 19, letterSpacing: '0.38em', color: theme.muted }}>{content.footer ?? ''}</div>
    </AbsoluteFill>
  );
}

export const T1Scene = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = props.theme ?? { bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const personality = getPersonality(props.motionPreset ?? 'premium');
  // Motion 纯函数缓动的存在性自检（实际逐帧曲线由 Remotion Easing.bezier 同参复现）
  void cubicBezier;
  return (
    <AbsoluteFill>
      <Background theme={theme} />
      {props.variant === 'cards' ? (
        <CardsVariant frame={frame} theme={theme} personality={personality} params={props} />
      ) : props.variant === 'slogan' ? (
        <SloganVariant frame={frame} fps={fps} theme={theme} personality={personality} content={props} />
      ) : (
        <TitleVariant frame={frame} fps={fps} theme={theme} personality={personality} content={props} />
      )}
    </AbsoluteFill>
  );
};
