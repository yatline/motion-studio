# Motion Studio — 通用动效与自动视频工作台

一句话说清：**你说想要什么样的视频，它就自动路由到合适的引擎、排好分镜、串行渲染出片，并用客观验收器逐片质检。** 全部在本机完成（无独显也能跑，软件渲染兜底），原素材只读不覆盖。

## 这是什么 / 解决什么问题

刷到想复刻的爆款、想给产品做爆炸拆解、想把一句话变成卡点字幕……过去要拼五六个工具手动对时间轴。本工作台把这件事收成一条线：

- **统一契约 `manifest.json`**：所有类型（动力字、3D 拆解、物理粒子、数学动画、SVG 线条、口播字幕、参考取证、网页动效）先写成一份 manifest，引擎只认契约；
- **确定性渲染**：Remotion 逐帧驱动（物理预计算快照、GSAP 时间牌、Lottie 逐帧步进），同一输入永远得到同一输出帧；
- **终合成一套**：FFmpeg 拼接/转场（xfade 重叠严格核算）+ 双轨混音（人声优先 sidechain）+ loudnorm 响度 + faststart；
- **客观验收**：每片自动跑 `verify_video.py` 12 项硬检查（规格/解码/响度/非黑屏/帧动态……），黑屏与死帧当场拦截。

## 一键启动工作台（推荐入口）

```bash
./start-workbench.sh          # 默认 http://127.0.0.1:7788（PORT 环境变量可覆盖）
```

打开浏览器后：左栏输入一句话（如「竖屏口播卡点字幕」「镜头爆炸拆解」）→ 点「智能路由」自动选模板并生成分镜；右栏 Tweakpane 拖拽微调画幅/主题/人格/BPM/文案；点「渲染出片」走串行队列，完成后自动质检并播放。左侧画廊 T1–T10 一键切换浏览；上传参考视频可走机器取证。

> 端口纪律：工作台只用 **7788**，不碰 8931（照片工作台）、5199（OpenChatCut）、6767（Paseo）、8787。服务是 Node 原生 http 零框架，冷启 <1s。

## CLI 常用命令

```bash
# 渲染任意 manifest（唯一契约入口）
node src/cli.mjs render samples/manifests/t1_demo.json --out outputs/gallery/T1_kinetic_typo.mp4

# 参考视频机器取证（切镜/网格/BPM/分段提示词包）
node src/cli.mjs forensics <input.mp4> --out-dir <pack_dir>

# 客观验收一条成片
python3 scripts/verify_video.py <video.mp4> --expected-width 1280 --expected-height 720 --expect-audio

# 全画廊总验收（自动补渲缺片 + 8 片验收 + 3 套子测试）
node scripts/verify_all_gallery.mjs

# 环境复现（Node 依赖见 package-lock.json；Python 依赖在项目内 .venv）
npm install
bash scripts/setup_python.sh
```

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

---

- 主仓库基线（仅合入已通过监工真实验收的工作包）：`/home/ytl/Projects/motion-studio` (`main`)
- 隔离开发 Worktree：`/home/ytl/Projects/_worktrees/motion-studio-dev` (`feat/workbench`)
- 生产保护边界：严禁修改 `/home/ytl/Projects/ai-auto-clip`（含 8931 照片工作台与 5199 OpenChatCut）及 `/home/ytl/Projects/paseo`。
