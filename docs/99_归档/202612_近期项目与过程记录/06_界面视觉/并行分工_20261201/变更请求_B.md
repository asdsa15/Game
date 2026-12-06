# 变更请求_B（B 线 · 动效与战斗施工）

> 日期：2026-12-02
> 基线：e891569；B 线分支：`p5-b-motion-combat`（工作树实际为多线共用，见 §5）
> B 线首批（B1 全量 + B2/B3 样张）已交付，详见《B线交付说明_20261202.md》。

## 1. 集成请求（E 线独占）

`main.ts` 引入 `apps/web/src/motion.css`（B1 集成完成的唯一判据）。引入前 B 不宣称动效已生效。
当前 A 线已在 `styles.css` 提供 `.wd-bar/.wd-bar-fill/.wd-press` 等静态基线；`motion.css` 只补
时长/缓动令牌、keyframes 与过渡，`.wd-bar-fill` 仅声明 `transition`，不重复视觉基线，层叠以
「A 静态基线 + B 过渡」为准（与变更请求_A §二.5 一致）。

## 2. 移交裁决的跨线事项（来自《变更请求_A.md》§二.3/§二.4，B 未执行）

以下两件 A 线点名请 B 做，但目标文件不在 B 已发布的独占清单（00 契约 §二）内，
按「越界即返工」原则未动，待 E/用户确认归属后执行（工作量都很小）：

1. `components/modals/SavePanel.vue`：新增「重开此世」危险入口
   （`window.confirm('重开此世？…')` + `game.reset()`，语义对齐 PlayView 现行 `restart()`）；
   落地后 A 删除右栏临时 `.rail-restart`。
2. `components/modals/BreakPanel.vue:114`：旧 `wd-progress-fill width%` 迁移到
   `.wd-bar > .wd-bar-fill`（`--bar-value` 0–1，可加 `.wd-bar hp` 配色）。

## 3. B2 移动端贴底行动区的外部依赖

`CombatView` 的移动端行动区已写好 `position: sticky; bottom: 0`，但真实滚动容器是外层
`.stage`，中间隔着一层 `.combat-embed`（overflow-y:auto，属 PlayView/A 域）。sticky 参照系
被该层截胡：移动端当前 `.combat-embed` 自身不滚动（stage 滚动），贴底不生效；行动区现按
「流末 + 内部滚动（max-height 56vh）」工作，e2e 移动战斗用例全部通过。两个解锁方案任选其一：
- A 将移动端 center-col 约束高度（embed 内滚）→ B 的 sticky 立即生效，零改动；
- 或经双重复审后由 B 改为 fixed 停靠条（需 A 提供底部导航高度契约）。

## 4. GameModal 新增 API（向后兼容，需 A/E 接线）

- 新增可选 prop：`variant?: 'tool' | 'ritual'`（默认 tool）、`artKey?: SceneAssetKey`（经注册表）；
  新增可选 `footer` 插槽（仪式主键容器，样式随 ritual 鎏金化）。
- 建议接线点：PlayView 的 prompt 弹窗（tribulation / break-result / fate-choice 等）传
  `variant="ritual"` 与对应 art 键；FX 只接 E 已清洗、单项检查并注册的正式产物，单事件未完成时保留 CSS/静态帧 fallback，不等待 D 整批双审。
- 仪式型样式样张为 DOM 注入预览（`b-modal-ritual-preview-*.png`），非正式接线。

## 5. 事故备忘（契约〇.5）

09:24 B 线为做基线验证执行过 `git stash push -u`（标签 `b-line-wip-verify-baseline`），
当时共享工作树上混有 A 线在途改动，一并入栈；`apply` 因 A 线并发写回而中止（未 pop、未 drop）。
现状：A 线文件已由其自身重存回树；B 线 6 个跟踪文件已由 B 从 stash 选择性恢复。
**stash@{0} 是 A 线 09:24 时点副本的最后一份快照，未经 E 与 A 核对前不得 drop。**
经验教训：共享工作树期间任何 `stash/checkout/reset` 类状态变更命令都需先 `git status` 复核。

## 6. e2e 归因

`golden-paths:926` 与 `mobile.spec:153`（“重开”两测）在共享树上失败的原因是 A 线在途
PlayView 将按钮改名为「重开此世」并移位：HEAD 基线上两测均通过（B 已实测），
B 改动不触碰该路径。正式处置待 A 完成 SavePanel 迁移后由 E 更新 e2e 断言。
