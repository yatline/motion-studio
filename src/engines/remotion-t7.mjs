// T7 适配器：manifest 场景 content 为取证数据（shots/beat_times/promptLines…），直接透传。
import { defaultTheme, renderRemotionScene } from './remotion-shared.mjs';

export async function renderRemotion_t7(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const audio = manifest.audio ?? {};
  const props = {
    ...(scene.content ?? {}),
    theme: defaultTheme(manifest),
    motionPreset: manifest.meta.motionPreset ?? 'premium',
    beat_times: scene.content?.beat_times ?? audio.beat_times ?? [],
    accent_times: scene.content?.accent_times ?? audio.accent_times ?? [],
    bpm: scene.content?.bpm ?? audio.bpm ?? null,
  };
  return renderRemotionScene({
    bundleDir,
    compositionId: 'T7Scene',
    props,
    outPath,
    width,
    height,
    fps,
    duration_s: scene.duration_s,
  });
}
