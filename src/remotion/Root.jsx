import React from 'react';
import { Composition } from 'remotion';
import { T1Scene } from './T1Scene.jsx';
import { T6Scene } from './T6Scene.jsx';
import { T2Scene } from './T2Scene.jsx';
import { T3Scene } from './T3Scene.jsx';
import { T5Scene } from './T5Scene.jsx';
import { T8Scene } from './T8Scene.jsx';
import { T7Scene } from './T7Scene.jsx';
import { T9Scene } from './T9Scene.jsx';

export const Root = () => {
  return (
    <>
    <Composition
      id="T1Scene"
      component={T1Scene}
      durationInFrames={180}
      fps={30}
      width={1280}
      height={720}
      defaultProps={{
        variant: 'title',
        theme: { bg: '#0D1017', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
        motionPreset: 'premium',
        kicker: 'ATTENTION BUDGET',
        title: '注意力\n预算',
        subtitle: '先把重要的事，做完。',
        heading: '今日概览',
        cards: [],
        slogan: '少而重要',
        subline: '把注意力，花在值得的地方',
        footer: 'MOTION STUDIO · T1 KINETIC TYPE',
      }}
    />
    <Composition
      id="T6Scene"
      component={T6Scene}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{
        theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' },
        motionPreset: 'premium',
        topicKicker: 'SPEECH',
        topicTitle: 'Ask not what your\ncountry can do for you.',
        topicSub: '',
        words: [],
        segments: [],
        beat_times: [],
        creditText: '',
        captionsFallback: '',
      }}
    />

    <Composition id="T2Scene" component={T2Scene} durationInFrames={180} fps={30} width={1280} height={720} defaultProps={{ theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' }, title: '精密镜头组 · 解剖', subtitle: '合拢 — 爆炸拆解 — 复位' }} />
    <Composition id="T3Scene" component={T3Scene} durationInFrames={150} fps={30} width={1280} height={720} defaultProps={{ theme: { bg: '#07090E', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' }, title: '真实碰撞 · 粒子辉光', usePostfx: true }} />
    <Composition id="T5Scene" component={T5Scene} durationInFrames={150} fps={30} width={1280} height={720} defaultProps={{ theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' }, seed: 7, caption: '等距线条 · 单线描绘' }} />
    <Composition id="T8Scene" component={T8Scene} durationInFrames={150} fps={30} width={1280} height={720} defaultProps={{}} />
    <Composition id="T9Scene" component={T9Scene} durationInFrames={180} fps={30} width={1280} height={720} defaultProps={{ theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' }, glbFile: '', partLabels: {}, title: '参数化 CAD · 硬表面建模', subtitle: 'Sculta 编译 → 爆炸拆解', explodeFrames: { start: 56, duration: 52, hold: 44, collapse: 28 } }} />
    <Composition id="T7Scene" component={T7Scene} durationInFrames={180} fps={30} width={1280} height={720} defaultProps={{ theme: { bg: '#0B0E14', fg: '#F2F4F8', muted: '#9AA3B2', accent: '#5B8CFF', accent2: '#F0B24A' }, title: '机器取证 · 分镜拆解', shots: [], beat_times: [], accent_times: [], promptLines: [], bpm: null, mediaLine: '', cutLine: '', footNote: '' }} />
    </>
  );
};
