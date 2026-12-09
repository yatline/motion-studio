// 引擎注册表：manifest.scenes[].engine → 适配器。WP3+ 在此追加（three/manim/lottie/...）。
import { renderRemotionT1Scene } from './remotion-t1.mjs';
import { renderRemotionT6Scene } from './remotion-t6.mjs';

export const ENGINES = {
  'remotion-t1': renderRemotionT1Scene,
  'remotion-t6': renderRemotionT6Scene,
};

export function getEngine(name) {
  const fn = ENGINES[name];
  if (!fn) throw new Error(`未知引擎 "${name}"，已注册: ${Object.keys(ENGINES).join(', ')}`);
  return fn;
}
