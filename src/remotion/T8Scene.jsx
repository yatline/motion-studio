// T8 GSAP 时间轴 + Lottie 矢量动画的确定性无头录制：
// React 只渲染空容器，DOM 内容由 effect 一次性构建；每帧用 gsap.globalTimeline 时间牌
// （timeline.time(t)）与 lottie.goToAndStop(frame, true) 逐帧步进，严禁实时计时器。
import React, { useEffect, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import gsap from 'gsap';
import lottie from 'lottie-web/build/player/lottie_light.js';

// 手工构建的真实 Lottie 数据：弹跳球（挤压拉伸）+ 扩散环 + 跟随轨迹点。
function buildLottieData() {
  const ballPos = [
    { t: 0, s: [150, 300] },
    { t: 38, s: [330, 120] },
    { t: 75, s: [500, 300] },
    { t: 112, s: [670, 150] },
    { t: 150, s: [850, 300] },
  ].map((k) => ({ t: k.t, s: [k.s[0], k.s[1], 0], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }));
  const ballScale = [
    { t: 0, s: [100, 100] },
    { t: 34, s: [86, 118] },
    { t: 42, s: [118, 80] },
    { t: 52, s: [100, 100] },
    { t: 71, s: [84, 120] },
    { t: 79, s: [120, 78] },
    { t: 90, s: [100, 100] },
    { t: 108, s: [86, 118] },
    { t: 116, s: [118, 80] },
    { t: 150, s: [100, 100] },
  ].map((k) => ({ t: k.t, s: [k.s[0], k.s[1], 100], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }));
  const shape = (fill, radius, asStroke = false) => ({
    ty: 'gr', np: 3,
    it: [
      { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [radius * 2, radius * 2] } },
      asStroke
        ? { ty: 'st', c: { a: 0, k: fill }, o: { a: 0, k: 100 }, w: { a: 0, k: 6 }, lc: 1, lj: 1 }
        : { ty: 'fl', c: { a: 0, k: fill }, o: { a: 0, k: 100 } },
      { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
    ],
  });
  const layer = (ind, nm, pos, scale, fill, radius, opacity = 100, asStroke = false) => ({
    ddd: 0, ind, ty: 4, nm,
    ks: {
      p: { a: 1, k: pos },
      a: { a: 0, k: [0, 0, 0] },
      s: Array.isArray(scale) ? { a: 1, k: scale } : scale,
      r: { a: 0, k: 0 },
      o: { a: 0, k: opacity },
    },
    ao: 0,
    shapes: [shape(fill, radius, asStroke)],
    ip: 0, op: 150, st: 0, bm: 0,
  });
  const trail = (lag) =>
    ballPos
      .map((k) => ({ t: Math.max(0, k.t - lag), s: k.s }))
      .filter((k, idx, arr) => arr.findIndex((x) => x.t === k.t) === idx)
      .map((k) => ({ t: k.t, s: [k.s[0], k.s[1], 0], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }));
  return {
    v: '5.7.4', fr: 30, ip: 0, op: 150, w: 1000, h: 600, nm: 't8-bounce', ddd: 0,
    assets: [],
    layers: [
      layer(4, 'trail-2', trail(10), { a: 0, k: [100, 100, 100] }, [0.36, 0.55, 1, 1], 13, 45),
      layer(3, 'trail-1', trail(5), { a: 0, k: [100, 100, 100] }, [0.94, 0.7, 0.29, 1], 19, 70),
      layer(2, 'ring', [{ t: 0, s: [500, 300, 0], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }, { t: 150, s: [500, 300, 0] }], [{ t: 0, s: [30, 30, 100], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }, { t: 75, s: [260, 260, 100], i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }, { t: 150, s: [60, 60, 100] }], [0.55, 0.7, 1, 1], 60, 80, true),
      layer(1, 'ball', ballPos, ballScale, [0.94, 0.7, 0.29, 1], 42),
    ],
  };
}

const CARD_HTML = `
  <div class="t8-card" style="position:absolute;left:72px;top:110px;width:520px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:36px;padding:46px 48px;box-shadow:0 30px 80px rgba(0,0,0,0.45);">
    <div class="t8-kicker" style="color:#5B8CFF;font-size:21px;font-weight:700;letter-spacing:0.38em;">MOTION REPORT</div>
    <div class="t8-title" style="color:#F2F4F8;font-size:64px;font-weight:800;line-height:1.15;margin-top:18px;">动效合成台</div>
    <div class="t8-sub" style="color:#9AA3B2;font-size:26px;margin-top:14px;line-height:1.5;">GSAP 时间轴编排 × Lottie 矢量层<br/>逐帧确定性渲染 · 无实时计时依赖</div>
    <div style="margin-top:38px;display:flex;flex-direction:column;gap:18px;">
      <div><div style="color:#9AA3B2;font-size:20px;margin-bottom:8px;">时间轴驱动 TIMELINE</div><div class="t8-barwrap" style="height:14px;border-radius:7px;background:rgba(255,255,255,0.08);overflow:hidden;"><div class="t8-bar" style="height:100%;width:100%;background:#5B8CFF;border-radius:7px;transform-origin:left;"></div></div></div>
      <div><div style="color:#9AA3B2;font-size:20px;margin-bottom:8px;">矢量层 VECTOR</div><div class="t8-barwrap" style="height:14px;border-radius:7px;background:rgba(255,255,255,0.08);overflow:hidden;"><div class="t8-bar" style="height:100%;width:100%;background:#F0B24A;border-radius:7px;transform-origin:left;"></div></div></div>
      <div><div style="color:#9AA3B2;font-size:20px;margin-bottom:8px;">确定性 DETERMINISTIC</div><div class="t8-barwrap" style="height:14px;border-radius:7px;background:rgba(255,255,255,0.08);overflow:hidden;"><div class="t8-bar" style="height:100%;width:100%;background:#7FE0C3;border-radius:7px;transform-origin:left;"></div></div></div>
    </div>
    <div class="t8-badge" style="display:inline-block;margin-top:40px;background:#F0B24A;color:#14100A;font-size:24px;font-weight:800;border-radius:999px;padding:12px 26px;">逐帧步进 · FRAME-STEPPED</div>
  </div>
  <div class="t8-lottie" style="position:absolute;right:36px;top:150px;width:640px;height:420px;"></div>
`;

export const T8Scene = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rootRef = useRef(null);
  const stateRef = useRef({ timeline: null, anim: null });

  useEffect(() => {
    const root = rootRef.current;
    if (!root || root.dataset.built) return;
    root.dataset.built = '1';
    root.style.position = 'absolute';
    root.style.inset = '0';
    root.innerHTML = CARD_HTML;
    const titleEl = root.querySelector('.t8-title');
    if (titleEl) {
      const text = titleEl.textContent;
      titleEl.innerHTML = [...text].map((ch) => `<span class="t8-char" style="display:inline-block;">${ch}</span>`).join('');
    }
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
    tl.fromTo('.t8-card', { y: 46, opacity: 0, scale: 0.97 }, { y: 0, opacity: 1, scale: 1, duration: 0.7, ease: 'power3.out' }, 0)
      .fromTo('.t8-kicker', { opacity: 0, x: -18 }, { opacity: 1, x: 0, duration: 0.4 }, 0.15)
      .fromTo('.t8-char', { y: 34, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.07, ease: 'back.out(1.6)' }, 0.25)
      .fromTo('.t8-sub', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.45 }, 0.65)
      .fromTo('.t8-bar', { scaleX: 0 }, { scaleX: 1, duration: 0.8, stagger: 0.18, ease: 'power2.inOut' }, 0.9)
      .fromTo('.t8-badge', { scale: 0, rotate: -8 }, { scale: 1, rotate: 0, duration: 0.55, ease: 'elastic.out(1, 0.55)' }, 1.9)
      .fromTo('.t8-lottie', { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.6 }, 0.35)
      .to({}, { duration: 0.4 }, 4.6);
    gsap.globalTimeline.timeScale(1);
    const container = root.querySelector('.t8-lottie');
    const anim = lottie.loadAnimation({
      container,
      renderer: 'svg',
      loop: false,
      autoplay: false,
      animationData: buildLottieData(),
    });
    stateRef.current = { timeline: tl, anim };
    return () => {
      tl.kill();
      anim.destroy();
      root.dataset.built = '';
      stateRef.current = { timeline: null, anim: null };
    };
  }, []);

  useEffect(() => {
    const { timeline, anim } = stateRef.current;
    if (timeline) timeline.time(frame / fps);
    if (anim) anim.goToAndStop(frame, true);
  }, [frame, fps]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0B0E14', fontFamily: '"Noto Sans CJK SC","Noto Sans SC",sans-serif', overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(900px 620px at 82% 10%, rgba(91,140,255,0.16), transparent 60%), radial-gradient(700px 500px at 8% 95%, rgba(240,178,74,0.08), transparent 55%), linear-gradient(180deg, #10141d 0%, #0B0E14 65%)' }} />
      <div ref={rootRef} />
    </AbsoluteFill>
  );
};
