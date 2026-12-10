// T5Scene 适配器：manifest 场景 props（content+params+theme）→ Remotion 共享渲染内核。
import { defaultTheme, renderRemotionScene } from './remotion-shared.mjs';

export async function renderRemotion_t5(ctx) {
  const { manifest, scene, outPath, bundleDir, width, height, fps } = ctx;
  const props = {
    ...(scene.content ?? {}),
    ...(scene.params ?? {}),
    theme: defaultTheme(manifest),
    motionPreset: manifest.meta.motionPreset ?? 'premium',
  };
  return renderRemotionScene({
    bundleDir,
    compositionId: 'T5Scene',
    props,
    outPath,
    width,
    height,
    fps,
    duration_s: scene.duration_s,
  });
}
