// T7 取证可视化：左侧原片关键帧（含 10% 网格 HUD）同步播放，右侧滚动取证卡片
// （分镜切点 / 动作分档 / BPM 节拍闪点 / 分段 Prompt）。全部逐帧函数驱动，确定性。
import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

const FONT = '"Noto Sans CJK SC","Noto Sans SC",sans-serif';

function GridHud() {
  const lines = [];
  for (let p = 10; p < 100; p += 10) {
    lines.push(<line key={`v${p}`} x1={`${p}%`} y1="0" x2={`${p}%`} y2="100%" stroke="rgba(255,255,255,0.22)" strokeWidth="1" vectorEffect="non-scaling-stroke" />);
    lines.push(<line key={`h${p}`} x1="0" y1={`${p}%`} x2="100%" y2={`${p}%`} stroke="rgba(255,255,255,0.22)" strokeWidth="1" vectorEffect="non-scaling-stroke" />);
  }
  const labels = [];
  for (let p = 10; p < 100; p += 10) {
    labels.push(<text key={`tx${p}`} x={`${p}%`} y="1.9" fill="#fff" fontSize="1.5" fontFamily="monospace" textAnchor="middle" vectorEffect="non-scaling-stroke">{p}</text>);
    labels.push(<text key={`ty${p}`} x="0.8" y={`${p}%`} fill="#fff" fontSize="1.5" fontFamily="monospace" vectorEffect="non-scaling-stroke">{p}</text>);
  }
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      {lines}{labels}
    </svg>
  );
}

export const T7Scene = (props) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const theme = props.theme ?? { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' };
  const shots = props.shots ?? [];
  const beats = props.beat_times ?? [];
  const accents = props.accent_times ?? [];
  const promptLines = props.promptLines ?? [];

  const shotIdx = shots.reduce((acc, s, i) => (t >= s.start_s ? i : acc), 0);
  const shot = shots[shotIdx] ?? shots[0];
  const shotP = shot ? interpolate(t, [shot.start_s, shot.start_s + 0.5], [0, 1], { easing: Easing.bezier(0, 0, 0.2, 1), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;

  const lastBeat = [...beats].reverse().find((b) => b <= t);
  const beatPulse = lastBeat === undefined ? 0 : Math.exp(-(t - lastBeat) * 6);
  const lastAccent = [...accents].reverse().find((b) => b <= t);
  const accentPulse = lastAccent === undefined ? 0 : Math.exp(-(t - lastAccent) * 5);
  const bpmFlash = Math.max(beatPulse * 0.55, accentPulse);

  const scrollY = interpolate(frame, [20, 165], [0, -86], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.4, 0, 0.2, 1) });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: FONT }}>
      <AbsoluteFill style={{ background: `radial-gradient(1000px 600px at 18% 8%, ${theme.accent}14, transparent 60%), linear-gradient(180deg, #10141d 0%, ${theme.bg} 70%)` }} />
      <div style={{ position: 'absolute', top: 40, left: 56, right: 56 }}>
        <div style={{ color: theme.accent, fontSize: 19, letterSpacing: '0.38em', fontWeight: 700 }}>REFERENCE FORENSICS</div>
        <div style={{ color: theme.fg, fontSize: 36, fontWeight: 800, marginTop: 8 }}>{props.title ?? '机器取证 · 分镜拆解'}</div>
      </div>

      {/* 左侧原片帧 + 网格 HUD */}
      <div style={{ position: 'absolute', left: 56, top: 150, width: 640, height: 360, borderRadius: 22, overflow: 'hidden', border: `1px solid ${theme.accent}66`, boxShadow: '0 24px 60px rgba(0,0,0,0.45)' }}>
        {shot?.gridImage ? <Img src={staticFile(shot.gridImage)} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 + shotP * 0.65 }} /> : null}
        <GridHud />
        <div style={{ position: 'absolute', left: 14, top: 12, backgroundColor: 'rgba(8,10,14,0.78)', borderRadius: 999, padding: '6px 14px', color: theme.accent2, fontSize: 18, fontWeight: 700 }}>
          SHOT {String((shot?.shot ?? 1)).padStart(2, '0')} · {shot ? `${shot.start_s.toFixed(1)}–${shot.end_s.toFixed(1)}s` : ''}
        </div>
        <div style={{ position: 'absolute', right: 14, bottom: 12, backgroundColor: 'rgba(8,10,14,0.78)', borderRadius: 999, padding: '6px 14px', color: theme.fg, fontSize: 18, fontFamily: 'monospace' }}>
          t={t.toFixed(2)}s
        </div>
      </div>
      <div style={{ position: 'absolute', left: 56, top: 526, width: 640, color: theme.muted, fontSize: 20, lineHeight: 1.5 }}>
        左为原片帧（10%网格），右为取证面板。
      </div>

      {/* 右侧滚动取证面板 */}
      <div style={{ position: 'absolute', left: 720, top: 150, width: 504, height: 552, backgroundColor: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 22, overflow: 'hidden' }}>
        <div style={{ transform: `translateY(${scrollY}px)`, padding: '18px 24px 24px' }}>
          <div style={{ color: theme.muted, fontSize: 16, letterSpacing: '0.3em' }}>MEDIA</div>
          <div style={{ color: theme.fg, fontSize: 26, fontWeight: 700, marginTop: 8, fontFamily: 'monospace' }}>
            {props.mediaLine ?? '1280x720 · 30fps · 6.00s'}
          </div>
          <div style={{ color: theme.muted, fontSize: 20, marginTop: 6 }}>{props.cutLine ?? '切点 —'}</div>

          <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 16, height: 16, borderRadius: '50%', backgroundColor: theme.accent2, opacity: 0.25 + bpmFlash * 0.75, transform: `scale(${1 + bpmFlash * 0.7})` }} />
            <div style={{ color: theme.fg, fontSize: 30, fontWeight: 800, fontFamily: 'monospace' }}>{props.bpm ? `${props.bpm} BPM` : 'BPM —'}</div>
            <div style={{ color: theme.muted, fontSize: 18 }}>节拍 {beats.length} · 强拍 {accents.length}</div>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {beats.map((b, i) => (
              <div key={i} style={{ width: 16, height: 8, borderRadius: 4, backgroundColor: t >= b ? theme.accent : 'rgba(255,255,255,0.18)', opacity: t >= b ? 1 : 1 }} />
            ))}
          </div>

          <div style={{ color: theme.muted, fontSize: 16, letterSpacing: '0.3em', marginTop: 18 }}>SHOTS</div>
          {shots.map((s, i) => (
            <div key={i} style={{ marginTop: 14, backgroundColor: i === shotIdx ? `${theme.accent}22` : 'rgba(255,255,255,0.03)', border: `1px solid ${i === shotIdx ? theme.accent : 'rgba(255,255,255,0.08)'}`, borderRadius: 16, padding: '14px 18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ color: theme.fg, fontSize: 22, fontWeight: 700 }}>镜头 {String(s.shot).padStart(2, '0')}</span>
                <span style={{ color: s.tier === 'high_action' ? theme.accent2 : theme.accent, fontSize: 19, fontWeight: 700, fontFamily: 'monospace' }}>
                  {s.tier === 'high_action' ? 'high_action 强动词' : 'micro_motion 微动'}
                </span>
              </div>
              <div style={{ color: theme.muted, fontSize: 18, marginTop: 6, fontFamily: 'monospace' }}>
                {s.start_s.toFixed(1)}–{s.end_s.toFixed(1)}s · 运动强度 {s.motion_strength}
              </div>
            </div>
          ))}

          <div style={{ color: theme.muted, fontSize: 16, letterSpacing: '0.3em', marginTop: 18 }}>REPLICATION PROMPT · seg_{String(shot?.shot ?? 1).padStart(2, '0')}</div>
          <div style={{ marginTop: 12, backgroundColor: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: '12px 16px' }}>
            {((props.promptByShot?.[String(shot?.shot ?? 1)] ?? promptLines).slice(0, 4)).map((line, i) => (
              <div key={i} style={{ color: theme.fg, fontSize: 16.5, lineHeight: 1.4, fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>{line}</div>
            ))}
            <div style={{ color: theme.muted, fontSize: 15, marginTop: 6, fontFamily: 'monospace' }}>…</div>
          </div>
          <div style={{ color: theme.muted, fontSize: 17, marginTop: 18, lineHeight: 1.6 }}>{props.footNote ?? ''}</div>
        </div>
      </div>

      <div style={{ position: 'absolute', left: 56, bottom: 34, width: 640, color: theme.muted, fontSize: 17, opacity: 0.85, paddingRight: 12 }}>
        机器取证 → manifest → 分段提示词包（无生成账号时以提示词包交付，不冒充已生成）
      </div>
      <span style={{ display: 'none' }}>{`${width}x${height}`}</span>
    </AbsoluteFill>
  );
};
