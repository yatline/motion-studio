// T6 适配器（Remotion 竖屏口播卡点字幕）：词级时间戳按场景起始时刻换算为场景本地时间。
import { defaultTheme, renderRemotionScene } from './remotion-shared.mjs';

function shiftedWords(words, offsetS) {
  return (words ?? []).map((w) => ({
    word: w.word,
    start_s: Math.max(0, w.start_s - offsetS),
    end_s: Math.max(w.start_s - offsetS, w.end_s - offsetS),
    score: w.score ?? null,
  }));
}

export async function renderRemotionT6Scene(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const offsetS = ctx.sceneStart_s ?? 0;
  const content = scene.content ?? {};
  const props = {
    ...content,
    ...(scene.params ?? {}),
    theme: defaultTheme(manifest),
    motionPreset: manifest.meta.motionPreset ?? 'premium',
    words: shiftedWords(content.words, offsetS),
    segments: (content.segments ?? []).map((s) => ({
      ...s,
      start_s: Math.max(0, s.start_s - offsetS),
      end_s: Math.max(s.start_s - offsetS, s.end_s - offsetS),
    })),
    beat_times: (content.beat_times ?? manifest.audio?.beat_times ?? []).map((t) => t - offsetS).filter((t) => t >= 0),
  };
  return renderRemotionScene({
    bundleDir,
    compositionId: 'T6Scene',
    props,
    outPath,
    width,
    height,
    fps,
    duration_s: scene.duration_s,
  });
}
