# 变更请求_A（A 线 · Qoder 施工）

> 日期：2026-12-02
> 基线：e891569（20261201 审查修复批次，master）
> A 线分支：p5-a-frontend（已建，但工作树被 B 线切至 p5-b-motion-combat）

## 一、事故报告（契约〇.5：立即停下，不做自动修复）

A 线施工中途，B 线会话在**同一工作目录**执行了：

1. `git checkout -b p5-b-motion-combat`（当前目录已切到该分支）；
2. `git stash -u`，stash 标签 `b-line-wip-verify-baseline`（stash@{0}，含 untracked 提交 8995d9a）。

该 stash 把**整个工作树**收走，其中混有 A 线尚未提交的第一批施工内容。经核对 stash stat 与当前工作区：

| A 线文件 | 状态 |
|---|---|
| `styles.css`（P5 令牌/wd-bar 基线/PageHeader 样式/btn.jade/字号清理/medallion 删除/stage 1280/panel 漂入删除） | ❌ 全部在 stash@{0} 内 |
| `views/PlayView.vue`（data-phase、右栏目标前置、血条去重、重开移位、行事页 PageHeader+修炼卡、人物名片、正魔轴 wd-bar、scoped CSS） | ❌ 全部在 stash@{0} 内 |
| `components/ui/TopStatusBar.vue`（wd-bar 迁移） | ❌ 在 stash@{0} 内 |
| `components/ui/CappedProgress.vue`（wd-bar 迁移） | ❌ 在 stash@{0} 内 |
| `components/RelationsPanel.vue`（wd-bar 迁移） | ❌ 在 stash@{0} 内 |
| `components/ui/PageHeader.vue`（新建） | ✅ 幸存（untracked） |
| `components/PlanBPanel.vue` script（徽标紧急态前置、isActiveCard） | ❌ 在 stash@{0} 内 |
| `components/PlanBPanel.vue` CSS（3–4 列网格、品阶全框、is-worn、手机 2 列） | ✅ 幸存（stash 之后写入） |
| `components/plan-b.css`（字号 ≥12px） | ✅ 幸存 |

风险：B 线恢复 stash 时，A 线上述改动会一并回到工作树（与 B 线 CombatView/GameMotionLayer/modals.css/useGameMotion/SeasonWeather 改动混在同一 stash）。**A 线不自行 apply/pop**（共享工作树禁止裸 pop；且 B 线可能正在跑基线验证）。

## 二、请求事项

1. **总调度/用户裁决恢复顺序**：建议 B 线完成基线验证后 `git stash apply`（保留 stash 副本），A 线复核上表文件全部回位后继续第一批收尾（截图 + 四命令回归）。若 B 线已另行恢复，请知会 A 线。
2. **工作区隔离**（契约〇.3）：A/B 不得共用同一工作目录。建议 B 线用独立 worktree（`git worktree add ../wendao-p5-b p5-b-motion-combat`），或由总调度排他时段。A 线可迁往独立 worktree 继续。
3. **B 线**：存档弹层（SavePanel，B 独占）需新增「重开此世」危险操作入口（confirm + game.reset()）。A 线已把重开从顶栏撤下，集成前临时收在右栏道况卡底部（`.rail-restart`，A 侧样式），SavePanel 入口落地后由 A 删除临时链接。
4. **B 线**：`components/modals/BreakPanel.vue:114` 仍是旧 `wd-progress-fill width%` 结构，按契约 §3.2 归 B 收敛到 `.wd-bar > .wd-bar-fill`。
5. **E 线**：`motion.css` 已由 B 产出（untracked），尚未在 `main.ts` 引入（E 独占）。A 已按契约在 `.wd-bar/.wd-bar-fill/.wd-goal-glow/.wd-press` 挂好类名与静态基线样式（styles.css，无过渡动画），motion.css 集成后请复核基线样式与 B 样式的层叠关系，以 B 的过渡/动效为准。
6. **A 线备注**：`.wd-pagehead`（PageHeader）与 `.wd-bar` 基线样式写在 `styles.css`（A 独占），属契约允许的「motion.css 未集成前的静态基线」；未复制任何 keyframes。

## 三、A 线第一批完成度（事故前）

- A1 令牌 ✅（在 stash）｜A2 主框架 1280/76/1fr/288/12 ✅（在 stash）
- A3 顶栏去重 + 重开移位 ✅（在 stash）｜A4 data-phase + 战斗降权 ✅（在 stash）
- A5 PageHeader 组件 ✅（幸存）+ 行事页接线 ✅（在 stash）
- A6 行事 ✅（在 stash）｜蛊巢 CSS ✅（幸存）+ script ❌（在 stash）｜人物 ✅（在 stash）
- A7 全局漂入清理 ✅ + wd-bar 迁移 4 处 ✅（均在 stash）
- A8 截图与回归 ⏸ 待恢复后执行

## 四、恢复后状态与交接（2026-12-02，A 线停工点）

E 线已定向恢复五文件（styles.css / PlayView / TopStatusBar / CappedProgress / RelationsPanel），
A 线复核全部回位；PlanBPanel 丢失的 script 部分（徽标紧急态前置 + isActiveCard + 模板绑定）已由 A 重做。
另补齐 PlayView / HomeView / SaveCodePanel 小字号清理（10–11.x px → 12px；DungeonPanel 不在 A 所有权清单，未动，遗留 11 处待归属方处理）。

已验证（在恢复后的合并工作树上）：

- `npm run typecheck` ✅（全仓）
- `npm --workspace @wendao/web run build` ✅
- `npm --workspace @wendao/web run test` ✅ 147/147（18 文件，含 B 线 useGameMotion.test）
- Playwright：全量首跑 49/52，3 条 portable.spec 失败；**单跑 portable.spec 4/4 全过**，疑似全量并发资源竞争 flaky。复跑全量中途被用户叫停，未出最终结论——接手方请择机复跑一次全量 E2E 确认。

未完成（移交）：

1. A8 截图：脚本已备好 `apps/web/_shot_p5a.cjs`（临时文件，未入库；用法：先 `npm --workspace @wendao/web run build`，再 `apps/web` 下起 `npx vite preview --port 4173`，然后 `node _shot_p5a.cjs`）。产出 12 张（行事/蛊巢/人物 × 1440亮/1440暗/1280/390，reduced-motion）到 `apps/web/_shots/p5/a/`。截图完成后删除该脚本。
2. 全量 E2E 复跑确认（见上）。
3. 交付包：改动文件清单、相对基线 e891569 的 diff、四命令结果、截图、≤3 条「规格→落地」对照，标记「待 E 初审」。
4. 注意事项：当前工作树混有 B 线已恢复的改动（CombatView/GameMotionLayer/modals/useGameMotion 等，部分已 staged），分支为 `p5-b-motion-combat`；A 线分支 `p5-a-frontend` 建立后未提交过任何内容。提交拆分由 E/总调度处理，A 线未做任何提交。
5. `motion.css` 尚未在 `main.ts` 引入（E 职责）；A 线 `.wd-bar` 静态基线与 B 线样式的层叠关系待集成时复核（见第二节第 5 条）。

---

## 五、文案落地（copy-v1.1）跨线请求 · 2026-12-02

> 背景：C 线 copy-v1.1 已按终审补丁修订，A 线完成接线机制与可接项（见 `文案落地交付_A_20261202.md`）。
> 下列 5 组事项**不在 A 线所有权内**，A 未动手，逐条给出精确落点，请 E 初审后分派。

### 5.1 e2e 定位器（E 独占，A 禁止改）——3 条用例因文案变更必然失败

本次全量 E2E：**49/52 通过，3 条失败，全部为文案/定位器不同步，无功能回归**。逐条给出一行修法：

| 用例 | 位置 | 现状断言 | 需改为 | 原因 |
|---|---|---|---|---|
| 存档文本码可导出，篡改后拒收 | `e2e/golden-paths.spec.ts:438` | `getByRole('button', { name: '导出当前进度' })` | `name: '导出文本码'` | `btn.export_code` 接线 |
| 同上 | `:443` | `toContainText(/此码残缺或已被改动\|签名无效\|格式无效/)` | 正则加 `文码残缺`（如 `/此码残缺或已被改动\|文码残缺\|签名无效\|格式无效/`） | `micro.import_bad` 接线 |
| 时限与人事面板可访问并显示空态 | `:735` | `toContainText('此处尚无线索，先循迹寻来。')` | `toContainText('遗迹隐于山川，尚无线索。')` | `empty.yiji` 接线 |
| 结局成功标记按用户和种子持久化 | `:991` | `getByRole('link', { name: '开始游戏' })` | `getByRole('button', { name: '续此前缘' })` | `btn.start/btn.continue` 接线：首页主按钮按存档状态只显示一个，本例已 seed 存档故为「续此前缘」按钮（非链接） |

说明：`btn.start` 无存档时仍是 `<RouterLink to="/play">`，文案为「开始一世」；若 E 希望用例稳定，可在 `:991` 前清空存档，再断言 `link '开始一世'`。两种改法均可，取决于该用例想验证哪条路径。

### 5.2 行囊空态（`components/modals/BagPanel.vue`，B 独占）

`empty.xingnang`（行囊萧然…→ 前往坊市 `play/craft/craft`）需在 BagPanel 的「全空」分支接入 `EmptyState`。
A 已提供通用组件 `components/ui/EmptyState.vue`（props：`copy-key`/`variant`/`title`/`compact`，缺键自动回退插槽旧文案），B 可直接复用，无需自写空态样式。

### 5.3 存档/同步类微反馈（`stores/game.ts`，模型层归 E）

`micro.save_ok`、`micro.save_fail`、`micro.syncing`、`micro.sync_fail`、`micro.offline` 的落点是 store 里写死的 `notice.value = '已恢复本地进度'`、`'已从存档文本码恢复进度'`、`'已读取云端槽 0'` 等字符串，以及 `components/modals/SavePanel.vue`（B）。A 未改 store。
建议 E 在 store 内改为调用 `microText('micro.save_ok')` 等（`apps/web/src/copy.ts` 已导出），B 在 SavePanel 内替换 `btn.save`/`btn.cloud_read`/`btn.restart`/`btn.confirm` 四处标签。

### 5.4 需引擎补事件的 micro.*（规则内核，A 红线禁止改）

以下条目语义清楚，但引擎**不发成功 notice**，UI 侧无真实结果可依据，硬接会造假反馈，故 A 未接：

| 键 | 缺什么 |
|---|---|
| `micro.buy_ok` / `micro.sell_ok` | 坊市买卖成功不发 notice（只有失败 `灵石不足`）；需 `do_buy/do_sell*` 补 `notice` 并带 name/price |
| `micro.gather_ok` / `micro.gather_empty` | 采集只写纪事，不发 notice |
| `micro.craft_ok` / `micro.craft_fail` | 炼制只写纪事；`craft_fail` 还需区分「炸炉扣血」与「普通失败」 |
| `micro.feed_ok` / `micro.feed_none` | 批量喂养只发 `灵虫喂养：成功 N，失败 M`，接短句会丢数量 |
| `micro.refine_ok` | 炼化只写纪事 |
| `micro.bid_ok` / `micro.bid_win` / `micro.bid_lose` | 拍卖结果走纪事与面板状态 |
| `micro.combat_win` / `micro.combat_lose` | 战斗结果由 `CombatView`（B）内部呈现 |
| `micro.gift_ok` | 送礼/探望只写纪事 |
| `micro.xinggong` / `micro.biguan_start` / `micro.biguan_end` | 行功/闭关只写纪事（`闭关 N 年，修为 +X`），接短句会丢年数与收益 |
| `micro.tribulation_ok` | 渡劫与破境共用 `破境 · <境界>`，无法区分 |
| `micro.equip_ok` | 装配术法无 notice（且终审要求不泛化到装备/称号） |
| `micro.cooldown` | 仅 `天劫余威未散，还需 N 旬` 带数值，通用短句会丢关键信息 |
| `micro.starve` | 饥饿是面板内状态（PlanBPanel 徽标），非一次性反馈 |

A 已接的 4 条（精确等价）：`灵石不足`→`micro.stones_short`、`破境 · X`→`micro.breakthrough_ok`、`此关未过`→`micro.breakthrough_fail`、`本境已X满——该去破境`→`micro.xinggong_full`。

### 5.5 三个无真实状态的空态 + 内容表 flavor

- `empty.daozang`：道痕面板固定列出全部道脉（0/0 也显示），不存在「未积痕」空态；要接需模型层新增状态（`plan-b-panel-model.ts` 归 E）。**当前不接，保留现状。**
- `empty.gongming`：共鸣图鉴按内容表成组展示，无收集型空态。**当前不接。**
- `empty.tuteng`：图腾为固定全量图鉴，按终审 §3.3 本就不应出现收集型空态。**决定不接（符合裁定）。**
- `flavor.*` 十条灵虫文案：落点是内容表 `spirits_texts.json` 生成物，须走内容管线 + `check:content:fresh`，A 不得手改生成产物。请 E 排入内容批次。
- `btn.prepare_trib`（备劫）：天劫备战目前只在 BreakPanel（B）内，构筑页无该按钮，无落点，暂不接。
- `empty.fudi` 的 `unlocked_empty` 变体：福地模型只在「设施与灵植皆无」时给空态，无法区分「未解锁／已辟未建」，按终审 §3.1 只接未解锁态，变体登记待模型补状态。

### 5.6 一处模型层错词（E）

`components/plan-b-panel-model.ts:333` 蛊巢空态标题为「尚无伴生」（伴生是另一个系统），A 在模板层已用文案包正文覆盖，标题不再上屏；建议 E 顺手改为「尚无灵虫」以免后续复用再露馅。

同文件 `:466-472` 的 `page(...)` 兜底说明仍是「开始游戏后查看道号／查看道痕／查看灵虫…」六处，属规格书第二批「清理开发痕迹文案」范围，A 未改模型层，请 E 一并处理。
