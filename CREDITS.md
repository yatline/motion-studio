# 上游项目来源与引用说明（Credits & Attributions）

本项目（**Motion Studio**）基于“复用优先”原则构建，整合了以下 **21 个上游开源/免费项目**（含 20 个动效与音视频生态工具 + `Sculta` 无头 CAD 建模引擎）。所有上游项目的知识产权归各自原作者所有，本仓库仅按对应许可证接入或吸收其公开设计技法。

---

## 一、渲染引擎与 3D 建模栈

| # | 项目名称 | 上游仓库 | 许可证 | 本项目引用方式 |
|---|---|---|---|---|
| 01 | **Remotion** | [remotion-dev/remotion](https://github.com/remotion-dev/remotion) | 自定义 Remotion License（个人、≤3 人组织、非营利可免费商用） | `npm` 依赖（`remotion` / `@remotion/renderer`），主力程序化视频引擎（T1/T2/T3/T5/T6/T7/T8/T9） |
| 02 | **Three.js** | [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT | `npm` 依赖（`three`、`@react-three/fiber`、`@react-three/drei`），3D 场景与爆炸拆解渲染（T2/T3/T9） |
| 03 | **react-three-rapier** | [pmndrs/react-three-rapier](https://github.com/pmndrs/react-three-rapier) | MIT | `npm` 依赖（含 `@dimforge/rapier3d-compat`），逐帧确定性刚体物理仿真（T3） |
| 04 | **react-postprocessing** | [pmndrs/react-postprocessing](https://github.com/pmndrs/react-postprocessing) | MIT | `npm` 依赖（T3 实际渲染采用 `three/addons` 同名 `UnrealBloomPass` 管线以确保时序稳定） |
| 05 | **three.quarks** | [Alchemist0823/three.quarks](https://github.com/Alchemist0823/three.quarks) | MIT | `npm` 依赖（接入粒子系统；T3 当前成片辅以同种子解析火花层保证可见） |
| 06 | **Manim** | [ManimCommunity/manim](https://github.com/ManimCommunity/manim) | MIT | `.venv` Python 依赖，傅里叶级数几何科普动画引擎（T4） |
| 07 | **Blender** | [blender/blender](https://github.com/blender/blender) | GPL-3.0 | 本机用户级部署官方 4.2.3 LTS，原生无头 `EEVEE_NEXT` 摄影棚 PBR 渲染（T10） |
| 08 | **Sculta** | [wrong-nebula/sculta](https://github.com/wrong-nebula/sculta) | GPL-3.0-or-later | `npm` 依赖 `sculta-3d`，纯 Rust/WASM 无头 CAD 实体建模内核（T9/T10） |

---

## 二、动效、交互与调参栈

| # | 项目名称 | 上游仓库 | 许可证 | 本项目引用方式 |
|---|---|---|---|---|
| 09 | **Motion** | [motiondivision/motion](https://github.com/motiondivision/motion) | MIT | `npm` 依赖，React 弹簧物理动效与转场（T1） |
| 10 | **GSAP** | [greensock/GSAP](https://github.com/greensock/GSAP) | Standard "no charge" license | `npm` 依赖，时间轴确定性逐帧步进驱动（T8） |
| 11 | **Lottie (lottie-web)** | [airbnb/lottie-web](https://github.com/airbnb/lottie-web) | MIT | `npm` 依赖，矢量动效逐帧渲染（T8） |
| 12 | **Tweakpane** | [cocopon/tweakpane](https://github.com/cocopon/tweakpane) | MIT | `npm` 依赖，Web 工作台右侧实时参数微调面板 |

---

## 三、音频、字幕与终合成栈

| # | 项目名称 | 上游仓库 | 许可证 | 本项目引用方式 |
|---|---|---|---|---|
| 13 | **FFmpeg** | [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg) | LGPL/GPL | 本地 `FFmpeg 9.0.1` 二进制复用，负责终合成、混音、响度标准化与客观验收 |
| 14 | **librosa** | [librosa/librosa](https://github.com/librosa/librosa) | ISC | `.venv` Python 依赖，音频 BPM 与节拍峰值提取（T6/T7） |
| 15 | **WhisperX** | [m-bain/whisperX](https://github.com/m-bain/whisperX) | BSD-2-Clause | `.venv` Python 依赖，CPU int8 语音转录与词级强制对齐字幕（T6） |
| 16 | **Openverse API** | [WordPress/openverse](https://github.com/WordPress/openverse) | 代码 MIT（音频按单条 `license` 过滤） | 免 Key 检索免费配乐，白名单仅保留 `cc0/pdm/by/by-sa` 并生成 `attribution.json` |

---

## 四、设计规范与技法参考（仅吸收规则/结构，未直接复制代码）

| # | 项目名称 | 上游仓库 | 许可证 | 本项目引用方式 |
|---|---|---|---|---|
| 17 | **motion-design-skill** | [lottiefiles/motion-design-skill](https://github.com/lottiefiles/motion-design-skill) | MIT | 提炼迪士尼 12 法则、时长与缓动预设至 `src/presets/motion.mjs` |
| 18 | **Remotion Skills** | [remotion-dev/skills](https://github.com/remotion-dev/skills) | 无 LICENSE 文件 | 仅参考其技能路由与分册组织结构，未复制其文本与代码 |
| 19 | **hairline** | [lucasmarkes/hairline](https://github.com/lucasmarkes/hairline) | MIT | 吸收等距单线描绘与镜头巡演技法，自研实现于 `T5Scene.jsx` |
| 20 | **anatomy** | [wheresryan22/anatomy](https://github.com/wheresryan22/anatomy) | MIT | 吸收机械零件清单与分层结构思路，用于 `T2` 爆炸拆解 |
| 21 | **anatomy-reveal-skill** | [annnguyentt/anatomy-reveal-skill](https://github.com/annnguyentt/anatomy-reveal-skill) | MIT | 吸收“合拢 → 爆炸拆解 → 复位”叙事弧线，改用 WebGL + FFmpeg 实现 |

---

## 五、参考方法论来源
- **参考视频机器取证与分段复刻方法**（`T7`）：参考自 X 平台创作者 `@LiEvancool` 分享的 1:1 爆款视频拆解法（`ffprobe` 硬指标、2fps 接触表、10% 坐标网格、微动/强动词分档、纯 ASCII 分段提示词）。
