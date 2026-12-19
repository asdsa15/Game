# AGENTS.md · 问道长生 · AI 协作规则

> 状态：正式（2026-12-03）。《AI 协作约束体系方案》与《维护提速方案》第 1 批已落地，本文与工具同步生效。
> 目的：让**任何模型**接手都能按同一套规矩干活——开箱即懂、改对地方、验到位。
> 依据：`README.md` 维护约定、`docs/00_项目地图.md`、`docs/05_架构方案/维护提速方案_20261203.md`。

---

## 一、项目定位（30 秒版）

《问道长生》：修仙人生模拟 + 动态战术时钟战斗。全栈 TypeScript monorepo。

| 层 | 落点 | 一句话 |
|---|---|---|
| 玩家端 | `apps/web` | Vue 3 + Pinia；视图只调 core 命令、只读状态 |
| 服务端 | `apps/api` | Fastify + PGlite；云存档、重放校验、榜单、内容发布 |
| 规则内核 | `packages/core` | 纯 TS；`apply()` 唯一入口，进快照出快照+事件流 |
| 契约 | `packages/contracts` | Zod schema 双端唯一真源 |
| 内容 | `packages/content` | 131 表 JSON 真源 + 生成器 + 校验 |
| 对照 | `packages/sim` + `legacy/` | 黄金样本回归；`legacy/` **冻结只读** |

当前基线以 `README.md` 和 `docs/00_项目地图.md` 为准，不凭记忆答数字。
架构分层、模块依赖、数据流与“旧文档易误读”清单见 `架构分析文档.md`；数字冲突时以代码/实测/CI 为准。

---

## 二、硬约束（任何改动不得违反）

1. **core 纯净**：`packages/core/src` 禁止碰 `window`/`document`/`localStorage`/`fetch`/`Date.now()`/`Math.random()`/`node:*`/框架 import——ESLint 已强制，不要试图绕过。
2. **改哪**：新玩法写 `packages/core` + `packages/content`；**不向 `legacy/` 加功能**。
3. **前端不复制规则**：视图层不得重写 core 的公式，只调用命令。
4. **存档契约不动**：不改 `SaveEnvelopeV2Schema`、不改 `GameEvent` 事件类型定义。确需改必须单独立项 + 迁移测试。
5. **图片原图只读**：正式产物走压缩、注册、对账流程；原图主仓 `D:\wendao-art-source\generated`。
6. **文档单一真源**：只保留一套现行结论；过期文档先合并摘要再删除；历史证据放 `docs/99_归档/`。
7. **叙事禁虚构**：任何故事文本必须可追溯到真实 `chronicle` / `commands` / 内容表；不编造不存在的 NPC 或事件。
8. **机制优先于自觉**：新增约束要写进 ESLint / 测试 / CI，不写进"请注意"的散文。

---

## 三、任务 → 先看什么（上下文入口）

| 你要改什么 | 先读 | 别一上来就读 |
|---|---|---|
| 一条玩法规则 | `packages/core/src/commands/` 对应域 + `rules/` | 视图层 |
| 前端界面/布局 | `apps/web/src/views/` + `styles.css` + `docs/06_界面视觉/` | core 内部实现 |
| 战斗界面（斗法） | `apps/web/src/views/combat/`：`useCombatModel.ts`（状态与动效，单例）+ `CombatStage` / `CombatStatusPanel` / `CombatLogDrawer` / `CombatCommandRail` + `combat-view.css` | `CombatView.vue`（只剩装配，38 行） |
| 主循环页签 | `apps/web/src/views/play/TabHost.vue`（唯一页签→组件映射点）+ `play-tabs.ts` + `play/usePlayModel.ts` | PlayView 模板里的页签分支（已不存在） |
| 内容/数值 | `packages/content/` 真源 + 生成器约定 | `tables*.generated.ts`（禁止手改） |
| 云存档/榜单 | `apps/api/src/repo/` + `contracts/save.ts` | 视图层 |
| 契约字段 | `packages/contracts/src/` | 各 app 的本地副本 |
| 判断当前状态 | `README.md` + `docs/00_项目地图.md` + `架构分析文档.md` | 十几份落地记录 |
| 历史为什么这么改 | `docs/00_AI记忆/INDEX.md`（结论）→ `docs/99_归档/`（证据） | 现行状态文档 |

---

### 3.1 两条拆分约定（Arch-1 起）

- **斗法样式是「根类命名空间 + 全局」，不是 scoped**：`views/combat/combat-view.css` 里每条规则都必须带 `.combat-shell` 前缀。scoped 样式只作用于本组件模板，拆成子组件后拿不到；而 1080/720/420 三档媒体查询要同时命中战场、立牌、行动栏、日志，分四份会立刻漂移。新增战斗样式漏写前缀 = 变成全站规则。
- **页签只在一个地方落地**：加页签改 `play-tabs.ts`（数据真源）+ `TabHost.vue`（渲染分支），不要再往 PlayView 里写 `v-else-if`；`PanelPages` 覆盖的纯面板页签只需改 `panel-pages.ts`。

---

## 四、验证回路（三层，对齐《维护提速方案》T1）

**原则：本地只跑相关的，全量交给 CI，发布前才全量。**

| 层 | 何时 | 命令 | 内容 |
|---|---|---|---|
| L0 编辑 | 改代码时 | `npm run dev` | Vite HMR + vitest watch 相关文件 |
| L1 批次 | 提交前 | `npm run verify:quick` | 受影响 workspace 的增量 typecheck + 单测 + e2e `@smoke`；**不跑 build** |
| L2 全量 | push/PR | CI（云端） | 现有 ci.yml 全套 |
| L3 发布 | 出包前 | `npm run verify` + `build:release` + `check:dist` | 全量 + 四端指纹（`build:release` 才含便携单文件；日常 `build` 不含） |

**L1 上岗前置（已机制化，见 `scripts/verify-quick.mjs`）**：
- `@smoke` 标签必须打全，PR 轨当前 **19 条**（2026-12-10 实测：全仓 21 条，其中 portable 单文件的 2 条随 Arch-1 移入 `test:e2e:portable` 发布轨）；返回数 < `smokeMin`（`scripts/verify-quick.config.json`，当前 19，只升不降棘轮）时 `verify:quick` **拒绝启动**（退出码 2），不会静默空跑。
- api 的 replay 用例标 `@slow`，L1 走 `test:quick`（排除 replay）；CI 仍跑全量 `test`，避免静默丢覆盖。
- `verify:quick` 按 `git diff HEAD` + 未跟踪文件映射受影响包：core 改动连坐 sim+web+api；content 连坐 core+sim+web+api；contracts 连坐全部；根级脚本/配置连坐全部；docs/mobile/desktop 跳过代码门禁。
- 不跑 build：类型检查由各包 typecheck 负责，`apps/web` 的 `build` 已不再内嵌 `vue-tsc`，**类型门禁以 typecheck / CI 为准**。

**⚠️ 前置依赖**：`verify:quick` 的 diff 映射**必须在 worktree 隔离完成后才可靠**——共用工作树时 `git diff` 会包含他线改动，导致误判受影响包。迁移窗口硬条件：`git status --short` 修改文件数 ≤ 2。

---

## 五、改动纪律（对齐 T5）

1. **一线一树**：各条线用独立 `git worktree`，主树留给集成。迁移前确认各线无在途改动。
2. **小批量**：每批 ≤ 半天工作量；提交前 `verify:quick`；提交后**开 PR 触发 CI**（PR 已能触发 ci.yml，优先于改 branches 通配）。
3. **不做全局 git 操作**：不在共用树里 `stash` / `checkout --` / `restore` / `reset`；自己的树内自由。
4. **完成即推送**：每完成一批并本地验证通过后，**必须提交并推送到远端**（`git push`）；推送前自查仅含本批改动、无密钥/原图。推送是默认动作，不再逐批等授权。
5. **完成即更新文档**：每批落地后同步更新**关键文档**——`README.md` / `docs/00_项目地图.md`（基线数字）、对应方案文档（状态与落地记录）、`check:doc-sync` 相关断言；文档与代码同批提交，不让文档滞后。
6. **批次完成后才打包**：打包（`npm run build` / `package:*`）只在**一个批次全部实施完成**后进行，不在批次中途或单条改动后打包。打包前确认该批所有代码已提交（`git status` 干净或仅含待提交文档），产物对账走 `check:dist`；文档方案稿、诊断记录等未落地内容不阻塞打包，但须明确其未提交状态。

---

## 六、e2e 与体量约束（对齐 T4 / T6）

- 新增 e2e **禁止用可见文案做交互定位**，一律 `data-testid`；文案断言集中到 `@copy` 用例。
- testid 与 `play-tabs` 的 id 单源一致；新增页签漏加 testid 必须被一致性测试拦住（删一个 testid → 测试必红）。
- 关键文件行数上限**只降不升**：`PlayView.vue`、`CombatView.vue`、`styles.css`、`stores/game.ts`——超限 `npm run check:budget` 红，调高上限同样红（须 `--allow-raise` 并写明理由）。基线写在 `scripts/file-budget.json`。
- **调高上限是正当出路（2026-12-06 实证）**：遇设计系统落地 / 依赖强制展开等**结构性**体量增长时，**直接调高 `file-budget.json` 上限 + 在 `$comment` 写明理由**即可，不要硬塞或手工压行。守卫用 `git show HEAD:file-budget.json` 比对，调高与改动**同一 commit** 提交后 CI 不会红（`--allow-raise` 只在本地改动未提交时需要）。**调高后给维护者留一条提醒**：该文件已到需要拆分的体量，等后续由维护者拆分下沉，不要再反复上调。
- 变异验收：改一个按钮文案 → 除 `@copy` 外 e2e 全绿，才算迁移完成。

---

## 七、已知环境陷阱（别重复踩）

| 现象 | 根因 | 处理 |
|---|---|---|
| `verify` 卡在 art/copy 脚本 | 本机 `python`=3.13 无 Pillow | 已机制化：所有 Python 脚本经 `node scripts/py.mjs` 探测（优先 `py -3.12`），可用 `WENDAO_PYTHON` 覆盖 |
| e2e 41 条假红 | 5173 被手动 dev server 占用 | 已机制化：`scripts/assert-port-free.mjs` 先探测 5173 并给出下一步；`reuseExistingServer` 本地也默认 false，需复用设 `E2E_REUSE=1` |
| 改 core 后页面没变 | exports 指向 `dist` | 按 T3 用源码 alias（serve 生效、build 不变） |
| CI 上 `check:art:*` 红 | 原图仓只在开发机（`D:\wendao-art-source`） | 已机制化：无原图仓时 `--check` 降级为已提交产物对账；有源仍做源重建比对 |
| 429 / 卡死 | 免费模型共享池限流 | 换付费模型或错峰；不是项目问题 |
| `check:copy-pack` 红（FileNotFoundError） | `2c7d5a1` 归档移动文案交付目录，未同步 `tools/check_copy_pack.py` 硬编码路径 | 已修复：脚本指向 `99_归档` 现位置；**移动/归档文档必须 grep 全部引用**（含 scripts/tools 硬编码路径） |
| CI visual job 红：TS2307 找不到 `@wendao/contracts` | visual 是唯一无构建步骤的车道；`contracts` 的 types 指向 `dist`（不入库），fresh 检出必缺 | 已修复：visual job 在 `npm ci` 后补 `npm run build:packages`（2026-12-06） |
| CI visual job 红：6 屏全部 2%~5% 像素失配 | runner 镜像更换（windows-2025-vs2026）导致字体光栅化漂移；diff 图特征为布局零差异、文字边缘像素尘 | 用 `visual-baselines.yml` 手动工作流在 runner 环境重生成基线后提交；**不放宽容差** |
| CI `format:check` 红（prettier 漂移） | 为凑体量预算**手工把多值 `background-size` / `linear-gradient` / 字体栈压成单行**——prettier 对这些强制竖排展开，手工压行是假省，本地没全量跑 `format:check` 就发现不了 | **别用压行躲预算**：正确做法是调高 `file-budget.json` 上限（见 §六）。已漂移时 `npx prettier --write` 全量修复。styles.css 手工压的行已全部还原为 prettier 规范格式 |
| CI verify 红：`no-unused-vars`（`generate-world-ext.mjs`） | 脚本迭代留下未使用赋值 | ESLint 已拦；删掉未使用赋值即可。提交前本地 `npm run lint` 可提前发现 |
| CI static-unit 红：api 测试 503 `REPLAY_WORKER_ERROR`（失败文件逐轮漂移：runs/grants-leaderboard/replay） | 根因不是 runner 资源 flaky：fresh clone 没有 `packages/core`、`packages/contracts` 的 `dist`，而重放 worker 是独立 Node 线程，**不继承 vitest 的源码 alias**，直接按 package exports 找 `dist` 失败；本地此前恰好有构建产物所以 130/130 复现不了（2026-12-19 实证：移走两个 dist 后本地同款 9 条红） | 已在 `apps/api` 加 `pretest` 机制化执行 `npm --prefix ../.. run build:packages`，CI 与本地 `npm test` 都会先构建共享包；不要再按 runner flaky 重跑碰运气。诊断改进方向：`workerFailure` 把原始 `err.message` 写进 `details`，便于下次一眼看到模块解析错误 |

---

## 八、待评审方案（落实时遵守其边界）

- `docs/03_玩法设计/修仙传记系统方案_20261202.md`：纯函数 `buildChronicle(state)`，不改内核/存档；叙事禁虚构。
- `docs/03_玩法设计/体验与内容扩展方案总纲_20261202.md`：七方向，状态版本升级（v4→v5）单独留回退点。
- `docs/05_架构方案/维护提速方案_20261203.md`：T1/T3/T7 已落地，T4 第一批已落地、第二批待做，T6 只落了体量预算（拆分未做）。
- `docs/05_架构方案/AI协作约束体系方案_20261203.md`：约束体系已落地，机制化清单 1–7、9 有载体；第 8 条（叙事禁虚构）待传记生成器落地。

---

## 九、一句话规则

**先查证、再动手；改对地方、验到位；约束写进工具，不写进散文。**
