# 技法预设笔记（来自 5 个 Skill 仓库的规则吸收，WP0）

> 来源均为浅克隆到 `probes/refs/`（gitignored，不随仓分发）后阅读提炼的**自有表述**，
> 不是原文转载。后续 WP 实现时按本笔记编码，不整仓搬运。
> 许可证：01/04/05/06 为 MIT；03 `remotion-dev/skills` 仓库**无 LICENSE 文件**，只吸收结构与做法、不复制其文本/代码。

## 01 motion-design-skill（LottieFiles, MIT）→ 全局动效预设

- **三支柱先行**：任何动画先定情感意图（joy/calm/urgency/elegance）、运动人格（Playful/Premium/Corporate/Energetic）、主属性（位移/缩放/旋转/透明度），再談参数。
- **时长表（UI 语境，视频需按步放慢）**：微反馈 80–180ms；标准转场 200–400ms；戏剧揭示 600–1200ms。距离缩放：100px 为基准，200px≈1.3×，400px≈1.6×。
- **缓动纪律**：入场用减速曲线（decelerate）、出场用加速曲线（accelerate）；每种人格定一条「签名缓动」覆盖约 80% 动画。
- **迪士尼 12 法则的 UI 转写**：预备（anticipation，如缩放至 0.97 蓄力）、挤压拉伸（squash & stretch）、跟随/重叠（follow-through，阴影晚 50ms 到）、缓入缓出、弧线运动、次要动作、时间节奏、夸张、弹性实体、吸引注意力（staging）、视觉清晰。
- **编排**：多元素场景用 1/3 规则（同时运动元素不超过约三分之一画面职责）+ stagger 错峰；先定 hero 元素再加次层与环境层。
- **落地方式**：本工作台把以上编码为 manifest 的 `easing` 预设集（decelerate/accelerate/spring/stagger）与时长档（quick/standard/slow），供 Remotion/Motion/GSAP 场景共用。

## 03 remotion-dev/skills（无 LICENSE，仅吸收结构）→ Remotion 工程规范

- 官方 skills 是**路由式**组织：顶层 best-practices 只做分流，具体能力分册（create / markup / captions / elements / maps / multimedia / render / studio / interactivity / license）。
- 可复用做法：新项目先走 create 分册的脚手架约定；markup 讲究可编辑性（Studio 内可改）；字幕、地图、多媒体处理各有独立分册，说明侧重点稳定。
- **license 分册的存在本身作提醒**：Remotion 是双轨许可（见 STATE.md 14 号），商用前先核资格。
- 本工作台采用同样的分册意识：Remotion 场景组件按 captions / kinetic-text / product-card 分目录，渲染入口统一走 `@remotion/renderer`。

## 04 hairline（lucasmarkes, MIT）→ T5 SVG 线条引擎的技法

- **一物一意**：一个图形只讲一件事；需要标签才能读懂的「概念」不成立。
- **工程师法**：固定引擎（kernel）与页面（bench）不改，只写图形本体（mount 接口）；图形用等距线条+圆角实体构成，指针/参数驱动形变。
- **巡演（tour）**：预置 3–6 个视点位移点，无人操作时自动走一圈展示；页面播放按钮触发，图形本身永不自演。
- **参数三档**：单参数在 0 / 0.5 / 1 三个读数单调变化，中间值为默认——适合映射到工作台 Tweakpane 面板。
- **验收法**：构建后自动截图成表（look sheet）逐格肉眼核查 + 校验器拦截；「没看过的不能说做完」。
- 落地：T5 先做静态等距线条 + 路径描绘（stroke-dashoffset）动画版，指针交互版延后。

## 05 anatomy（wheresryan22, MIT）→ T2 机械剖面/解剖图的技法

- **对象即解释**：不画箭头方框标签，要造一台真实可认的物理机器，机制与概念一一映射；禁止照抄参考图对象，只借质感。
- **零件密度**：Figure 级 40–80 个零件（底座/结构/机构/控制/主体分组），每个零件必须坐在另一个零件上、以真实端点收尾；1× 读作一台机器，4× 仍有真实细节可查，空脸=未完成（但纯属装饰的噪点除外）。
- **几何一次构建**：静态路径预计算（板/柱/挤出/车削 lathe/管 tube），运动件在静止位构建后整体平移，仅形变件逐帧重建；重复件按真实深度排序（painter's order），包裹件拆前后半。
- **审计文化**：`--audit` 几何审计（不穿透、端点落座、折叠、深度序）+ 线条端点检查必须清零；修复靠改几何而非排序键偏移。
- **呈现框**：卡片含编号/标题/操作提示/实时读数，图内文字至多一个小刻字标签。
- 落地：T2 的「产品解剖」先以 SVG 等距剖面（参考其 kit 的 lathe/tube 思路自写）实现，真 3D 爆炸版走 T3 的 Three.js 路线，两者共用零件清单数据结构。

## 06 anatomy-reveal-skill（annnguyentt, MIT）→ T2 产品拆解成片的流程

- **同一几何双输出**：对象逐件以凸体真实尺寸建模 → 既能转角度拆分（交互页），又能按镜头表渲染成片（9:16 等多画幅、30fps、默认 10s、3–60s）。
- **输入两路**：照片→只作轮廓/比例/材质参考，禁止描摹或贴像素；仅名称→先查真实尺寸与内部结构（拆解资料最佳），再列假设。动几何前先交一份 spec（尺寸/特征/零件组/要动的特征）。
- **成片节拍**：翻滚入场 → whip 甩镜到细节特写 → 一个特征实际运作 → 爆炸拆解 → 合拢定格 hero 镜头；运动模糊按画面位移量逐帧计算（whip 高子帧、停顿低子帧）。
- **管线**：脚手架复制模板 → 建对象 → 单文件描述对象 → 选画幅时长（长片加节拍而非拉伸）→ 逐拍编排 timeline → stills 检查 → 扫描审计清零 → 后台渲染（约 2 分钟/秒成片，渲染期间机器勿跑浏览器重活）→ 抽帧接触表终检。
- **硬约束**：几何-only（用户/网络/生成图不进画面，装饰靠面部 SVG 或凸起件画）；片尾无声，音乐后配。
- 落地：本工作台 T2 第一版先用 Three.js 凸体零件复刻该节拍（入场/特写/运作/爆炸/合拢），渲染走确定性帧序列而非其 puppeteer 截图管线；其 ImageMagick 依赖点 WP3 前再议（本机缺 `magick`，见 STATE.md）。

## 未吸收、后续再议

- hairline/anatomy 的完整 kit（各自数万行）WP0 不搬运；WP3 按 T5/T2 需要逐个场景重写所需子集并保留 MIT 出处说明。
- motion-design 的 Creator MCP 云渲染路径与本机管线无关，不接入。
