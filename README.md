# Motion Studio — 通用动效与自动视频工作台

输入一段需求，工作台会推荐模板、生成分镜、按队列渲染，并用 FFmpeg 检查成片的规格、音轨和画面变化。也可直接编辑 JSON 分镜文件，让同一套输入重复出片。

## 在 Linux 上开始使用

准备 Node.js 20 或更高版本、npm、Python 3.10 或更高版本，以及支持 libx264 和 AAC 的 FFmpeg。确保终端能运行 `ffmpeg` 和 `ffprobe`。如使用本地工具，可将它们放在项目的 `bin/` 中，并在当前终端执行 `export PATH="$PWD/bin:$PATH"`。这两个程序和本机符号链接均不纳入版本控制。

```bash
npm ci
npm run workbench
```

打开 [本机工作台](http://127.0.0.1:7788)，输入「动力字标题」并点击「智能路由」，检查生成的分镜，再点「渲染出片」。修改端口可运行 `PORT=7789 npm run workbench`。仓库保留测试样片和验收截图，完整画廊需要在本机渲染。

Manim、语音转写和参考视频分析等功能需要额外的 Python 依赖。运行 `bash scripts/setup_python.sh` 将创建项目内的 `.venv`，并下载包含 CPU 版 PyTorch 在内的依赖。安装脚本沿用当前终端的代理设置。浏览器渲染优先使用系统 Chrome，Blender 模板需要另装 Blender。

## 命令行示例

```bash
# 按示例分镜生成一条视频
node src/cli.mjs render samples/manifests/t1_demo.json --out outputs/gallery/T1_kinetic_typo.mp4

# 检查成片
python3 scripts/verify_video.py outputs/gallery/T1_kinetic_typo.mp4 --expected-width 1280 --expected-height 720 --expect-audio

# 提取切镜点、网格关键帧、BPM 和分段提示词
node src/cli.mjs forensics input.mp4 --out-dir outputs/work/pack
```

在生成的资料包中，将分段视频放到 `segments/`，按 `seg_01.mp4`、`seg_02.mp4` 依次命名，再运行包中的 `concat_segments.sh`。它按编号排序，在包内生成 `merged.mp4`。复制到其他电脑时请保留目录结构，并确保 FFmpeg 在 PATH 中，或用环境变量 `FFMPEG` 指定可执行文件的绝对路径。

## 如何验证

| 命令 | 覆盖范围 |
| --- | --- |
| `npm run verify:test` | 生成两秒测试图与正弦音，使用标准库和 FFmpeg 检查。文件和报告写在 `outputs/tmp/` 下。 |
| `python3 scripts/test_reference_pack.py` | 在临时目录检查空目录提示、分段顺序和合并时长。 |
| `npm run verify:timeline` | 检查转场、字幕边界和 Remotion 打包缓存，首次执行需要构建前端。 |
| `npm run verify:ui` | 在 7789 端口检查工作台界面。 |
| `npm run verify:all` | 补渲缺失样片，检查 T1 至 T10，并运行时间轴、Blender 与工作台测试。 |

完整验收会重新生成报告，可能覆盖 `outputs/evidence/` 下的已有记录。Blender 测试包含可调用 Muse 云端的用例，选择 Openverse 音源时也需要联网。仅做本地基础验证时，运行表中前三项即可。提交新增报告前请检查是否包含本机路径或私人素材。

## 十大模板速查（T1–T10）

| 模板 | 输入 → 输出 | 引擎 | 样例 manifest |
|---|---|---|---|
| T1 动力字 | 一句话文案 → 弹簧破屏+卡片+定格（6s） | Remotion + Motion | `samples/manifests/t1_demo.json` |
| T2 产品解剖 | 产品名/结构 → 镜头组爆炸拆解+引线标签（6s） | Three.js/R3F | `t2_demo.json` |
| T3 物理粒子 | 场景描述 → 真实碰撞+粒子+辉光（5s） | Rapier + quarks + Bloom* | `t3_demo.json` |
| T4 数学科普 | 公式主题 → 傅里叶圆周绘波（6s） | Manim（无 Tex） | `t4_demo.json` |
| T5 SVG 单线 | 图形意图 → 等距线条描绘+镜头巡演（5s） | SVG strokeDash | `t5_demo.json` |
| T6 口播字幕 | 人声 → 竖屏逐词卡拉OK字幕（8s） | Remotion + WhisperX | `t6_demo.json` |
| T7 参考取证 | 参考 MP4 → 取证面板+分段提示词包（6s） | Remotion + librosa | `t7_demo.json` |
| T8 网页动效 | 动效描述 → 时间轴卡片+Lottie（5s） | GSAP + Lottie | `t8_demo.json` |
| T9 Sculta CAD | .sculta/机械零件描述 → 布尔倒角建模爆炸拆解（6s） | Sculta + Three.js | `t9_demo.json` |
| T10 Blender 原生 | Sculta GLB → 摄影棚 PBR 光影渲染（5s） | Blender 4.2 LTS（EEVEE） | `t10_demo.json` |

* T3 后期用 three addons 同名管线；quarks 批渲染在当前时序下不可见，场景内用同种子解析火花层保证可见（见 `docs/STATE.md`）。

## 目录速览

```
src/schema/      manifest 契约与校验（含帧精确时间轴）
src/presets/     动效预设（签名缓动/弹簧/人格/时长）
src/engines/     各引擎适配器（注册表 index.mjs）
src/remotion/    Remotion 组件 T1/T2/T3/T5/T6/T7/T8/T9
src/audio/       合成节拍音轨 + Openverse 合规配乐
src/router/      一句话意图路由
src/server/      工作台后端(7788) + 前端页面
scripts/         验收器/探针/取证/测试套件
samples/         示例 manifest + 参考取证包
outputs/gallery/ 十大正式样片（留盘，gitignore）
outputs/evidence/ 每片 4 帧 + 验收报告（入仓留痕）
docs/STATE.md    完整状态账本（已验证/降级/未验证边界）
```

## 回退方式

- 任一引擎失败：工作台队列会标记失败并输出日志，不影响其他任务；`blender` 引擎在无二进制/超时时自动降级到 `remotion-t2`（审计记录 `*.blender-gate.json`）。
- 质检不过：看 `outputs/evidence/<模板>/report.json` 的失败项，改 manifest 后重渲；不要绕验收器改参数硬过。
- 想回到某个已验收基线：按 `docs/STATE.md` 中各 WP 的 commit 记录检出对应工作包（如 WP3 `0a715f0`、WP6 `1dd966e`）。

## 许可证与来源致谢（重要）

完整 21 个上游开源项目来源、GitHub 链接与引用方式见 [CREDITS.md](CREDITS.md)。

- **Sculta（sculta-3d）为 GPL-3.0-or-later**（纯 Rust/WASM CAD 内核；分发本工作台时需保留其 LICENSE 与源码获取方式，见 `node_modules/sculta-3d/LICENSE`）。
- **Remotion 为自定义许可**（非 OSI 开源）：个人、≤3 名员工组织、非营利、评估用途可免费商用；超出需 Company License。商用规模化前先核资格（见 `node_modules/remotion/LICENSE.md`）。
- **GSAP** 为 Standard no-charge license（含全部插件免费，见 npm 包声明）。
- **Openverse** 代码 MIT，但**每条音频自带 license**：工作台已强制白名单过滤（仅 cc0/pdm/by/by-sa，剔除一切 by-nc/by-nd），署名台账在 `outputs/cache/openverse/attribution.json`，成片画面底部同步署名。
- 其余核心栈（Three.js、Motion、Manim、librosa、WhisperX 等）见 `docs/STATE.md` 20 工具核验表；技法类 skill 仓的规则吸收已注明出处（`docs/presets-from-skills.md`），其中 `remotion-dev/skills` 仓库无 LICENSE，仅吸收结构做法。
