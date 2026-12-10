// 引擎注册表：manifest.scenes[].engine → 适配器。WP3+ 在此追加（three/manim/lottie/...）。
import { renderRemotionT1Scene } from './remotion-t1.mjs';
import { renderRemotionT6Scene } from './remotion-t6.mjs';
import { renderRemotion_t2 } from './remotion-t2.mjs';
import { renderRemotion_t3 } from './remotion-t3.mjs';
import { renderRemotion_t5 } from './remotion-t5.mjs';
import { renderRemotion_t8 } from './remotion-t8.mjs';
import { renderManimScene } from './manim.mjs';
import { renderRemotion_t7 } from './remotion-t7.mjs';
import { renderBlenderScene } from './blender.mjs';
import { renderScultaCadScene } from './sculta-cad.mjs';

export const ENGINES = {
  'remotion-t1': renderRemotionT1Scene,
  'remotion-t6': renderRemotionT6Scene,
  'remotion-t2': renderRemotion_t2,
  'remotion-t3': renderRemotion_t3,
  'remotion-t5': renderRemotion_t5,
  'remotion-t8': renderRemotion_t8,
  manim: renderManimScene,
  'remotion-t7': renderRemotion_t7,
  blender: renderBlenderScene,
  'sculta-cad': renderScultaCadScene,
};

export function getEngine(name) {
  const fn = ENGINES[name];
  if (!fn) throw new Error(`未知引擎 "${name}"，已注册: ${Object.keys(ENGINES).join(', ')}`);
  return fn;
}
