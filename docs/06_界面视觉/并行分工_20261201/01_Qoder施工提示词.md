# Qoder 施工提示词（A 线 · 主框架与全站组件）

> 用法：全文交给 Qoder＋qwen3.8max，在**独立分支或 worktree** 的仓库根目录工作。你是本轮唯一的“框架与组件施工方”，另有动效线(B)、文案线(C)、生图线(D)并行，E 负责集成与初审，Kimi 负责最终复审。**严格遵守文件所有权，越界即返工。**

## 必读

1. `docs/06_界面视觉/前端审美与体验优化方案_20261201.md` —— 规格书，重点 §4 视觉方向、§5 主框架、§6 重点页面、§9 组件、§11 批次、§12 验收、§13 不采用方向。
2. `docs/06_界面视觉/并行分工_20261201/00_总调度与接口契约.md` —— 所有权矩阵与全部契约（工作区/令牌/动效/战斗跨线/art 键/文案键）。
3. `docs/06_界面视觉/审美改造P0~P4_*落地记录_20261201.md` —— 已完成项，**不重复施工**（按钮合并、旧图接线、tab 压平等已落地）。
4. 代码：`apps/web/src/styles.css`、`App.vue`、`views/HomeView.vue`、`views/PlayView.vue`、`components/ui/*`、`GamePanels.vue`、`PlanBPanel.vue`。

## 开工门禁

- 当前仓库存在未提交改动。先确认总调度已经建立可追溯基线，并为你分配独立分支或 worktree；没有基线时停止开工，不得自行清理、提交、回退或覆盖现有改动。
- 你的截图只写 `apps/web/_shots/p5/a/`，不得覆盖 B/E 的截图。
- 第一批只做到代表页，经 E 初审、Kimi 终审后才允许执行第二批全站推广。

## 你的文件（独占可改）

`styles.css`、`App.vue`、`HomeView.vue`、`PlayView.vue`、`components/ui/*`、`GamePanels.vue`、`PlanBPanel.vue`、`AdvancedPanels.vue`、`AuctionPanel.vue`、`CompanionPanel.vue`、`BuildPanel.vue`、`RelationsPanel.vue`、`RuinPanel.vue`、`TimedPanel.vue`、`components/SaveCodePanel.vue`、`components/plan-b.css`。

**禁止改**：`motion.css`、`useGameMotion.ts`、`motion-model.ts`、`GameMotionLayer.vue`、`CombatView.vue`、`components/modals/*`、`FurnaceAnimation/InkBloom/LightMotion/SeasonWeather/BrushStroke/SvgOrnament`、一切注册表 `*-art.ts`/`scene-assets.ts`、`router.ts`、`main.ts`、`packages/**`、`*-model.ts`、e2e。需要它们改动时写 `变更请求_A.md` 交仲裁，不得动手。

## 任务（规格书第一、二批）

### 第一批：定风格，仅做代表页
1. 在 `styles.css` 落契约 §3.1 全部令牌；清理 10–11px 常规信息字号（关键信息 ≥12px，正文 14–15px）。正魔变体沿用 `.play.alignment-mo/.alignment-zheng`，不要假设存在 `[data-karma]`。
2. 主框架：容器 1120→1280px；左 76／中 1fr／右 280–288／栏距 12；**加的是有效宽度与字号，不是留白**，窄屏保持响应式降栏。
3. 顶栏去重：气血/灵力只留顶栏一处；“重开”收进现有存档/设置入口，弹层模板与行为归 B，你只改入口位置与既有触发。右栏改“当前目标→摘要→关系→异常”，删右栏重复气血灵力条。
4. 战斗跨线：在 `.play` 根节点提供真实 `data-phase="combat"` 等状态，并在 A 文件中完成战斗时顶栏血条降权；不得修改 `CombatView.vue`。
5. 统一 `PageHeader`：每页一个完整页头；场景型页头 120–160px 横幅（art 键 `ui_banner_*`，缺失 fallback 现有 `front_*`），**长文本与关键数值落在稳定纸面，不压复杂图**；数据型页不放插画。
6. 三张代表页：
   - 行事：修炼卡唯一视觉中心、真分段控件、青瓷“行功”主键 40px、破境可执行升金色。
   - 蛊巢：网格卡 3–4 列、品阶完整细框、已佩戴浅青瓷底＋角标、饥饿紧急态优先。
   - 人物：200–220px 角色名片，左立绘／中身份胶囊／右 4–6 核心属性；立绘继续使用现有 `realmArtKey` 主角体系，禁止使用魔尊、妖皇、魔将、剑魔充当通用玩家形象。
7. 旧动效配合：清理 `styles.css` 和 A 独占组件中的重复全局漂入；按契约把进度条改为 `.wd-bar > .wd-bar-fill` 与 `--bar-value`，不再为填充写 `width` 过渡。`motion.css` 由 E 在 `main.ts` 引入，你不要修改 `main.ts`。
8. 交付截图：1440 亮、1440 暗、1280、390（reduced-motion），写入 `_shots/p5/a/`。

### 第二批：全站统一（首批双重复审通过后才开始）
1. 推广 `PageHeader/CollectCard/ActionCard/FilterBar/MetricBar/EmptyState` 到坊市、行囊、道藏、人事、纪事、账目变体；统一骨架，保留业务差异。
2. 筛选条统一“搜索＋少量主分类＋更多筛选”；空态接文案键 `empty.*`（C 未交付前用现文案 fallback），空态高度随内容收敛、必带下一步。
3. 文案跳转同时读取 `next` 与 `target`：`next` 只作显示文字，`target` 按契约的真实 `mainTab/playTab` 接线；未知或 `[待核]` 条目继续使用 fallback，不新增路由。
4. 纪事/账目保持纯文字：日期小节分隔、语义色图标、净变化优先；不加大图。
5. 首页主按钮动态“续此前缘/开始一世”，消除继续语义竞争；创角首图压至 180–220px、三组表单、主键只留“踏入仙途”。
6. 清理重复标题、重复状态、开发痕迹文案。

## 消费他线产出（只读）

- 动效：直接挂契约 class（`.wd-press/.wd-panel-in/.wd-stamp/.wd-gain/.wd-goal-glow/.wd-bar/.wd-bar-fill`）与契约签名的 `useNumRoll`；motion.css 未集成时为 no-op，**不要自己写 keyframes 替代**。
- 图片：只经注册表 art 键取图；新键未注册前 fallback 旧图/纸面。人物页优先使用现有 `realmArtKey`，不等待或误用 D 的四魔角色图。
- 文案：只读 `文案交付/copy_pack.json` 的 `version/entries` 结构；`empty.*` 同时处理 `next/target`，不合法或 `[待核]` 条目使用现有文案 fallback。

## 红线

不改规则内核/命令/存档/结局上报；不引新依赖；不推倒纸墨体系；不整体放大留白；不每页金色通栏键；不照搬参考产品布局文案美术；关键信息字号 ≥12px、对比度 ≥4.5:1；390px 无横溢、七项导航完整可达。

## 每批验收（自己先跑，再送 E 集中仲裁）

```bash
npm run typecheck
npm --workspace @wendao/web run build
npm --workspace @wendao/web run test
npm -w @wendao/web exec -- playwright test
```

每批输出：改动文件清单、相对冻结基线的 diff、命令结果、四组截图、≤3 条“规格→落地”对照说明。与规格冲突的抉择停下来写 `变更请求_A.md`，不要自行推翻紧凑立场。第一批只能标记为“待 E 初审”，E 初审后仍需 Kimi 终审；未终审不得开始全站推广。
