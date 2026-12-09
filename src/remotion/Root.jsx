import React from 'react';
import { Composition } from 'remotion';
import { T1Scene } from './T1Scene.jsx';
import { T6Scene } from './T6Scene.jsx';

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
    </>
  );
};
