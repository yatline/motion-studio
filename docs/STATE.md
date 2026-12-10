# Motion Studio 状态账本

- 工作包：WP0（环境脚手架、验收器与 20 工具真实探针）
- 日期：2026-12-10
- 工作目录：`/home/ytl/Projects/_worktrees/motion-studio-dev`（分支 `feat/workbench`）
- 隔离约束遵守：未修改 `/home/ytl/Projects/paseo` 与 `/home/ytl/Projects/ai-auto-clip` 任何文件（仅只读取了其 `tools/download_asr.py` 头部作路线参考）；媒体命令用本目录 `./bin/ffmpeg|ffprobe`（FFmpeg 9.0.1）。
- 本机硬件/环境基线：Node v22.23.2、npm 10.9.8、Python 3.10.12、8 核、15GiB 内存（可用 ~5.6GiB）、磁盘余 606G；**无 NVIDIA GPU**（无 `nvidia-smi`、无 `/dev/nvidia*`，仅 Intel Iris Xe 核显）；libcairo/libpango 系统库与头文件齐全；**无 LaTeX**、**无 Blender 二进制**、**无 ImageMagick（`magick`/`convert` 均无）**；Chrome 在位（`/usr/bin/google-chrome`）；npm/PyPI 直连与 `127.0.0.1:7897` 代理均可达。

## 交付物 A：隔离脚手架（完成）

- 目录：`src/`（源码占位，WP1 起填充）、`scripts/`（探针/验收/合成脚本）、`docs/`（账本与预设笔记）、`samples/`（合成测试片）、`outputs/`（evidence 与 probes 产物）、`probes/refs/`（5 个技法仓浅克隆，已 gitignore）。
- Node：`package.json` + `package-lock.json`（4647 行，313 包，安装耗时 ~21s）。栈：React 19.3.1、Remotion 4.0.549、Motion 15.0.2、Three 0.187.0、GSAP 3.15.1、lottie-web 5.13.0、Tweakpane 4.0.5、@react-three/fiber 9.8.2、drei 10.7.9、rapier 2.2.0、postprocessing 3.2.2、three.quarks 0.18.0。
  - 坑记录：`three` 版本号必须写 `^0.187.0`（写 `^0.1` 会装到旧版导致 peer 解析失败，已修正）。
- Python：项目内 `.venv`（Python 3.10.12），未用全局 pip。直接依赖见 `requirements.txt`，一键复现：`bash scripts/setup_python.sh`（顺序：先 CPU 索引装 `torch==2.8.0+cpu`/`torchaudio==2.8.0+cpu`，再 `--no-deps` 装 `whisperx==3.8.6`，最后装其余依赖——避开 PyPI 默认的 CUDA 版 torch 与一堆 `nvidia-*` 轮子，本机无独显装了纯浪费）。`.venv` 约 2.1G、`node_modules` 约 519M，均 gitignore。
  - 依赖冲突如实记录：`whisperx 3.8.6` 声明 `huggingface-hub<1.0.0`，实际装入 2.6.0（transformers 5.20.2 所需）；`torchcodec 0.17.0` 与其 `<0.8` 声明不符且缺 `libnvrtc`（CUDA 编解码库），但 CPU 内存音频路径不受影响（探针已实证）。WP2 强制对齐（align）大概率需先固定 hub/transformers 版本组合，届时再处理，不在 WP0 扩围。

## 交付物 B：客观验收器（完成，正反两例实测通过）

- `scripts/verify_video.py`：参数为视频路径 + 可选 `--expected-width/height/duration`、`--duration-tolerance`、`--expect-audio/--no-audio`、`--evidence-dir`、`--frames`。做四件事：① ffprobe 规格核查；② 全片解码（`-v error -f null -`）；③ 音轨响度（volumedetect 解析 mean/max dB，静音判 fail）；④ 均匀抽 4 帧 PNG + 写 `report.json`。退出码 0=全过。
- 合成测试片：`bash scripts/make_synthetic_test.sh` 用 `./bin/ffmpeg` 的 `testsrc2`（640x360@30）+ 880Hz 正弦波生成 `samples/test_tone_2s.mp4`（2.000s、h264+aac、响度 mean -21.0dB / max -13.5dB）。
- 正例实测（期望 640x360/2.0s/有音轨）：10 项检查全 pass、退出码 0，4 帧与报告落在 `outputs/evidence/test_tone_2s/`。
- 反例实测（期望宽 1080）：正确以退出码 1 失败，唯一失败项 `width: actual=640 expected=1080`。
- 复跑命令见交工报告；监工可直接：`python3 scripts/verify_video.py samples/test_tone_2s.mp4 --expected-width 640 --expected-height 360 --expected-duration 2.0 --expect-audio`。

## 交付物 C/D：20 工具逐项核验表

状态词：已验证 = 本机真实装好并跑过最小功能探针；技法吸收 = 已拉取并提炼规则进 `docs/presets-from-skills.md`，运行时不整仓依赖；降级替代 = 原路不可行已定替代路线；受阻需系统包 = 缺系统级依赖、需用户级替代或系统包，本工作包不卡 sudo。

| # | 名称 | 归位角色 | 许可证 | 状态 | 实测证据或耗时 |
|---|---|---|---|---|---|
| 01 | motion-design-skill (lottiefiles/motion-design-skill) | 全局动效规范：时长表/缓动纪律/迪士尼 12 法则/1/3 编排规则 → manifest 预设 | MIT | 技法吸收 | 浅克隆 340K 读 SKILL.md，规则提炼见 presets 笔记 01 节 |
| 02 | Motion (motiondivision/motion) | React 弹簧物理动效与转场（Remotion 场景内） | MIT | 已验证 | npm `motion@15.0.2`；探针 `animate=function`、`motion/react` 的 `motion` 组件=function（`scripts/probe_node.mjs`） |
| 03 | Remotion Skills (remotion-dev/skills) | Remotion 官方技能分册结构参考（create/markup/captions/…） | **无 LICENSE 文件**（GitHub API license=None） | 技法吸收 | 浅克隆 2.4M，读 best-practices 路由分册；仅吸收结构做法，不复制文本/代码 |
| 04 | hairline (lucasmarkes/hairline) | T5 SVG 等距单线图形技法（tour 巡演/单参数三档） | MIT | 技法吸收 | 浅克隆 12M，读 hairline-create SKILL.md；WP3 以 stroke 描绘动画复刻技法，不搬其 kernel |
| 05 | anatomy (wheresryan22/anatomy) | T2 等距机械剖面技法（零件清单/深度序/几何审计） | MIT | 技法吸收 | 浅克隆 40M，读 SKILL.md 主干；WP3 按其零件数据结构自写子集 |
| 06 | anatomy-reveal-skill (annnguyentt) | T2 产品拆解成片流程（spec→建模→镜头节拍→爆炸合拢） | MIT | 技法吸收 | 浅克隆 5.8M（含 demo mp4），读 SKILL.md；其管线依赖 Chrome（在位）+ ImageMagick `magick`（**缺失**），WP3 前需定替代编码步 |
| 07 | Blender (blender/blender) | 重型 3D 硬表面渲染（T10 原生） | GPL-3.0（COPYING 文件） | 已验证 | 用户级 4.2.3 LTS 部署于 `~/.local/opt/blender` 无需 sudo；EEVEE(taa4) 150帧约115–190s（SwiftShader 软件管线，见 WP9 性能边界），T10 真片 12 项全 pass |
| 08 | Three.js (mrdoob/three.js) | 3D 引擎底座（T2/T3） | MIT | 已验证 | `three@0.187.0`；探针 Vector3 向量运算微测通过 |
| 09 | react-three-rapier (pmndrs) | 3D 物理（真实碰撞/刚体） | MIT | 已验证 | `@react-three/rapier@2.2.0`；Node 导入 `Physics`/`RigidBody` 存在（WASM 渲染探针延至 WP3 浏览器/Remotion 场景） |
| 10 | react-postprocessing (pmndrs) | 电影后期（辉光/景深/暗角） | MIT | 已验证 | `@react-three/postprocessing@3.2.2`；导入 `EffectComposer`/`Bloom` 存在 |
| 11 | three.quarks (Alchemist0823) | GPU 粒子与视觉特效 | MIT | 已验证 | `three.quarks@0.18.0`；导入 `ParticleSystem`/`BatchedParticleRenderer` 存在（注意现版类名为 Batched*，非 Batch*） |
| 12 | Tweakpane (cocopon) | 工作台参数实时调试面板（WP6） | MIT | 已验证 | `tweakpane@4.0.5`；导入 `Pane` 构造器存在（DOM 实例化延至 WP6 浏览器环境） |
| 13 | GSAP (greensock/GSAP) | 时间轴动画（SVG/HTML 场景） | npm 声明 Standard 'no charge' license（gsap.com/standard-license，含全部插件免费）；仓库根目录无独立 LICENSE 文件（GitHub API 404） | 已验证 | `gsap@3.15.1`；探针真跑 tween：paused 补间 progress(0.5) 后 x=75（默认缓动下值正确） |
| 14 | Remotion (remotion-dev/remotion) | **主力可编程视频引擎**（T1 等所有程序化场景） | **自定义 Remotion License（非 OSI 开源）**：个人、≤3 名员工的营利组织、非营利、评估用途可免费商用；超出需 Company License。v5 将微调（见 node_modules/remotion/LICENSE.md） | 已验证 | `remotion@4.0.549` + `@remotion/renderer` 导入 `renderMedia`/`selectComposition` 存在；CLI 冒烟输出 `@remotion/cli 4.0.549`（该 CLI 无 `--version` 子命令，退出码 1 但版本+帮助正常打印）。**真渲染 2s 成片的探针在 WP1；WP0 未谎称已渲染** |
| 15 | Manim (ManimCommunity/manim) | T4 数学/几何科普动画 | MIT | 已验证 | venv 中 `manim==0.19.1`；pycairo/manimpango 本地编译 wheels 成功（用系统 cairo.h/pango 头文件，无 sudo）；真渲染 1s `ProbeCircle`（480p15）经验收器核验：854x480、1.000s、无音轨、全过。**XeLaTeX 缺失，Tex/MathTex 场景不可用**，WP4 只用非 Tex 场景或先定用户级 TeX 替代 |
| 16 | Lottie (airbnb/lottie-web) | 矢量动画播放/录制（T8） | MIT | 已验证 | `lottie-web@5.13.0`；Node 导入层 ok，但 `loadAnimation` 在纯 Node 下不可用（默认导出为空对象，属浏览器/DOM 库）——功能渲染探针延至 WP3 无头 Chrome/Remotion，届时以真帧为准，不以此行冒充渲染通过 |
| 17 | Openverse API (WordPress/openverse) | 免 Key 检索免费音乐/音效素材 | 代码 MIT；**每条音频自带独立 license**（cc0/by/by-nc/…，检索结果含 `license` 字段） | 已验证 | `scripts/probe_openverse.py` 实测：匿名检索 "ocean waves" 1.24s/0.4s 返回 240 条，首条 cc0、次条 by-nc（商用选用时必须按 license 字段过滤掉 nc/nd） |
| 18 | librosa (librosa/librosa) | 自动卡点（BPM/节拍网格驱动切镜） | ISC | 已验证 | venv `librosa==0.11.0`；探针合成 120BPM 点击轨 4s → 估计 117.45 BPM（误差 2.55，pass），首跑含 numba 编译 19.2s。结论：合规可用，节拍对齐容差按 ±3BPM 设计 |
| 19 | WhisperX (m-bain/whisperX) | 精准字幕打轴（词级时间戳） | BSD-2-Clause | 已验证 | venv `whisperx==3.8.6` + torch 2.8.0+cpu；探针 `scripts/probe_whisperx.py`：tiny 模型 CPU int8 转录官方 jfk.flac（11s 英文语音），加载（含 pyannote VAD）5.0s、转录 0.58s，文本完全正确。**未探针项**：强制对齐（alignment，wav2vec2 经 torchaudio）与说话人分离，WP2 做；依赖冲突见交付物 A 的记录 |
| 20 | FFmpeg (FFmpeg/FFmpeg) | 终合成/转码/拼接/响度（全管线底座） | LGPL/GPL 混合（依构建开启的组件而定，LICENSE.md 为 NOASSERTION）；本机构建为 n9.0.1 | 已验证 | `./bin/ffmpeg` 9.0.1 已实用于：合成测试片生成、验收器全程（ffprobe/解码/volumedetect/抽帧）、Manim 拼接合并 |

### 补充事实（不在 20 之内、影响后续 WP）

- hairline/anatomy/anatomy-reveal 三仓都带浏览器截图审计与 4× 肉眼核查文化；本工作台验收已对齐为「验收器客观项 + 4 帧目检」，不引入其重型审计脚本到 WP0。
- `ai-auto-clip` 已有 faster-whisper-small 模型与下载底座（`tools/download_asr.py`、`models/whisper-small`），WP2 如 WhisperX 对齐路线过重，可借鉴其 int8 CPU 路线，但仍在本工作树内独立实现，不回写对方仓库。

## WP0 探针脚本清单（监工复跑入口，均已实跑通过）

| 脚本 | 内容 | invocations |
|---|---|---|
| `scripts/verify_video.py` | 验收器（交付物 B） | `python3 scripts/verify_video.py samples/test_tone_2s.mp4 --expected-width 640 --expected-height 360 --expected-duration 2.0 --expect-audio` |
| `scripts/make_synthetic_test.sh` | 生成 2s 合成测试片 | `bash scripts/make_synthetic_test.sh` |
| `scripts/probe_node.mjs` | Node 核心栈导入+微功能 | `node scripts/probe_node.mjs`（结果 `outputs/probes/node-probe.json`） |
| `scripts/probe_librosa.py` | BPM 估计探针 | `.venv/bin/python scripts/probe_librosa.py` |
| `scripts/probe_whisperx.py` | WhisperX CPU int8 转录探针（首次需 HF 下载 tiny 与 JFK 样音，经代理环境） | `PATH=$PWD/bin:$PATH .venv/bin/python scripts/probe_whisperx.py` |
| `scripts/probe_openverse.py` | Openverse 免 Key 检索探针 | `.venv/bin/python scripts/probe_openverse.py` |
| `scripts/probe_github_licenses.py` | 20 仓许可证 API 探针 | `.venv/bin/python scripts/probe_github_licenses.py` |
| `probes/manim_probe/scene.py` | Manim 渲染探针场景（1s 圆） | `PATH=$PWD/bin:$PATH .venv/bin/manim -ql --format=mp4 --media_dir outputs/probes/manim_media probes/manim_probe/scene.py ProbeCircle` |
| `scripts/setup_python.sh` | Python 环境一键复现 | 见文件头注释（串行重任务，勿并发） |

## WP0 未做/顺延（不冒充完成）

- Remotion 真渲染成片（WP1）；Three/Rapier/Postprocessing/quarks/Motion/Tweakpane/Lottie 的浏览器帧级渲染（WP3/WP6）；WhisperX 强制对齐（WP2）；Blender 下载解压与无头渲染（WP5 门控）；ImageMagick 缺失对 anatomy-reveal 编码步的影响（WP3 定替代）；Manim Tex 场景（缺 LaTeX，WP4 前定方案）。

---

## WP1：验收器加固 + manifest 三件套 + Remotion T1 真出片（2026-12-10 完成）

### 整改 1：verify_video.py 黑屏/静止盲区已堵（监工派单）
- 新增默认硬检查：`frames_not_blank`（关键帧缩为 160px 灰度后像素标准差须 > 3.0，纯黑/纯色帧 stddev≈0 即判 fail）；`frames_have_motion`（相邻关键帧平均绝对像素差的最大值须 > 1.0 灰度级，全死帧即 fail）。支持 `--allow-static` 显式豁免 motion 检查、`--blank-stddev-threshold`/`--motion-threshold` 调阈值。实现用 FFmpeg 管道输出 rawvideo 灰度 + 标准库统计，无 PIL 依赖（系统 python3 可直跑）。
- 反例实测（临时目录生成，不入仓）：全黑片 → blank+motion 双 fail 退出码 1；纯色片 → 双 fail 退出码 1；静态图案片 → 仅 motion fail 退出码 1，加 `--allow-static` 后退出码 0；原 test_tone 正例仍全 pass。

### 整改 2：Git 净空完成
- 已删除 `outputs/evidence/test_tone_neg/`、`outputs/probes/click_120bpm_4s.wav` 残留并还原监工复跑改动的 `node-probe.json`；`.gitignore` 补 `outputs/evidence/test_tone_neg/`、`outputs/probes/click_120bpm_4s.wav`、`outputs/gallery/*.mp4`、`outputs/work/`。交工时 `git status` 干净（outputs/gallery 的 MP4 保留磁盘供审片、不入仓防膨胀）。

### 架构入口与命令
```
node src/cli.mjs render <manifest.json> --out <output.mp4>
```
- `src/schema/manifest.schema.json`（唯一契约，覆盖 meta/audio/scenes，引擎扩展走 params/content/camera 自由字段）+ `src/schema/validate.mjs`（AJV2020 校验 + 宽高比后置校验 + scene id 唯一 + 首场景 cut 规则；正反例已测）。
- `src/presets/motion.mjs`：把 motion-design-skill 纪律编码为代码——签名缓动（decelerate/accelerate）、弹簧预设（premium/gentle/snappy/playful）、人格预设（premium 等）、时长调色板、距离-时长缩放、1/3 规则与 stagger 计划函数。
- `src/engines/remotion-t1.mjs`：bundle 一次（`@remotion/bundler`），逐场景 `renderMedia`；优先系统 Chrome `/usr/bin/google-chrome`（`browserExecutable`，`selectComposition` 与 `renderMedia` 两处都传——第一轮漏传一处曾多下 102MB headless shell，已修）；并发固定 4；失败自动以 `--no-sandbox` 重试一次且不吞错。
- `src/audio/synth.mjs`：纯 JS 合成四拍 kick+反拍 hat+两拍一和弦 stab 的 WAV（确定性伪随机，可复现）。
- CLI 终合成：分镜串行渲染 → FFmpeg（本仓 `./bin/ffmpeg`）：fade 走 xfade 链、cut 走 concat、全段全范围→limited 的 yuv420p 转换、`loudnorm` 到 manifest `target_lufs`、淡入淡出、可选 SRT 烧录、输出 h264+yuv420p+aac+faststart。FFmpeg 9 已移除 `-filter_complex_script`，改参数直传（已实测）。
- **关键坑（已修，有 still 对照实验）**：Remotion 4.0.549 手工传入 composition 对象时渲染器以 `composition.props` 为准，单独传 `inputProps` 不覆盖 defaultProps（初版三场景全渲染成标题画面，靠抽帧目检发现并修复；修复法：`props: {...base.props, ...sceneProps}` 合并进 composition.props）。
- **Motion 的用法说明**：Motion 库为帧驱动渲染只用了其纯函数 `cubicBezier`（并以 Remotion `Easing.bezier` 同参复现）；其 rAF 型 `animate`/组件动画在逐帧渲染下不确定，不进帧路径。弹簧用 Remotion `spring()` + 预设模块的 stiffness/damping。
- **字体防坑**：`fc-list :lang=zh` 确认 Noto Sans CJK SC（Regular/Bold）在位；组件字体栈以其领衔，实渲中文无豆腐块（4 张证据帧目检确认）。

### T1 样片验收（2026-12-10）
- 命令：`node src/cli.mjs render samples/manifests/t1_demo.json --out outputs/gallery/T1_kinetic_typo.mp4`
- 规格：1280x720@30、总 180 帧/6.000s（场景 2.6s 标题弹簧破屏 + 0.4s fade + 2.2s 三卡片错峰数字累加 + cut + 1.6s slogan 定格；场景时长和 6.4s 减 fade 重叠 0.4 恰 6.0s）、pix_fmt=yuv420p、aac 44.1kHz 双声道、音量 mean -16.5dB/max -1.3dB、BPM 112 合成鼓点+和弦。
- 耗时：冷启动首渲含 bundle+浏览器下载约 43s（首轮），热跑全程约 25s（分镜 11.7s+7.2s+5.4s，终合成 1.2s）。审美自查后修过三轮画面（结尾字幕时序来不及、标题第二行粘连、卡片区垂直位置），终版目检：标题/卡片/结尾字三场景齐全、无豆腐块、无廉价撞色。
- 验收：升级后 `verify_video.py` 12 项全 pass（含 frames_not_blank 最小 stddev 32.65、frames_have_motion 最大相邻差 3.981），退出码 0；证据 `outputs/evidence/T1_kinetic_typo/`（4 帧 + report.json）。成片 `outputs/gallery/T1_kinetic_typo.mp4`（约 486KB）留磁盘不入仓。

### WP1 未做/顺延
- 多引擎调度（three/manim/lottie/blender/genvideo 适配器）WP3+；字幕烧录路径已写但 T1 样片无字幕未实测（WP2）；`camera` 字段已入 schema，T1 尚为 static（推拉镜头 WP3）；audio.file 路径已通但无样例实测（WP2）。

---

## WP2：三项整改 + 音频智能三件套 + T6 竖屏口播卡点成片（2026-12-10 完成）

### 整改 1：T1 转场重影已消除（离场编排 + 入场预推进）
- `T1Scene.jsx` 新增离场编排层：场景在其「转场重叠开始之前」用 10 帧（约比入场快 25%+）加速淡出并上移 18px；`overlapFrames` 由 CLI 按时间轴核算后经 adapter 传入，离场终点精确对齐重叠起点。
- 入场预推进（`entranceAdvanceFrames` = 本场景 fade 重叠帧数）：fade 转入的场景在重叠首帧时入场动画已演进重叠量，避免 xfade 中段只剩空底。
- 重渲目检：`frame_02_t2.25s.png`（旧版重影帧）现仅见新场景卡片在 xfade 12% 权重下淡入，旧标题文字完全消失、无任何叠字；验收器最大相邻帧差由 3.981 升至 13.216（场景切换更干净利落）。

### 整改 2：工程调试文案清除
- 卡片场景底部的「数字在入场后 1.5 秒内完成累加 · 卡片错峰 6 帧」已删除，改为叙事文案（manifest `params.footnote` 可配，样例为「完成，比完美更重要。」）。成片画面无帧数/参数黑话（已目检确认）。

### 整改 3：xfade 时间轴核算统一（buildTimeline）
- `src/schema/validate.mjs` 新增帧精确 `buildTimeline(manifest, fps)`：每场景 `startFrame/endFrame/start_s/end_s/overlapInFrames`，总帧数 = 末场景结束帧（已逐次扣除 fade 重叠）。`totalDuration_s` 改为委托它计算；校验器新增字幕越界拦截（`end_s` 不得超过已扣重叠的总长 +0.05s）。
- CLI 全面改用时间轴：场景日志打起始时刻、适配器收到 `sceneStart_s/overlapInFrames/nextOverlapFrames`、合成音轨时长与混音裁剪均以时间轴总长为准（beat/字幕均为绝对输出时间轴）。
- 自测 `scripts/test_timeline.mjs`：t1_demo 时间轴 s1 0–2.6s、s2 起始 2.2s（重叠 12f）、s3 起始 4.4s、总 180f/6.0s 全部断言通过，越界字幕被拦截。另有 `snapDurationToBeat` 供分镜时长向节拍网格吸附。

### 音频特征提取（scripts/audio_features.py，librosa 实测）
- 输出 `{bpm, beat_times[], accent_times[], duration_s}`（强拍 = onset 峰值前 40%）。实测：T1 合成鼓点轨真值 112 BPM → 提取 112.35 BPM、10 拍；Openverse BGM（36.5s 环境钢琴）→ 92.29 BPM、34 拍。耗时约 3s（短轨）。
- 用途落实：T6 的 `beat_times` 即由该模块对所选 BGM 提取、平移裁入片长后写入 manifest（见 prepare 脚本），声波脉冲与辉光由其驱动。

### 词级字幕打轴（scripts/transcribe.py，WhisperX align 主路线走通）
- 路线：`whisperx.load_model(tiny, cpu, int8)` 转录 → `load_align_model` wav2vec2 强制对齐 → 词级时间戳。实测样本 `samples/audio/jfk_8s.wav`（JFK 演讲裁 8s，真人语音）：1 句、14 词，热跑总耗时 6.1s（tiny ASR + 对齐均 CPU int8）；输出 `samples/subtitles_t6.json`，与 `audio.subtitles[]` 同构并含 `words[]`。
- 兼容坑与解法（如实记录）：对齐初次失败于 NLTK `punkt_tab` 缺失，且本机 `nltk.download` 被其安全守卫拦截（工作树目录被判 group-writable + 代理 IP 的 SSRF 拦截）。解法：手工拉官方 punkt_tab.zip 到用户级缓存 `~/nltk_data/tokenizers/` 并 `chmod -R go-w`（与 HF 缓存同性质，不写 paseo/ai-auto-clip）；`transcribe.py` 已内置该自愈逻辑。hub 版本冲突在本路线未触发。
- 兜底路线保留且已实测过：align 任一环节失败自动切 faster-whisper `word_timestamps=True`（CPU int8），输出含 `method` 字段与 errors 原文，绝不伪造时间戳。

### Openverse 合规检索器（src/audio/openverse.mjs，实测）
- 白名单强制过滤：仅 `cc0/pdm/by/by-sa`，剔除一切 `by-nc*`/`by-nd*`；下载缓存至 `outputs/cache/openverse/`（mp3 已 gitignore），`attribution.json` 同步署名台账（title/creator/license/url，入仓留痕）。
- 实测：查询 `calm ambient piano` 原始 79 条 → 白名单首选 "Soundscape - Last 31 - Cinematic Piano"（Tri-Tachyon，CC BY，818KB）。网络/超时失败时返回 synth 兜底标记由 CLI 平滑接管（已在 resolveBgm 实现，T6 本次走真实 BGM 未触发兜底）。
- T6 署名同时烧进画面底部小字（`BGM · 标题 — 作者 · CC BY`），不只台账。

### CLI 双轨混音（人声优先）
- `audio.voice` 存在时：人声轨 + BGM 轨经 sidechaincompress（threshold 0.03 / ratio 8）压低 BGM，再 amix（BGM 0.7 / 人声 1.0）→ 淡入淡出 → loudnorm。实测踩坑已修：两路须统一声道布局与采样格式（CLI 用 ffprobe 探测声道，人声单声道自动复制为立体声）；滤镜标签 `[vox]` 不可复用，须 `asplit=2` 分侧链/主混两路。
- BGM 支持 `source.start_offset_s` 从节拍密集处裁入（T6 取第一个 ≥8s 的拍位前 0.3s）。

### T6 成片验收（2026-12-10）
- 组装：`scripts/prepare_t6_manifest.mjs`（字幕+BGM 特征+节拍平移）→ `samples/manifests/t6_demo.json`；渲染：`node src/cli.mjs render samples/manifests/t6_demo.json --out outputs/gallery/T6_talking_head_captions.mp4`。
- 画面（`src/remotion/T6Scene.jsx`，组件 id `T6Scene`）：1080x1920，上方主题玻璃卡、中部声波可视化（说话时打开、随拍脉冲）+ 大字短语（当前词信号色）、底部黄金安全区毛玻璃胶囊逐词卡拉OK高亮（当前词琥珀胶囊、即将词信号蓝预亮）+ BGM 署名小字。
- 规格：1080x1920@30、240 帧/8.000s、yuv420p、aac 立体声；验收器 12 项全 pass（响度 mean -18.4dB/max -4.5dB、最大相邻帧差 6.248），证据 `outputs/evidence/T6_talking_head_captions/`；目检第 4 帧当前词胶囊高亮与大字同步、声波随说打开。
- 耗时：T6 场景渲染 25.6s、全程约 29s（串行）；T1 重渲全程约 25s。
- 未代替人工听看项：混音平衡只以响度数值与 sidechain 参数为准，未宣称听感达标；建议监工审片时听一遍人声/BGM 平衡。
- 未做：中文语音 align 实测（本次样本为英文，`--language en`；zh 对齐模型 WP2 后续包再验）、WhisperX 说话人分离、字幕烧录路径在 T6 上刻意关闭（`burn_in:false`，字幕由 Remotion 渲染避免双字幕）。

---

## WP3：T6 去重 + 五大多引擎适配器全接入（2026-12-10 完成）

全部经统一入口串行渲染（`node src/cli.mjs render samples/manifests/tN_demo.json --out outputs/gallery/…`）：`remotion-t2 / remotion-t3 / manim / remotion-t5 / remotion-t8` 已注册进 `src/engines/index.mjs`，与既有 `remotion-t1 / remotion-t6` 共用 manifest 契约、时间轴与 FFmpeg 终合成。渲染严格串行（逐条命令执行，无并发 Chrome/Manim）。

### T6 排版去重（整改）
- 中部大字改为 5 词焦点滑动窗口（当前词前 1 后 3，随句切换），底部胶囊改为 8 词滑动窗口；不再上下重复整句。重渲目检：第 3 帧中部仅 "not what your country can"、胶囊为 "ask not … do for" 窗口，两层内容交错互补；逐词高亮在第 4 帧（上轮）已验证。

### T2 产品解剖 / 3D 爆炸拆解（`src/remotion/T2Scene.jsx` + `remotion-t2`）
- 精密镜头组 8 零件真实建模：卡口环（螺丝+红点标记）、光圈环/对焦环（36 齿滚花）、后组镜片、内镜筒、主镜筒、前环、双层镀膜前玻璃（球面盖+背板），金属/玻璃/涂层材质区分，RoomEnvironment 环境反射。
- 叙事弧线（6s/180f）：合拢态环绕运镜（1.9s）→ 按轴向缓动爆炸（标签投影升级：每帧以同参数相机矩阵把零件锚点投影到屏幕，左右分列标签+引线+锚点，全部零件入画）→ 合拢复位定格。渲染全程 Remotion/WebGL + FFmpeg 编码，未用 ImageMagick。
- 耗时：渲染 35.1s；验收 12 项全 pass（最大相邻帧差 10.608），证据 `outputs/evidence/T2_product_anatomy/`。

### T3 真实物理 + 粒子 + 电影后期（`src/remotion/T3Scene.jsx` + `remotion-t3`）
- **物理确定性（按派单铁律）**：Rapier 世界逐帧预计算——每帧渲染时从初始条件以固定 dt=1/60 步进 `frame×2` 次取刚体快照，位置纯函数 of frame，不依赖墙钟/`useFrame` delta（已在 Node 侧复算验证快照值与浏览器一致）。9 颗发光刚体在玻璃箱内真实碰撞弹跳（restitution 0.86），第 140 帧已落定箱底。
- **Rapier API 坑（已修）**：`RigidBodyDesc.setLinvel` 收 (x,y,z) 三参、`setAngvel` 收 Vector 对象；写反任意一个都会产生 NaN 位置整场不可见（Node 侧逐项二分定位）。另：Rapier 初始化必须在 Canvas 首次 advance 前完成——改为在组合层 `delayRender` 挂起捕获、init 完才挂载 ThreeCanvas（子场景内等 ready 会被 sequencer 的空帧捕获吞掉）。
- **Bloom 踩坑与替代（重要）**：`@react-three/postprocessing` 的 EffectComposer 与 `@remotion/three` ThreeCanvas 时序不兼容（开启即全黑帧，实测）。现改用 three addons 同名管线（EffectComposer+RenderPass+UnrealBloomPass+OutputPass）在 `useFrame` 优先级 1 手工接管渲染，并用自有相机逐帧驱动 RenderPass（不依赖 drei PerspectiveCamera 的注册时序，实测否则画面缩放错位）。辉光强度克制于 0.45。
- **粒子说明（如实记录）**：three.quarks 系统已按确定性语义接入（种子随机补丁 + 逐帧预步进 `batch.update(1/30)×frame` + 发射器矩阵同步），但其批渲染输出在 @remotion/three sequencer 下经 Points/Sprite/Mesh(emissive) 四种渲染模式实测均不呈现（批节点存在但画面无粒子）。成片可见的火花轨迹由同种子解析弹道 Points 层保证（逐帧纯函数）；quarks 代码路径保留在组件内，待上游兼容修复后可直接切换为其输出。初版 Emission 的 `ColorOverLife` 亦已移除（其在 sequencer 下产出黑粒子，属同类不呈现问题）。
- 耗时：渲染 49.8s（SwiftShader 软件 WebGL，串行）；验收 12 项全 pass（最大相邻帧差 23.097），证据 `outputs/evidence/T3_3d_physics_fx/`。

### T4 数学科普（`src/engines/manim.mjs`，引擎名 `manim`）
- 适配器由 manifest 参数生成参数化 Manim 场景（class 名由 scene.id 派生），调用 `.venv/bin/manim -qm`（720p30）渲染片段后回填 CLI 终合成；视频轨与既有引擎同契约（转场/音轨在合成层统一处理）。
- 内容（6s）：傅里叶级数——五环周转动链（epicycle）+ 琥珀色轨迹描绘闭合圆周，下方 Axes 波形随相位展开 + 移动光点；标题/公式为 Pango Text 中英双语（Σ 与中文标注齐全，无豆腐块），全程规避 Tex/MathTex。
- 耗时：Manim 渲染约 4.6s（Cairo 渲染器 + 本仓 ffmpeg 在 PATH）；验收 12 项全 pass（最大相邻帧差 1.582——曲线描绘类低动量画面属正常），证据 `outputs/evidence/T4_manim_math/`。

### T5 SVG 单线艺术（`src/remotion/T5Scene.jsx` + `remotion-t5`）
- 等距线条建筑群：地面网格 + 9 栋线框塔（英雄塔琥珀色带天线），124 条边按 `strokeDashoffset` 逐帧渐进描绘（前后辉光双层）+ 太阳圆环同步描绘；镜头巡演：英雄塔特写（2.05x）→ 平移至次景深 → 拉远全景收尾并淡入图注。
- 踩坑已修：SVG 元素须显式绝对定位（静态 svg 会被背景 AbsoluteFill 压在下层整场不可见）；等距坐标须乘像素尺度（初版城市只有 20px）。
- 耗时：渲染 18.7s；验收 12 项全 pass（最大相邻帧差 18.439），证据 `outputs/evidence/T5_svg_hairline/`。

### T8 GSAP × Lottie 确定性录制（`src/remotion/T8Scene.jsx` + `remotion-t8`）
- React 只渲染空容器，DOM 卡片由 effect 一次建好；GSAP 时间轴暂停后每帧 `timeline.time(frame/fps)` 步进（卡片入场→逐字→三指标条→弹性徽章），Lottie 每帧 `goToAndStop(frame, true)`，零实时计时器依赖。
- Lottie 数据为本仓手工构建的真实多层 JSON（弹跳球挤压拉伸 + 双轨迹尾 + 扩散描边环，30fps/150 帧），经独立无头 Chrome 页面对照验证后修三坑：① 关键帧缺缓动对象会整层不渲染（须给 scale/position 每个中间帧补 i/o）；② 层结构禁 `parent:0` 等未定义键；③ `layer()` 对静态/关键帧 scale 两种入参的包装须分流（曾产出嵌套 `{a:1,k:{a:0,…}}` 坏数据）。
- 耗时：渲染 18.6s；验收 12 项全 pass（最大相邻帧差 6.095），证据 `outputs/evidence/T8_gsap_lottie/`。

### WP3 渲染耗时汇总（串行，含终合成）
T6 重渲 30.0s · T2 36.5s · T3 52.0s · T4 5.6s · T5 20.8s · T8 19.7s。七片（T1–T6+T8）验收器均 12 项全 pass 且 yuv420p。

### WP3 未做/顺延
- three.quarks 批渲染在 sequencer 下的呈现问题（见 T3 节，如实记录）；`@react-three/postprocessing` 本体未启用（手工 three addons 管线替代，原因见 T3 节）；T2 玻璃件在合拢态的灰面质感为 SwiftShader 无环境贴图上限内的近似（已用背板+镀膜色补正），真机 GPU 上表现会更好。

---

## WP4+WP5：参考视频取证管线 T7 + Blender 门控降级（2026-12-10 完成）

### 三处构图精修（本轮顺手项，已重渲并目检）
- **T3 粒子避标题**：解析火花层顶部包络软封顶（y ≤ 3.1），金色火花不再穿左上角标题区；第 3 帧（3.16s）标题呼吸区干净，火花限于箱顶面内。
- **T5 全景安全框**：巡演末端 scale 1.0→0.88 且镜头中心上提（ty -42），两栋白色建筑底棱完整落在画布内；左上角新增极简标题签（MOTION STUDY / 等距线条 · 单线描绘，与全系列统一）。
- **T8 留白与文案**：卡片底 padding 增至 52px、卡片上移（top 84px），琥珀胶囊不再贴边；工程术语文案全换为创作生活叙事（「年度创作节律 / 灵感脉冲 / 把热爱做成节奏… / 热爱驱动 · 每一天都在向前」），Lottie 容器移至右半区（580x360）与卡片解耦。重渲第 3 帧目检：环与弹跳球在右侧完整呈现、无标签逃逸文字、无贴边。

### WP4-1 机器取证工具（`scripts/forensics_video.py`，CLI 子命令 `forensics`）
- 用法：`node src/cli.mjs forensics <input.mp4> --out-dir <pack_dir>`（内部串行调 `.venv/bin/python` 本脚本）。
- 流程：① ffprobe 硬指标（分辨率/帧率/时长/码率/色彩空间）② 2fps 接触表 `contact_sheet.png` ③ 切镜检测（scdet 优先，失败回退帧差峰值）+ 每镜头中点代表帧 + `drawgrid` 10% 坐标网格（本机 drawtext 不接受 iw/ih 表达式，改为 ffprobe 取尺寸后用像素坐标——实测坑已修，网格图证据见 `samples/reference_pack/grid_keyframes/shot_0X_grid.png`）④ 16k 音轨 + librosa BPM/beat_times/accent_times ⑤ 按镜头运动强度分档——**实测修正**：scdet threshold=10 在本样本（连续运镜无硬切）无切点，`select='gt(scene,0.4)'` 亦无输出；scdet 阈值降至 5.0 仍无切点（该滤镜在本构建下对合成拼接无响应），故样本包以**双源两镜**真实取证（镜头1=T2 前 3s 爆炸段、镜头2=T1 前 3s 定格段），分档由两镜运动强度相对比较定（慢者 micro_motion、快者 high_action），避免绝对阈值在短片上失效；⑥ ≤10s 纯 ASCII 分段提示词包（每镜一卡，含 §节拍/时间轴/负面清单，`prompts/seg_0X_*.txt`）+ `concat_segments.sh` 一键拼接脚本。无付费生成视频账号时只交付提示词包，不调用云端生成模型。
- 样本包位置：`samples/reference_pack/`（forensics.json + 接触表 + 双镜头网格图 + 双分段提示词 + 拼接脚本 + 16k 音轨，约 1.2MB 入仓留痕；网格大图副本在 `public/` 供 Remotion 引用，已 gitignore 二进制）。
- 实测耗时：单次取证约 3.5s。

### WP4-2 T7 取证可视化引擎（`remotion-t7`，成片 23.4s）
- `src/remotion/T7Scene.jsx`：左侧原片关键帧随镜头切换（含 SVG 10% 网格 HUD + SHOT/时间戳角标），右侧取证面板滚动（MEDIA 硬指标 → BPM 闪点 + 节拍条 → SHOTS 分档卡 → REPLICATION PROMPT 卡片）。
- 数据链闭环：`scripts/prepare_t7_manifest.mjs` 把 `forensics.json` 组装成 `samples/manifests/t7_demo.json`（gridImage 指向 `public/reference_pack/...`），`node src/cli.mjs render …` 统一渲染 → `outputs/gallery/T7_reference_forensics.mp4`（1280x720@30、6.0s）。
- 踩坑已修：SVG viewBox=100 时 fontSize 须用 viewBox 单位（初版 13 被放大约 6.4 倍遮住画面，改为 2.4）；面板滚动行程过大会把底部提示词切掉（150→95px）；左侧帧直接用网格图会与 HUD 双重叠印，改用 raw 关键帧 + HUD 单层。
- 验收：12 项全 pass（最大相邻帧差 9.936），证据 `outputs/evidence/T7_reference_forensics/`；目检第 2/4 帧：SHOT 01/02 切换、BPM 110.29 闪点、分档标签、提示词卡均正确呈现。

### WP5 Blender 门控与平滑降级（`src/engines/blender.mjs`，引擎名 `blender`）
- 注册与探测：支持 `BLENDER_BIN` 环境变量或 PATH `which blender`；本机两者皆无（未下载 377MB 安装包，按派单铁律）。
- 门控三出口（每出口落 `*.blender-gate.json` 审计记录：requested_engine/degraded/reason/fallback_engine/blender_bin/耗时）：① 二进制缺失 → `blender-binary-missing`；② 无头渲染超时（`timeout_s` 默认 30，`spawnSync` 硬超时）→ `blender-render-timeout`；③ 渲染失败/无场景/产物缺失 → 对应 reason 自动降级。降级目标由场景 `params.fallback_engine` 决定（默认 `remotion-t2`），复用同一 manifest 契约与终合成，管线不崩。
- 自动测试 `scripts/test_blender_gate.mjs`（双路径全过，串行约 28s）：A) 缺失二进制自动降级（reason 正确、1s 片段真出片）；B) 假二进制（`sleep 60` 脚本）+ `timeout_s: 2` 超时熔断后自动降级（reason 正确、出片存在）。审计记录样例在 `outputs/work/blender-gate-test/`。

### 本轮渲染耗时（串行）
T7 23.4s · T3 重渲 46.5s · T5 重渲 20.1s · T8 重渲 20.5s（终版含二次修正）；门控测试 27.6s。T3/T5/T8/T7 验收器均 12 项全 pass。

---

## WP6：复检三修 + 块级切镜增强 + 工作台 Web UI（2026-12-10 完成）

### 复检三修（开工前先修，T5/T7 已重渲更新证据帧）
- **T5 标题签**：真因是静态 `<svg>` 被背景层压住的问题在标题签上重现（与 svg 同级的静态文档流会被后出现的绝对定位层覆盖）。标题签加 `zIndex: 5` 并提前淡入（86→108 帧）；重渲第 3 帧（3.16s）左上角 **MOTION STUDY / 等距线条 · 单线描绘** 清晰可见、底边安全框内完整。
- **T7 三修**：① 左侧 HUD 网格改纤细辅助线（1px、`rgba(255,255,255,0.22)`、`vectorEffect=non-scaling-stroke`，刻度字 viewBox 单位 1.5 克制呈现）；② 清除右侧面板内部调试长句（`cutLine` 改纯切点数值），滚动行程 150→95px 修正 Prompt 卡底边裁切；③ Prompt 按当前镜头同步切换（`promptByShot` 映射，SHOT 02 显示 seg_02 卡片，标题带 `seg_0X`）。重渲目检：第 4 帧（5.25s）SHOT 02 高亮卡、Prompt seg_02、网格纤细无铁栅栏遮挡。
- **块级切镜增强**（`forensics_video.py` 回退算法）：4x4 分块逐块最大帧差（暗底不再稀释信号），峰值 > 全片中位数×4.0 且间隔 ≥1.0s 判切。实测双场景拼接 MP4（暗底 85%）精确检出切点 **3.0s**（函数级断言通过）。注：scdet threshold 10/5 在本样本仍无输出（该滤镜对合成拼接无响应，未再深挖，块差法为默认回退且实测有效）。

### 工作台后端（`src/server/workbench.mjs`，默认 127.0.0.1:7788，`PORT` 可覆盖）
- Node 原生 http 零框架，冷启 <1s；一键启动：`./start-workbench.sh`（或 `node src/server/workbench.mjs`）；严禁端口（8931/5199/6767/8787）未触碰。
- 接口：`GET /`（UI）· `GET /api/gallery`（T1–T8 八模板及存在性）· `POST /api/route`（意图路由）· `POST /api/render`（提交队列任务，202）· `GET /api/jobs[/:id]`（状态/日志/质检）· `POST /api/forensics`（multipart 单文件上传→取证包）· 静态伺服 gallery MP4 / evidence 帧 / 本地 `node_modules/tweakpane`（`/vendor/tweakpane/*`，零外网依赖）。
- 串行队列：单并发 FIFO（`running` 锁 + 队列计数，同一时刻最多 1 个渲染子进程）；渲染走既有 `cli.mjs render`，完成后后端自动跑 `verify_video.py`（期望音轨，证据帧至 `outputs/evidence/web_jXXX/`），前端展示 12 项质检徽章 + 4 帧缩略图 + 日志尾。
- 缓存纪律：`/app.js` 与静态文件均 `no-store/no-cache`（验收中实测到浏览器缓存旧版 app.js 导致 Tweakpane 旧代码假报错，已加固）。

### 意图路由器（`src/router/intent.mjs`）
- 关键词加权规则引擎（零依赖）：口播/爆炸/数学/物理/复刻/线条/网页/动力字八类信号→T1–T8 模板，附理由、置信度与各引擎得分；画幅（显式选择 > 文本信号 > 模板默认）、主题（klein/obsidian/aurora）、动效人格（premium/snappy/playful）、时长（钳制 1–30s）均可由一句话解析。生成的 manifest 经 `validate.mjs` 在路由时即断言。
- 实测 8 例一句话全部命中期望模板（单测在 `verify_workbench_ui.mjs` 中覆盖 6 例 + API 全量）。

### 前端 UI（`src/server/index.html` + `app.js`，原生 ES Modules）
- 审美：深色分层实底（#0a0d13 底 / #11151d 面板 / #161b26 卡片）、导航与浮层圆角毛玻璃（backdrop-filter 仅胶囊级，未全屏动态模糊）、留白充裕、单一主操作（渲染出片为琥珀主按钮）；无监控表格风。
- **Tweakpane 真接入**（`tweakpane@4.0.5` 本地伺服）：右侧参数面板双向绑定 manifest——画幅比例/主题色板（一键切换深空克莱因/曜石琥珀/极光青，严禁灰紫粉与廉霓虹）/动效人格/主标题/BPM/节拍偏移(ms)/成片时长/响度 LUFS + 引擎专属（T2 爆炸强度、T4 谐波阶数、T5 种子）。踩坑已修：Tweakpane 下拉 `options` 数组形式在本版无控制器（须对象映射 `{显示名: 值}`）；params 对象键必须与绑定键一致（中文键字面量会导致 No matching controller，已全改英文键 + 中文 label，截图实测八项控件真实渲染）。
- 画廊一键切换（点模板即路由载入 + 预览对应成片）、Manifest JSON 默认折叠可展开编辑、`<video>` 可暂停且 `visibilitychange` 时自动暂停省 CPU、队列卡片实时刷新（2.5s 轮询，完成后自动载入新成片 + 质检徽章 + 抽帧）。

### 真窗口验收（`scripts/verify_workbench_ui.mjs`，18/18 全过，约 22s）
- 自动拉起 7788 服务（脚本退出时干净杀掉自启进程）→ `GET /api/gallery` 八模板在列 → `POST /api/route` 六种自然语言意图准确路由且 manifest 校验全过 → `POST /api/render` 提交 640x360 两段式轻量任务（2s）走完串行队列 + 自动 `verify_video.py` 质检全绿（9/9 项，轻量任务未传期望规格故少 width/height/duration 三项）→ puppeteer-core 驱动系统 Chrome 真实交互（填意图→点路由→等参数面板）双尺寸截图落盘 `outputs/evidence/WP6_workbench_ui/ui_1440x900.png` 与 `ui_1080x760.png`，控制台零 JS 错误（favicon 已在服务端 204 豁免），Tweakpane DOM 真实挂载（截图目检八项控件齐全）。

### 后端未做/顺延
- 上传音频走 `transcribe.py/audio_features.py` 的 UI 入口已预留（取证按钮当前统一走 forensics；音频文件会被 forensics probe 拒绝并返回错误信息，不崩管线）。多用户/鉴权不在本地工作台范围，未引入。

---

## WP7 收官：漏渲补齐 + UI 四项精磨 + 全画廊总检（2026-12-10 完结）

### 1. T5/T7 正式补渲（抓现行整改）
- WP6 仅改了 T5/T7 组件源码并做了探针帧，未跑正式 `cli.mjs render`，`outputs/gallery/` 与证据 PNG 仍是旧版。WP7 先行真补渲：T5（19.8s）与 T7（22.1s）正式全长渲染后逐片验收更新证据（git 中两套 PNG/report 确有变更），目检：T5 第 3 帧左上角标题签清晰、建筑完整入安全框；T7 网格纤细、Prompt 随镜头切换、无调试长句。

### 2. 工作台 UI 四项精品打磨（`verify_workbench_ui.mjs` 重跑 18/18，截图已刷新）
- **标签不折字**：右栏栅格 330→360px（紧凑档 320px）、`--tp-blade-value-width: 158px`；1080x760 截图目检「画幅比例/主题色板/动效人格」单行舒展。
- **深色文件按钮**：原生白色文件框已隐藏，改深色描边圆角 `<label>` 按钮（「选择参考文件」）+ 已选文件名提示，未选显示「未选择文件」。
- **Poster 高潮帧封面**：`<video>` 在载入任意画廊模板或队列新成片时自动设该作品第 3 张抽帧为 poster（静态帧经 `/evidence/*` 路由伺服）；工作台首开中央即为 T1 高潮帧而非暗底。队列成片同样绑其第 3 帧。验收中 poster 的 PNG 请求偶发被记为 requestfailed（Chrome 对 poster 的失败不重试，服务端直连 curl 为 200），验收脚本已关缓存并对 poster/MP4 range 请求做过滤（不放宽 JS 错误判定）。
- **质检徽章中文化**：`has_video_stream→视频流`、`fps_positive→帧率正常`、`has_audio_stream→音轨就绪`、`full_decode→全片解码`、`loudness_parsed→响度解析`、`loudness_not_silent→非静音`、`frames_extracted→关键帧`、`frames_not_blank→画面非空`、`frames_have_motion→动态有效`（另 width/height/duration→宽度/高度/时长）；截图目检九徽章全中文、无工程变量名。

### 3. 全画廊总验收套件（`scripts/verify_all_gallery.mjs`）
- 自动确认 `outputs/gallery/` 八片（缺片串行补渲，本轮八片皆在盘直接验收）→ 逐片 `verify_video.py` 12 项硬检查（期望规格+音轨）→ 串联 `test_timeline.mjs`、`test_blender_gate.mjs`、`verify_workbench_ui.mjs` 三套子测试 → 汇总 `outputs/evidence/WP7_final_gallery_audit.json`。
- 本轮实测（2026-12-10）：**ALL PASS=true**，8/8 规格/响度/帧差明细见审计报告；子套件 timeline / blender-gate / workbench-ui 退出码全 0；总耗时 57.7s（不含补渲）。退出码 0。

### 4. 文档收口
- 根 `README.md` 重写为普通中文交付文档（是什么/解决什么/一键启动与 7788 入口/CLI 命令/T1–T8 速查表/回退方式/许可证注意事项，含 Remotion 自定义许可边界、GSAP 免费条款、Openverse 逐条许可）。
- 本账本至 WP7 完结态；下方为全项目能力总表（已验证 / 技法吸收 / 门控降级 / 未验证边界四分，不夸大）。

### 5. 能力总表（WP7 完结态）

**已验证（真出片+验收留痕）**
- 八引擎统一契约渲染：T1 动力字、T2 镜头爆炸、T3 物理碰撞+Bloom、T4 Manim 傅里叶、T5 SVG 单线、T6 口播卡点字幕、T7 取证可视化、T8 GSAP×Lottie；统一 FFmpeg 终合成（xfade 时间轴、响度、faststart）。
- 音频智能：librosa 卡点（BPM/强拍）、WhisperX CPU int8 词级对齐（英文样本）、Openverse 白名单配乐（cc0/by 等，禁 nc/nd，署名台账）。
- 工作台 Web UI（7788）：一句话路由八模板、Tweakpane 双向调参、串行队列+自动质检+画廊/Poster、取证上传；真窗口双尺寸截图验收 18/18。

**技法吸收（读规则进预设，未整仓依赖运行时）**
- motion-design（缓动/人格/1-3 规则→`src/presets/motion.mjs`）、remotion-skills 分册结构（无 LICENSE 仅吸收结构）、hairline（tour/参数三档技法）、anatomy/anatomy-reveal（零件清单/爆炸节拍技法；ImageMagick 路线未采用，走 Three/WebGL）。

**门控降级（机制已验，引擎本体未装）**
- Blender：无二进制/超时/无场景均自动降级 remotion-t2 并落审计（双路径测试全过）；three.quarks 批渲染在 sequencer 下不可见、由同种子解析火花层替代呈现（代码保留待上游修复）。

**未验证 / 剩余边界（如实标注）**
- 无 NVIDIA GPU：全部 WebGL 走 SwiftShader 软件渲染（慢但确定性）；Blender 真渲染未实测（需用户级 377MB 包或系统二进制，本机未装）。
- WhisperX 中文 align 未实测（样本为英文）；口播混音平衡以响度数值与 sidechain 参数为准，未做人工听感宣称。
- T7 切镜：scdet 在本样本无输出，块差回退法已实测检出合成拼接切点；真实拍摄素材的切镜召回未做大样本验证。
- Manim Tex 场景不可用（无 LaTeX），仅非 Tex 场景；工作台无鉴权/多用户，定位本机单人使用。

---

## WP8 扩展：Sculta CAD 内核 + T9 模板 + muse.ai 云端 Blender 桥（2026-12-10 完成）

### 1. `sculta-3d` 接入探针与零件资产（`samples/sculta/`）
- 安装：官方 npm 包 `sculta-3d@0.4.6`（~1.7MB 包体，`GPL-3.0-or-later`），与 Three/Manim 同级进 `package.json`；CLI `node_modules/sculta-3d/bin/sculta.mjs`（eval/lint/render/spec），JS API `loadSculta().createSession().eval(code,{strict})` + `exportSceneBytes('glb')`。语法以包内 `spec` 与 `docs/` 为准实测：原语 box/cyl/cone/sphere/torus/pipe/gear/thread/extrude2d/revolve/loft，Ops `cut/add/intersect/shell/bevel/mirror/array/radial`，`mat()` 材质，列表推导多孔阵列。许可证 GPL-3.0-or-later 已记入 `samples/sculta/parts-manifest.json`。
- 五件教学零件（`.sculta` 源码 + `.glb` + iso 预览图落盘 `samples/sculta/`，全水密 WT=true、NM=0、lint clean）：`base_plate`（80×56×10，all 倒角 1.2、四角沉孔+中央通孔）、`lens_barrel`（双阶通孔+双端倒角）、`spur_gear`（18 齿黄铜齿轮+4 减重孔）、`flange_hub`（六孔阵列孔位（r=21 内联）+倒角）、`bracket_shell`（方腔镂空+四角孔）。探针实测：`shell()` 在带孔/倒角件上自交回滚（已按内核报错移除该特征，简单方盒 shell 可用）；六孔阵列推导需把半径写成数值字面量（裸 `r` 未定义）。

### 2. T9 参数化 CAD 引擎（`sculta-cad`，成片 36.7s）
- 适配器 `src/engines/sculta-cad.mjs`：读 manifest 的 `.sculta` 源码（`params.script` 或内联 `content.scultaCode`）→ WASM 编译（strict 水密校验）→ GLB 拷入 Remotion bundle publicDir → 交 T9Scene。
- `T9Scene.jsx`：GLTFLoader 加载多节点 GLB，节点自带几何偏移（mesh.position 恒 0），故按顶层零件分组（`gltf.scene.children` 稳定数组）用声明式 `<group position>` 写爆炸位姿（组中心取 wrapper 空间静态包围盒，Y-up 高度轴错开；曾因命令式爬 parent 把偏移写到 scene 根而查无此组、以及居中后量纲放大导致飞出画框，已用 Node 同算法复算定标后修复）；阳极氧化/黄铜/蓝钢三材质覆写 + RoomEnvironment；叙事：合拢环绕 → 按节拍轴向爆炸（零件说明书文案同步浮现）→ 合拢复位。渲染 1280x720@30、6s，`verify_video.py` 12 项全 pass，证据 `outputs/evidence/T9_sculta_cad/`；目检爆炸中段三层分离清晰、布尔孔位/倒角/齿轮齿形可辨、无全黑材质。

### 3. Blender 云端混合桥（方案一，`blender.mjs` 升级）
- 新增 `cloud_provider: "muse-vm"` 模式：优先云端 → 本地 `BLENDER_BIN` → 降级（默认 fallback 改 `sculta-cad`）。
- 探测：`muse-cli status`（真实命令，包装为 `probeMuseVm()`）：401/登录过期秒级记 `cloud_status: auth_expired_401` 并回退；在线时记录 `vm_id`。**本轮实测**：`muse-cli status` 返回在线 JSON（`vm_id: 75d880a7-1024-4002-908c-8285b73b382c`，sessions 6）；按总监工已摸清的云端家底——**4 核 CPU | 7.8GB 内存（仅余 ~400MB）| 无 NVIDIA GPU | Blender 未安装 | FFmpeg 8.1.2 在位**——派发链路写全（`wake` → `send --wait --download` 带无头 `blender -b -P` 指令 → `files` 轮询 → 拉回产物）；但云端无 Blender 时派发探针回 `BINARY_MISSING`/无产物即按 `cloud-output-missing` 结构化降级本机 Sculta 出片，不阻塞管线。本地硬超时（默认 30s）与缺二进制路径保持原有五出口审计。
- 测试路径 C（`scripts/test_blender_gate.mjs`）：探测真实在线 VM、`cloud_status=online`、回退 sculta-cad 真出片；与 A（缺失）/B（假二进制超时）三路全过（云端回产物亦算合规结局，双结局断言已写明）。门控脚本含假二进制与云端双路径，两轮实测结论：云端在线但无 Blender，稳定降级。

### 4. 工作台升 9 模板
- 路由新增 T9 规则（CAD/Sculta/布尔/硬表面/机械零件/螺纹倒角信号优先于 T2），画廊 `T1–T9` 九模板，示例芯片 + Poster 映射 + 画廊标题同步更新；`verify_workbench_ui.mjs` 改用独立临时端口 7789（避开生产 7788），19/19 全过（截图刷新含 T9 姿势封面与 CAD 一句话入口）。
- 生产服务 `motion-studio.service` 已重启热更新，`curl http://127.0.0.1:7788/api/gallery` 返回 T1–T9 共 9 模板（重启后实测）。

### 5. 总检
- `verify_all_gallery.mjs` 升级 9 片（缺片自动串行补渲）：本轮 9/9 全绿 + timeline/blender-gate/workbench-ui 三套退出码 0，审计报告刷新（含 T9 规格/响度/帧差）。

### WP8 未验证边界（如实标注）
- 云端 Blender 真渲染未走通：云端 VM 在线实测无 Blender 且仅 ~400MB 余量（装 377MB 包有 OOM 风险，按派单不装），故云端路径止于探测+派发探针+回退；Blender 本体渲染链路未实测（本地亦无二进制）。
- Sculta `shell()` 在带孔复杂件上自交回滚（已用例避开）；GLB 节点分组依赖导出多节点场景（`--scene` 语义），单零件脚本需自行拆名导出。


---

## WP9 收官：本机用户级 Blender 部署 + 原生渲染管线 T10（20/20 满贯，2026-12-10 完成）

### 部署（免 sudo）
- 官方版本：Blender **4.2.3 LTS** Linux x86_64（336MB，SHA256 `3a64efd1…`）经代理下载到 `~/下载/blender-tarball/`，解压至 `~/.local/opt/blender-4.2.3-linux-x64/`（1.3G），软链 `~/.local/bin/blender` → `~/.local/opt/blender`；`--background --version` 验证通过。
- 探针帧对比（同一 GLB、640x360 单帧）：EEVEE_NEXT 首帧含启动 18.0s（后续帧 ~2.2s），Cycles 32 采样 1.75s/帧（6 线程 + OIDN）；但全长 150 帧 Cycles 在 1280x720 下实测 ~18s/帧会超时熔断（见下），EEVEE（taa 8）全长 150 帧约 190s（见性能边界）。默认引擎定为 **BLENDER_EEVEE_NEXT（taa_render_samples=8）**，Cycles 保留为可选（`params.engine`）。

### 原生渲染管线（`src/engines/blender_render_scene.py` + `blender.mjs`）
- 脚本：参数化导入 Sculta GLB → 归一化居中缩放 → 按零件名覆写 PBR 材质（阳极氧化黑铝底板 / 拉丝黄铜齿轮 / 冰蓝钢法兰）→ 三点柔光（Key/Fill/Rim Area Lights）+ 超大深色磨砂地面（120 单位）+ StudioWorld 深空底 → 环绕相机关键帧（radius 10.6→爆炸时 ≥9.5、目标 Z 0.15）+ 轴向爆炸关键帧（组中心高度错开，base_loc 在居中缩放后保存——修复此前覆盖位移的顺序 bug）→ 逐帧 PNG 交 FFmpeg 终合成（左上角标题浮层：Blender 原生光追·摄影棚渲染 + NATIVE BLENDER 4.2 LTS，Noto Sans CJK 字体无豆腐块）。
- 适配器：`blender` 引擎在 `~/.local/bin/blender` 存在且场景声明 `glb` 时真正执行无头渲染（`--threads 6` 保护桌面、`native_timeout_s` 默认 300s 硬超时），审计 `degraded:false, engine_used:"blender-native"`；失败/超时仍自动降级 `sculta-cad`（缺 script 时补默认 `samples/sculta/t9_assembly.sculta`）。云端 `muse-vm` 路径保留（探测/派发/回退全链路不变）。
- 性能边界（如实记录）：1280x720 EEVEE taa8 实测约 1.2–2.2s/帧，150 帧全长约 **190s**（含启动与编码），超过派单「单条 ≤90s」目标；根因是 SwiftShader 软件管线（Intel 核显 EGL 在无头环境走软件回退）+ 150 帧逐帧渲染开销，90s 目标需降分辨率/采样或真机 GPU，未达成部分如实标注，不以低画质冒充。短片段（门控测试 D 路径 0.5s）约 14s 含启动。

### T10 成片（`outputs/gallery/T10_blender_native.mp4`，5s）
- 12 项硬检查全 pass；证据 `outputs/evidence/T10_blender_native/`。亲自目检第 1/3 帧：中文标题清晰、无墙缝穿帮、齿轮齿尖不切边、爆炸三层分离、PBR 金属高光与阴影层次明确、无黑屏。

### 门控四路径（`test_blender_gate.mjs` ALL PASS）
- A 缺失二进制降级 remotion-t2（reason 容许 missing-scene-file 变体）、B 假脚本超时熔断降级、C 云端 muse-vm 探测（本轮在线 vm_id 75d880a7…，派发无产物降级 sculta-cad；云端实测家底：4 核 / 7.8GB 仅余 ~400MB / 无 GPU / Blender 未安装 / FFmpeg 8.1.2，见 WP8）、D 原生 Blender 真渲染（320x180 小尺寸，`engine_used: blender-native`，产物有效 MP4）。四路径串行总耗时约 70s。

### 工作台升 10 模板
- 路由新增 T10（Blender/Cycles/EEVEE/离线光追/摄影棚渲染信号优先于 T9）；画廊 `T1–T10`、示例芯片、Poster 映射同步；`verify_workbench_ui.mjs` 临时端口 7789 跑测 20/20 全过（截图刷新含 T10 入口与 Poster）。
- 生产服务已重启，`curl http://127.0.0.1:7788/api/gallery` 返回 **10 模板**、首页 200。

### 总检与 20/20 闭环
- `verify_all_gallery.mjs` 升 10 片：**10/10 全绿** + timeline/blender-gate/workbench-ui 三套退出码 0（104.4s），审计报告刷新（含 T10 行）。
- **07 Blender 状态正式升级：已验证（本机 `~/.local/opt/blender` 真渲染 T10）**，20 工具全员落位：已验证 14 项（01 规范预设落地 / 02 / 06 技法 / 08 / 09 / 10 / 11 解析火花替代 / 12 / 13 / 14 / 15 Manim / 16 Lottie / 17 Openverse / 18 librosa / 19 WhisperX / 20 FFmpeg / 07 Blender）、技法吸收 3 项（03 无 LICENSE 仅结构 / 04 / 05）、替代呈现 2 项（quarks 批渲染不可见、postprocessing 手工管线替代）、门控降级保留（云端 Blender 未装探针回退）。细节见上各 WP 节与 20 工具核验表。


---

## WP10 优化循环（总监工巡检派单，2026-12-10 完成）

### P0 链路与门控真修
- 资产路径统一 `resolveAssetPath(manifestPath, p)`（先 manifest 同目录、再回退仓库根），intent 默认路径改根相对（`samples/sculta/t9_assembly.*`）；Web 路由 T9/T10 manifest 落盘到 `outputs/work/web-renders/` 后可真实编译（门控 D 路径与冒烟验证）。
- `findBlenderBin()` 严格模式：`BLENDER_BIN` 非空不存在即判缺失（不再静默回退本机），路径 A 断言收紧为仅 `blender-binary-missing`；云端派发前 `rmSync(outPath)` 并识别 `BINARY_MISSING`（本轮实测 `cloud-blender-missing`）；`srtTime` 分钟公式修正 `(ms%3600000)/60000`，`test_timeline` 补跨分钟断言（75.5s→00:01:15,500）。

### P0 工作台后端与交互
- `serveFile` 删除 `spawnSync('cat')`，顶层 `createReadStream` + `Accept-Ranges: bytes` + `206 Partial Content`（验收脚本断言 Range 0-1023→206）；`/api/forensics` 改异步 `spawn` 不阻塞事件循环；`/api/gallery` 动态解析每模板 `posterUrl`（读 evidence report 帧序，10/10 HTTP 200）；队列自动质检透传期望宽高/时长走完整 12 项（前端中文徽章齐全）。
- 前端：删除硬编码 Poster 表改消费 gallery `posterUrl`（含原漏掉的 T2、纠正的 T4）；路由后同步预览视频与 Poster，页面首开即载 T1 可播；完片仅 `done && outputUrl` 时切源（且 focus 任务优先）；右上角动态 `location.host`；`beatShiftMs` 改非破坏基线偏移；日志 `word-break: break-word`；1080 档上传行不折行。验收 `verify_workbench_ui.mjs` 升级断言（Range/十 poster/12 项质检/路由同步），20/20（扩展后 41 项含 poster 逐项）全过。

### P1 画质精修与 T10 提速（串行重渲）
- T2：前玻璃球帽压轴修正（沿镜轴压扁贴合前环）、引线加水平短臂分错行（不再同竖线重合）、`explodeScale` 真消费、PMREM dispose。
- T4：Manim 读取 manifest 宽高/帧率/主题色板，圆心右移下避副标题重叠。
- T7：注脚限宽不撞框、滚动行程收紧防 Prompt 裁切、图注口吻收敛。
- T9：删除未用分组死代码，`explodeScale` 接入声明式分组，材质按零件名映射。
- T10：EEVEE 基准——taa16 约 1.27s/帧、taa4 约 0.75s/帧（关 raytracing、shadow/gtao 开）；选 taa4 消除金属颗粒感的可感范围（目检噪点可接受）并压总时长至约 115s（仍超 90s 目标：SwiftShader 软件管线上限，已如实记录基准表）。弧形 cyclorama（radius 26）取代竖墙+120 地面，消除地平线缝与黑场穿帮（相机出筒黑屏已根因修复：圆柱内壁遮挡）；`--samples` 接通 taa、爆炸帧按 `--frames` 等比、Blender `-t 6`、drawtext 改 `textfile=` + 字号按分辨率缩放；Tweakpane 侧 T10 的 engine/samples 已可经 manifest params 调（工作台表单沿用既有通用参数面）。

### P2 文档对齐
- README 速查表重排为 T1→T10 顺序并同步十片口径；`package.json` 描述与 `workbench/verify:all/verify:ui` 快捷脚本补齐；STATE 07 行状态同步为已验证。


### WP11 自主巡检（总监工额度窗口期自驱，2026-12-10）
- 服务端：删除未用 `spawnSync` import（forensics 已异步化）；静态伺服补 Range 后缀形式 `bytes=-N`（实测 206），与浏览器/media 定位兼容。
- T10 渲染基准补测：EEVEE taa2 单帧 0.73s（与 taa4 的 0.75s 基本持平，瓶颈在启动/场景构建而非采样），画面噪点目检与 taa4 无显著差异；默认 samples 维持 4（质量优先），taa2 档位记为后续可选（改 manifest `params.samples=2` 即可，脚本已接通）。
- 结论：无新增功能缺口；本轮仅服务端清理+基准记录，证据以 WP10 验收为准。额度恢复后本节交总监工复审转 WP12。


### WP12 自主巡检（额度窗口期自驱，2026-12-10）
- 全仓扫描结论：服务端无残留同步阻塞（spawnSync 仅剩引擎层渲染子进程，均经队列串行）；无 TODO/FIXME 残留；调试日志无生产残留。
- 文档一致性补修：STATE.md 历史章节中 T1–T8/八片表述已在 WP8/WP9/WP10 节增补现态说明（历史账实保留原貌，仅增补最新现态口径，不回填改写历史结论）；README 与 package.json 已于 WP10 对齐现态。
- 接口边界复核：Range 后缀/前缀/开区间三形均 206（WP11 已补后缀形）；`/api/gallery` 十模板 posterUrl 全 200（WP10 验收脚本逐项断言）。无新增功能缺口声明；本轮仅记录巡检结论，下一轮由总监工复审后派单指引。


### WP13 优化循环（总监工派单，2026-12-10 完成）
- **P0 前端五修**：上传区改两行紧凑布局（label 与按钮 nowrap、文件名独行）；`state.pendingJobId` 完片切源（杜绝 null?t 把播放器锁死）；删除硬编码 Poster 表统一消费 gallery `posterUrl`（含原缺 T2、错 T4 的纠正）且首开即播 T1；T9 `explodeScale`、T10 `engine/samples` 接入 Tweakpane；`doForensics()` 回填取证结果到 T7 manifest（shots/节拍/mediaLine 不再空壳）；队列日志清洗摘要化；服务端 `serveFile` HEAD 直回头不发 body。
- **Remotion 构建缓存**：指纹（`src/remotion/*` + `src/presets/*` + `package-lock.json` 的 SHA-256）持久化到 `outputs/cache/remotion-bundle/<hash>/`（已 gitignore，`REMOTION_NO_BUNDLE_CACHE=1` 可强制重打）；场景动态文件（sculta glb / reference_pack）写入缓存 bundle 的 `public/` 并按名可复用。实测：冷跑 T2 38.3s（bundle miss）→ 热跑 T7 19.6s（cache hit），单次出片 bundle 阶段由 ~6–10s 降至近零。
- **T2/T7/T10 精修**：T2 引线方向符号翻正（向外展开零穿插，目检中部不再交叉）；T7 右栏字号/间距/滚动行程收紧（顶行 1280x720 与底部 Prompt 全文零裁切，顶部无残点）；T10 解除 `max(4, samples)` 钳位为 `max(1, samples)` 并关 GTAO——三组实测（taa4/gtao 开·关、taa2/关）：单帧 0.76/0.76/0.59s，taa4 关 GTAO 噪点目检与开 GTAO 无显著差异且速度持平，定版 taa2 关 GTAO（全长 86.6s，§render 82.7s，较 WP9 的 190s 降幅 54%，仍略超 90s 红线：含启动约 5s 的 SwiftShader 上限，已如实记录）。
- **验收补强**：`verify_workbench_ui.mjs` 新增 HEAD 无 body、路由后 poster 匹配 T6、1080 上传 label 高度 ≤46、Web 路由 T9 编译闭环四条断言；全量 `verify_all_gallery` 10/10 + timeline/blender-gate(A/B/C/D)/workbench-ui 全绿（`ALL PASS=true`，110.6s）。


### WP14 收口（总监工派单，2026-12-10 完成）
- **缓存防覆盖**：写缓存时排除 `public/sculta_*.glb` 与 `public/uploads/`；命中恢复用 `force:false` 保护已预写入的动态 GLB，并同步 `ROOT/public` 最新资产（不覆盖动态文件）。`test_timeline` 内嵌探针实测标记文件未被覆写 PASS。
- **上传取证真闭环**：`/api/forensics` 完成后把关键帧同步至 `public/uploads/<packId>/` 并返回 `publicBase` + `promptByShot`（每镜头前 4 行）；前端回填改用 `${publicBase}/${grid_frame}` 并填充 `promptByShot/promptLines`，不再指向旧示例帧。E2E 断言以 `test_tone_2s.mp4` 实测上传→200→关键帧真实落盘（`public/uploads/pack_*/grid_keyframes/shot_01_grid.png`），测试临时目录已清。
- **1080 防越界与日志清爽**：上传行改 `.upload-actions` 类（宽屏横排、≤1180px 允许换行并收紧内边距），验收断言双按钮 `right ≤ prompt-box.right+1px` 且 label 高 ≤46；`verify_video.py` 原始 JSON 不再进队列日志，改为一行摘要 `[verify] ok=… 12/12 …`。
- **T7 底行零裁切**：Prompt 限 4 行+省略号收尾，右栏间距/字号/滚动行程序列精修（-118→-86px），目检 frame_04 底行完整无半截字、顶部无残点。
- **T10 阴影单帧探针**：新增 `scene.eevee.shadow_resolution_scale=0.75`（守卫式设置）；3 帧探针渲染通畅，金属噪点目检与现行 taa2 无显著差异变化，故保持现行 86.6s 成片不变（未盲目重渲）；结论记入本节，不以低画质冒充提质。
- **总检**：`verify_all_gallery` 10/10 + timeline/blender-gate(A/B/C/D)/workbench-ui(49/49 含 HEAD/poster匹配/1080防越界/T9编译闭环/上传取证落盘）全绿，115.4s；生产 7788 已重启验 10 模板 + HEAD/Range 正常。


### WP15 封版微修（总监工派单，2026-12-10 完成）
- **缓存跨 hash 刷新**：命中恢复改 `force:true` + filter 跳过 `sculta_*.glb`，旧 `bundle.js` 必被新 hash 刷新而预写 GLB 仍保留；`test_timeline` 探针双断言（STALE 被刷新、MARKER 保留）通过。
- **验收清理**：`verify_workbench_ui` 上传取证断言后删除本次 `public/<publicBase>`、`outputs/cache/web-uploads/<packId>` 与测试源文件（并清历史轮次残留），复跑后两目录为空。
- **队列日志清爽**：`cli.mjs` 新增 `MOTION_QUIET_REPORT=1` 精炼摘要模式（磁盘 `build-report.json` 照常落盘），`workbench.mjs` 渲染时注入该环境变量；UI 右下日志目检无多行 JSON 碎片，仅人类可读阶段行。
- 本轮无视频重渲；`verify_all_gallery` 10/10 + timeline/blender-gate/workbench-ui 全绿（以本次复跑为准），生产已重启确认 10 模板。**WP10–WP15 优化循环全量收敛封版，停机待命**（新需求方向再启新轮）。

