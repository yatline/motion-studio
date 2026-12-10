// Manim 适配器：manifest 参数 → 生成参数化 Python 场景 → .venv/bin/manim 渲染 → 片段路径。
// 铁律：只用 Axes/NumberPlane/曲线/Text（Pango 中英双语），严禁 Tex/MathTex（本机无 LaTeX）。
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function classNameFor(scene, index) {
  const clean = String(scene.id ?? `scene${index}`).replace(/[^a-zA-Z0-9]/g, '_');
  return `Gen_${clean}`;
}

function fourierScenePy(params, durationS) {
  return `
import numpy as np
from manim import *

PARAMS = ${JSON.stringify(params)}
DURATION = ${durationS}

config.pixel_width = int(PARAMS.get("_width", 1280))
config.pixel_height = int(PARAMS.get("_height", 720))
config.frame_rate = int(PARAMS.get("_fps", 30))

_theme = PARAMS.get("theme", {})
ACCENT = ManimColor.from_hex(_theme.get("accent", "#5B8CFF"))
ACCENT2 = ManimColor.from_hex(_theme.get("accent2", "#F0B24A"))
INK = ManimColor.from_hex(_theme.get("fg", "#F2F4F8"))
MUTED = ManimColor.from_hex(_theme.get("muted", "#9AA3B2"))

class GeneratedFourier(Scene):
    def construct(self):
        self.camera.background_color = ManimColor.from_hex(_theme.get("bg", "#0B0E14"))
        amps = PARAMS.get("amplitudes", [1.9, 0.65, 0.32, 0.17, 0.09])
        freqs = PARAMS.get("frequencies", [1, 2, 3, 4, 5])

        title = Text(PARAMS.get("title", "傅里叶级数"), font_size=44, color=INK, weight=BOLD).to_corner(UL, buff=0.55)
        subtitle = Text(PARAMS.get("subtitle", "圆周叠加 · 绘出波形"), font_size=26, color=MUTED).next_to(title, DOWN, aligned_edge=LEFT, buff=0.18)
        formula = Text(PARAMS.get("formula", "Σ 圆周转动之和 → 任意形状"), font_size=24, color=ACCENT2).to_corner(UR, buff=0.55)

        def epicycle_state(phase):
            centers = [np.array([-1.15, 0.35, 0])]  # 右移下移避开左上角副标题
            vecs = []
            cur = centers[0].copy()
            for amp, f in zip(amps, freqs):
                vec = amp * np.array([np.cos(f * phase), np.sin(f * phase), 0])
                vecs.append((cur.copy(), vec))
                cur = cur + vec
            return vecs, cur

        def trace_at(phase):
            pts = []
            for t in np.linspace(0, phase, 160):
                _, tip = epicycle_state(t)
                pts.append(tip)
            if len(pts) < 2:
                pts = [pts[0], pts[0] + np.array([0.01, 0.0, 0])]
            return VMobject().set_points_as_corners(pts).set_stroke(ACCENT2, width=4)

        def epi_at(phase):
            vecs, tip = epicycle_state(phase)
            group = VGroup()
            for start, vec in vecs:
                end = start + vec
                group.add(Circle(radius=float(np.linalg.norm(vec[:2])), color=ACCENT, stroke_width=2, stroke_opacity=0.55).move_to(start + vec / 2))
                group.add(Line(start, end, color=INK, stroke_width=2.5))
            group.add(Dot(point=tip, radius=0.07, color=ACCENT2))
            return group

        tracker = ValueTracker(0.0)
        drawing = always_redraw(lambda: VGroup(trace_at(tracker.get_value()), epi_at(tracker.get_value())))

        axes = Axes(
            x_range=[0, 4 * PI, PI / 2],
            y_range=[-2.6, 2.6, 1],
            x_length=10.5,
            y_length=2.5,
            axis_config={"color": MUTED, "stroke_width": 2},
            tips=False,
        ).to_edge(DOWN, buff=0.65).shift(RIGHT * 0.4)

        def wave_at(phase):
            def wave(x):
                return sum(a * np.sin(f * x) for a, f in zip(amps, freqs)) * 0.85
            return axes.plot(wave, x_range=[0, phase], color=ACCENT, stroke_width=3.5)

        wave = always_redraw(lambda: wave_at(tracker.get_value()))
        wave_dot = always_redraw(lambda: Dot(axes.c2p(tracker.get_value(), sum(a * np.sin(f * tracker.get_value()) for a, f in zip(amps, freqs)) * 0.85), radius=0.07, color=ACCENT2))

        self.play(FadeIn(title), FadeIn(formula), run_time=0.6)
        self.play(FadeIn(subtitle), FadeIn(axes), run_time=0.6)
        self.add(drawing, wave, wave_dot)
        self.play(tracker.animate.set_value(4 * PI), run_time=max(1.0, DURATION - 1.8), rate_func=linear)
        self.wait(0.6)
`;
}

export async function renderManimScene(ctx) {
  const { manifest, scene, outPath, bundleDir } = ctx;
  const workDir = path.dirname(bundleDir); // outputs/work/<name>/
  const srcDir = path.join(workDir, 'manim_src');
  const mediaDir = path.join(workDir, 'manim_media');
  mkdirSync(srcDir, { recursive: true });
  const params = scene.params ?? {};
  const kind = params.kind ?? 'fourier';
  if (kind !== 'fourier') throw new Error(`manim 引擎当前仅支持 kind=fourier，收到: ${kind}`);
  const className = classNameFor(scene, 0);
  let py = fourierScenePy({ ...params, _width: ctx.width ?? manifest.meta.width ?? 1280, _height: ctx.height ?? manifest.meta.height ?? 720, _fps: ctx.fps ?? manifest.meta.fps ?? 30, theme: manifest.meta.theme ?? {} }, scene.duration_s);
  py = py.replace('class GeneratedFourier(Scene):', `class ${className}(Scene):`);
  const sceneFile = path.join(srcDir, `${className}.py`);
  writeFileSync(sceneFile, py, 'utf8');

  const manimBin = path.join(ROOT, '.venv/bin/manim');
  if (!existsSync(manimBin)) throw new Error(`未找到 ${manimBin}，请先跑 scripts/setup_python.sh`);
  const env = { ...process.env, PATH: `${path.join(ROOT, 'bin')}:${process.env.PATH ?? ''}` };
  const t0 = Date.now();
  const r = spawnSync(manimBin, ['-qm', '--format', 'mp4', '--media_dir', mediaDir, sceneFile, className], {
    encoding: 'utf8',
    timeout: 600000,
    env,
    cwd: workDir,
  });
  if (r.status !== 0) {
    throw new Error(`manim 渲染失败 (exit=${r.status})\n${(r.stderr ?? '').slice(-3000)}\n${(r.stdout ?? '').slice(-1500)}`);
  }
  // 定位产物：<media>/videos/<stem>/720p30/<Class>.mp4
  const found = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name.endsWith('.mp4')) found.push(p);
    }
  };
  walk(mediaDir);
  const hit = found.find((p) => path.basename(p) === `${className}.mp4`) ?? found[0];
  if (!hit) throw new Error(`manim 未产出 mp4（mediaDir=${mediaDir}）`);
  mkdirSync(path.dirname(outPath), { recursive: true });
  cpSync(hit, outPath);
  console.log(`[manim] ${className} rendered in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outPath}`);
  return outPath;
}
