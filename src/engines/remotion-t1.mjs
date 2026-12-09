// T1 适配器（Remotion 动力字）：场景 props = content+params，overlapFrames 由 CLI 时间轴传入。
import { defaultTheme, renderRemotionScene } from './remotion-shared.mjs';

export async function renderRemotionT1Scene(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const props = {
    ...(scene.content ?? {}),
    ...(scene.params ?? {}),
    variant: scene.params?.variant ?? 'title',
    theme: defaultTheme(manifest),
    motionPreset: manifest.meta.motionPreset ?? 'premium',
    overlapFrames: ctx.nextOverlapFrames ?? 0,
    entranceAdvanceFrames: ctx.overlapInFrames ?? 0,
  };
  return renderRemotionScene({
    bundleDir,
    compositionId: 'T1Scene',
    props,
    outPath,
    width,
    height,
    fps,
    duration_s: scene.duration_s,
  });
}
