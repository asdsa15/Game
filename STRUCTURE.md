# 目录结构（2026-11-28 · 全栈重构进度更新）

一句话：**根目录只留入口、运行源码与总入口文档；素材、文档、工具、构建壳、归档各有各的家。**

```
03_v6.2_仙道为主/
├─ 问道长生v6.html          入口页（只含 CSS 与骨架，脚本外链）
│
├─ ── 运行源码（加载顺序即下方顺序）──
├─ wxcs3-data.js            数据层：全部表 116 张（境界/功法/事件/NPC/杀招/插画键…）
├─ wxcs3-art.js             插画层：ART_DATA 优先，缺图回落 art/scenes/*.jpg
├─ wxcs3-rules.js           纯规则层：随机源工厂、数值/文本工具、纪事分类、RULES.save 与 SAVE_VER 常量
├─ wxcs3-game.js            规则与 UI：状态机 + 渲染 + 196 个 ACT；随机工具、纯函数、纪事分类与存档迁移已委派给 rules（15,373 行）
├─ wxcs3-icons.js           图标层：内联 SVG（48 行 / 12KB）
├─ wxcs3-ext-10-fate.js        扩展：道痕命格（v9.0 M1）——六系命格、进阶、重悟
├─ wxcs3-ext-20-trib.js        扩展：五类天劫增强（v9.0 M1）——行为权重、劫类失败余波、破境预览
├─ wxcs3-ext-30-build.js       扩展：构筑面板（v9.0 M1）——命格/天劫/功法/开销一页汇总
├─ wxcs3-ext-40-benming.js     扩展：本命法器四阶（v9.0 M2）——认主/通灵/共命/合道、法技、器损反噬
├─ wxcs3-ext-50-beast.js       扩展：灵兽第四位（v9.0 M2）——亲密/妖力两轴、听令/护主/叛逃、封兽官
├─ wxcs3-ext-60-gongfa.js      扩展：功法个体差异（v10.1 第二梯队）——eff 结构化、施法乘区、常驻修正
├─ wxcs3-ext-70-root.js        扩展：灵根差异（v10.1 第二梯队）——战力出口、多系副属、香火五档
├─ wxcs3-ext-80-gate.js        扩展：破境瓶颈（v10.1 第三梯队）——表驱动条件门槛 + 解法说明
├─ wxcs3-ext-90-revive.js      扩展：死表盘活（v10.1 第三梯队）——PIETY 档位/QIHE 三态/法相五行/悟道点
├─ wxcs3-ext-91-disciple.js    扩展：师徒四出路（v9.0 M3）——留山执事/遣出历练/先亡葬礼/结构式叛师
├─ wxcs3-ext-92-school.js      扩展：轻量道统（v9.0 M3）——道号/三门规/讲道/迁山门/声望与维护费
├─ wxcs3-ext-93-timed.js       扩展：时限事件与属性分档（v9.0 M3）——五类约期、神识/道心/仙缘/遁速出口
├─ wxcs3-ext-94-ruin.js        扩展：上古遗迹（v9.0 M4）——7 处遗址、5~7 节点、机关守关、三选一、遗物乘区
├─ wxcs3-ext-95-fruit.js       扩展：百世道果（v9.0 M4）——六类来世信息、旧庙月账、血债命格候选
├─ wxcs3-ext-demo.js        扩展模板：新玩法照抄改名（v9.0 第1步新增）
│
├─ README.md                项目总说明（玩法、版本、构建）
├─ STRUCTURE.md             本文件
│
├─ art/                     插画素材与管线（原始大图不入库）
│  ├─ scenes/               交付用 JPEG 33 张 5.6MB（构建时转 base64 内嵌 dist）
│  ├─ generated/            生成原图 36 张（含样张与 art/ 子目录）
│  ├─ vibe/                 风格探索图
│  └─ pipeline/             art_batch1~4.json、compress_art.py
│
├─ docs/                    文档，按主题分号
│  ├─ 00_项目地图.md         文件体量与函数定位（改代码前先读）
│  ├─ 源码地图.md           20 个源码的虚拟归类 + 新增文件决策表
│  ├─ 01_审查与诊断/         当前版本：v11 方案 + 2 份落地记录 + 整体审查报告（2026-11-26）
│  ├─ 02_平台部署/           部署总纲（三端唯一入口）+ 手机端 / APK / Electron 指南
│  ├─ 03_玩法设计/           常青设计：四艺总纲、双轨经济、成就、恩义、行动预算分档表
│  ├─ 04_叙事与文本/         文案沿革 + 文本素材 12 份
│  ├─ 05_架构方案/           全栈重构方案 + P0/P1 落地记录 + 架构演进总纲
│  ├─ 06_界面视觉/           插画体系 + 图形体系规格 + 界面优化 + 两套验收截图
│  └─ 99_归档/              过期文档，10 个子库各带 README，总表见 99_归档/README.md
│
├─ apps/                    新架构应用层（2026-11-26 起）
│  ├─ api/                  服务端：Fastify + PGlite（账号 / 云存档 / 结局重放 / verified-only 榜单 / 内容发布，75 项测试）
│  │  └─ src/lib/replay.ts   core 命令白名单 + 固定时钟重放 + 摘要核对（最多 5000 条）
│  └─ web/                  Vue 3 玩家端（创角 / 修炼 / 战斗 / 百工 / 弹窗 / 仙途 / 云存档 / 结局榜 / PWA / 内容管理，47 项测试）
│     ├─ src/views/         AuthView / HomeView / PlayView / CombatView / AdminView
│     ├─ src/components/    GamePanels / AdvancedPanels / modals / admin + 对应纯函数模型
│     ├─ src/stores/        game.ts（状态/命令史/本地与云同步）+ session.ts（令牌）+ modals.ts
│     ├─ e2e/               Playwright 15 条：桌面黄金路径、移动端与六尺寸验收
│     └─ public/            manifest.webmanifest / sw.js / icons/（PWA 预缓存与安装图标）
│
├─ packages/                新架构四包（P0~P4b 已落地主体）
│  ├─ contracts/            双端契约（zod）：存档信封 / 账号 / 结局 / 榜单 / 内容版本 / 错误体
│  ├─ content/              116 表 JSON + tables.schema.json 类型快照 + validate.ts + CLI
│  ├─ core/                 全域内核：apply+事件流 / 十二域命令 / 规则 / 状态 / v1→v3 迁移
│  │  ├─ commands/          create / meta / cultivate / combat / world
│  │  ├─ rules/             break / cultivate / combat-* / world
│  │  └─ migrations/        001_from_legacy / 002_cultivate / 003_domains
│  └─ sim/                  旧引擎 VM 适配 + 9 条黄金样本（279 帧）+ 字段级 diff
│
├─ tools/                   测试与检查
│  ├─ run_all.py            单入口：45 个测试 + 7 项检查，任一非 0 即退出非 0
│  ├─ legacy-manifest.json  旧运行时单一加载清单：5 core + 14 extensions + demo 排除
│  ├─ legacy-loader.js      manifest profile 解析与 VM 通用加载器
│  ├─ check_legacy_manifest.js  HTML/文件清单/profile 一致性检查
│  ├─ extract-content.mjs   新架构内容抽取：旧 data.js → packages/content（含 --check）
│  ├─ test_*.js             45 个文件，共 2178 项断言（含 legacy_manifest 14 / save 37 / save_rules 27 / rng 23 / rules 12）
│  ├─ smoke_econ.js         DOM 桩真跑运行时（经济面 32 项，含四渠道无套利）
│  ├─ check_ach.js          成就可达性（103 可达 / 5 归档 / 0 待修）
│  ├─ check_content.js      奇遇与地点内容（75 条 / 五洲各 3 条）
│  ├─ check_actions.py      动作分发覆盖（195 ACT / 251 可点击 / 305 处 do;）
│  ├─ check_time.py         行动预算口径（184 动作，未分类 0）
│  └─ sim_*.js              模拟：战斗 / 信众 / 天劫
│
├─ package.json             根工作区（npm workspaces）+ verify/lint/format/test 等脚本
├─ tsconfig.base.json       全仓 TS 基线（ES2022 / nodenext / strict）
├─ eslint.config.mjs        扁平配置 + 包边界规则（core 禁 DOM / Math.random / Date.now / node:*）
├─ .prettierrc.json         格式化口径（旧单文件版与生成物不参与，见 .prettierignore）
├─ .env.example             环境变量唯一清单（与 apps/api/src/env.ts 一一对应）
├─ .github/workflows/ci.yml 五道闸门：lint → format → typecheck → test → 内容校验
│
├─ mobile/                  移动端
│  ├─ build.py              HTML+四个 JS → 单文件（含插画 base64 注入、自动收 ext）
│  ├─ sync_apk.py           同步到 D:\wendao-apk（HBuilderX 工程）
│  ├─ apk/wendao/           随仓库走的 HBuilderX 模板
│  ├─ mobile.css / icons / splash.png
│  └─ dist/                 构建产物（gitignore）
│
├─ desktop/                 Electron 桌面版
│  ├─ main.js / preload.js  主进程与预加载
│  ├─ scripts/sync-app.js   把 dist 页面搬进 app/ 并补 CSP
│  ├─ assets/icon.ico       程序图标
│  ├─ release_m4/           当前打包产物（v11.0.0，2026-11-26 重打，gitignore）
│  ├─ release_v10.3_final/  上一版留档（v10.3，勿再分发）
│  ├─ release_v10.3/        v10.3 中途产物（gitignore；被占用删不掉，勿分发）
│  └─ release*/            历史中间包（gitignore；含体积异常与占用锁的旧目录，可自行清理）
│
├─ _archive/                归档：只增不删
│  ├─ shots/                历史截图
│  ├─ tmp/                  临时产物
│  ├─ loomy-attachments/    会话附件
│  ├─ docs-duplicates/      与 docs 重复的副本
│  └─ 小说参考/              165MB 参考文本（不入库）
│
└─ _backup/                 每次开工前的手工快照（不入库）
```

## 源码分层约定（v9.0 第1、2 步）

三层职责固定，加新东西时对号入座：

| 层   | 文件             | 放什么                 | 判据                              |
| ---- | ---------------- | ---------------------- | --------------------------------- |
| 数据 | `wxcs3-data.js`  | 纯表：数值、文案、词库 | 被引用而从不主动调函数            |
| 规则 | `wxcs3-rules.js` | 纯计算与查表           | **不碰 DOM、不写 `S`、不产 HTML** |
| 表现 | `wxcs3-game.js`  | 状态、渲染、ACT        | 其余全部                          |

**新玩法一律写 `wxcs3-ext-<名字>.js`，不要再往 `game.js` 里堆。**
`build.py` 自动扫描该模式并按文件名排序内联；开发页 `问道长生v6.html` 也直接列出 `<script>` 标签，
**新增扩展要同时改构建扫描与 HTML 两处**，否则 dev 页面加载不到。

扩展骨架的四条约定（详见 `wxcs3-ext-demo.js` 文件头）：

1. **不要缓存 `S`**。`G.WXCS3.S` 是 getter，读档时内部会换成新对象；缓存后在函数外持有旧引用，写操作会静默写到废对象上，且不报错。
2. 动作注册到 `G.WXCS3_EXT_ACT`，沿用 `data-act="do;名字:参数"` 写法，`dispatch` 会自动转发。
3. 占不占旬自己负责，并在 `docs/03_玩法设计/行动预算_分档表.md` 登记，否则 `check_time.py` 会报未分类。
4. 只做加法。要改老玩法，回 `game.js` 改，不在扩展里打猴补丁。

### M1 扩展协作模式一：乘区注册表

多个扩展要改同一处数值时，用 `EXT.registerMul(kind, fn)` / `EXT.registerAdd(kind, fn)` 注册，
`game.js` 里只留一行薄缝 `fateMul(kind)` / `fateAdd(kind)`（wxcs3-game.js 导出块）逐个询问注册者并连乘/累加。
目前 kind：`pill / cult / sword / tal / xs / dmg / loot / venv / book / flee / defl`。
谁注册了什么见 `wxcs3-ext-10-fate.js`（命格效果）与 `wxcs3-ext-20-trib.js`（风劫淬体削伤）。

### M2 扩展协作模式二：钩子注册数组

M2 发现：单个函数槽位（`EXT.fightRows = ...`）会被后加载的扩展覆盖——多个扩展同时挂战斗 UI 就得排队。
所以 M2 起凡是「多方都要发言」的位置一律用注册数组，`game.js` 薄缝只负责遍历：

| 数组                    | 语义                                        | 返回                           |
| ----------------------- | ------------------------------------------- | ------------------------------ |
| `EXT.preFightRowsHooks` | 战前准备页追加选项                          | HTML 串                        |
| `EXT.fightInfoHooks`    | 战斗我方面板追加状态行                      | HTML 串                        |
| `EXT.fightRowsHooks`    | 战斗回合按钮追加                            | optRow HTML 串数组             |
| `EXT.combatActHooks`    | `do;cbt:ext:*` 动作认领                     | `{dmg,note}` / `'stop'` / null |
| `EXT.foeHooks`          | 敌方回合拦截（在扣玩家血**之前**）          | true＝已结算                   |
| `EXT.onMonthHooks`      | 月结追加（扩展内部自保 `phase !== 'play'`） | —                              |

注册者：40-benming（本命出鞘/血条/法技/挡击/反噬）与 50-beast（兽血条/兽令/护主反噬/叛逃）。
顺序即加载序（文件名前缀），数组下标可测：foeHooks[0]=本命、[1]=灵兽。
另有两个单件口不属于数组：`EXT.fixedCosts2()`（月账第二条缝，benming 温养 + beast 兽官俸禄）。

**v10.7 阶段二起，本命机制重写**：本命不再借用普通法器（`bm_pick` 认主与 `benmingArtBonus` 双倍加成均已删除），改为首次筑基锻造的独立器物。本命对战斗的介入走三个薄缝口（均在 `wxcs3-ext-40-benming.js`）：

| 缝口                        | 语义                                                 | 用在哪         |
| --------------------------- | ---------------------------------------------------- | -------------- |
| `EXT.natalDamageMul(sk, c)` | 本命被动伤害乘区（如飞剑剑系 +12%、魂幡对灼烧 +15%） | 攻击结算处调用 |
| `EXT.natalIncomingMul(c)`   | 本命被动受击乘区（如神钟常驻减伤 6%）                | 受击结算处调用 |
| `EXT.natalOnCombatStart(c)` | 开战被动（如宝镜照见破绽）                           | 开战时调用     |

另有 `openNatalForge`（筑基锻造仪式）与 `migrateBenming`（game.js `applyState` 内的旧档幂等迁移）。

**v10.7 阶段三起，战斗决策层落地**（均在 `wxcs3-game.js`，扩展只读状态字段不另建系统）：

| 缝口                                      | 语义                                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `applyCombatEffect(side, ef, c)`          | 状态写入/刷新/取最高/定神免疫唯一入口。新增状态走这里，不直接赋值字段                   |
| `tickCombatEffects(side, timing, c)`      | `foeStart` 敌方持续伤害（DoT 致死走胜利出口）/ `roundEnd` 全体递减+我方恢复+冷却+回合数 |
| `consumeCombatEffect(side, id, c)`        | 一次性效果消费（护体/神行/聚灵/烈元/敌方护体/反击/硬控）                                |
| `renderCombatEffects(side, c)`            | 按归属渲染状态标签（敌方卡/我方卡）                                                     |
| `applySkillEffects(sk, c)`                | 术法 `SKILLS.effects` 解释器                                                            |
| `pickFoeIntent(c)` / `foeTurn()`          | 敌方四路数（`FOE_STYLES`）意图选定与执行；蓄力跨回合、定神防连控                        |
| `combatLoot(c)` / `migrateTalismans(out)` | 战利品按路数掉四艺材料（`FOE_LOOT`）；符箓唯一库存迁移                                  |

本命法印法技在阶段三接入真实蓄力打断（对 charge 意图直接打断进入定神）；魂幡/神钟改走统一状态入口。

### M3 扩展协作模式三：薄缝 + 链式包装

M3 的四个玩法（师徒/道统/时限/属性）都只往既有面板与结算上「补一行」，game.js 继续收薄：

| 缝            | 扩展出口                                   | 用在哪                                                                                              |
| ------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 收徒门槛      | `EXT.schoolAdmitFav()`                     | 候选筛选 + `do_dpadd` 二次把关                                                                      |
| 门下面板行    | `EXT.discipleRows(d)`                      | 留山/免差/遣出历练                                                                                  |
| 出师结算      | `EXT.schoolOnGraduate(d)`                  | 道统声望                                                                                            |
| 论道          | `EXT.schoolOnTalk(n,id)`                   | 每人每月一次声望                                                                                    |
| 问心选项      | `EXT.askExtraRows(n,id)`                   | 道心 ≥13                                                                                            |
| 来意/拍品暗线 | `EXT.npcIntentLine` / `EXT.auctionHint`    | 神识 ≥13                                                                                            |
| 月账          | `EXT.fixedCosts2()` 链式包一层             | 91 弟子供奉、92 山门维护                                                                            |
| 指令坞        | `EXT.dockItems()` 链式包一层               | 92「统」、93「急」                                                                                  |
| 左导航分组    | `G.NAV_GROUPS`（game.js 内置，非扩展出口） | v10.7 阶段一：底部功能坞拆进左栏，分组改由 `NAV_GROUPS` 唯一定义；扩展仍只往 `dockItems()` 追加入口 |
| 月结          | `EXT.onMonthHooks`                         | 弟子月结/欠缴预警                                                                                   |

名字避让：`S.daotong` 是五行道统字符串，组织状态用 `S.school`；时限事件 `S.timed` + `S.timedDone`。
扩展文件名用 91/92/93：`build.py` 用 Python `sorted()` 字典序，`100-*` 会排到 `10-*` 前面。

### M4 扩展协作模式四：状态迁移 + 创角结算

遗迹与道果不改既有结算，只加新的状态块与几个一次性接缝：

| 缝       | 扩展出口                                                | 用在哪                                     |
| -------- | ------------------------------------------------------- | ------------------------------------------ |
| 舆图     | `EXT.mapRows()`                                         | 已知/已探尽遗址                            |
| 历练     | `EXT.exploreRows()`                                     | 「访古」入口                               |
| 线索     | `EXT.onBookRead` / `EXT.onAuctionWin` / `EXT.onNpcTalk` | 道书二读 / 拍卖残图 / 故人高好感           |
| 遗物乘区 | `EXT.registerMul(kind, fn)` + `S.relics`                | 七件遗物各加一处，不另开战斗数值           |
| 月账     | `EXT.fixedCosts2()` 链式包一层                          | 旧庙残香每月 −15 香火（仅神道/双修且带庙） |
| 创角     | `EXT.fruitBanner()` / `EXT.applyFruit()`                | 第一屏展示道果；创角完成时兑现一次         |
| 轮回     | `EXT.fruitSnapshot()`                                   | `do_legacy` / `do_rebor` 重置前取快照      |

名字避让：遗迹探索进度用 `S.ruin`，已知/已探尽用 `S.ruinsKnown` / `S.ruinsCleared`，
遗物收藏用 `S.relics`，道果用 `S.daoFruit`。`S.ruin` 只存当前一趟，读档可续；
已探尽按 id 永久记。扩展文件名 94/95，仍遵守 100 以下前缀。

### 判断一个函数能否搬进 `rules.js`

不看它自己写了什么，**看它调用链上还有谁在读 `S`**。实测例子：

| 函数          | 看起来              | 实际                    | 结论    |
| ------------- | ------------------- | ----------------------- | ------- |
| `currentGoal` | 只调 `goalsForLine` | `goalDone` 读 `S.goals` | 留 game |
| `dArtUpkeep`  | 只是求和            | `dArtRaw` 读 `S.dArt`   | 留 game |
| `fmtNum`      | 格式化              | 只依赖参数              | ✅ 可搬 |

## 常用命令

```bash
# 全量回归单入口（45 个测试 + 7 项检查；全绿 = 2178 条断言）
python tools/run_all.py
# 一次跑完（PowerShell）：
Get-ChildItem tools\test_*.js | ForEach-Object { node $_.FullName }
node tools/smoke_econ.js
python tools/check_actions.py && python tools/check_time.py
node tools/check_ach.js && node tools/check_content.js && node art/pipeline/check_icons.js

# 单项（改了哪块跑哪块）
node tools/test_save.js            # 存档 / 导出 / 读档
node tools/test_v107_combat.js     # 战斗决策层（56）
node tools/test_v107_consumables.js# 符丹（254）
node tools/test_v108_ui.js         # 战斗页三栏（66）
node tools/test_v11_p2.js          # 势 / 符箓乘区 / 坐满（45）

# 新架构五道闸门（P0 起；与 .github/workflows/ci.yml 同一条命令）
npm run verify                     # lint → format:check → typecheck → 357 项 test → 内容校验/新鲜度
npm test                           # contracts 5 + content 13 + core 182 + sim 20 + api 82 + web 55
npm run typecheck                  # 四包 + apps/api tsc + apps/web vue-tsc
npm run build                      # contracts/core dist + apps/web/dist（含构建期注入的 PWA sw.js）
npm -w @wendao/web run test:e2e   # Playwright 15 条：桌面黄金路径 + 移动端与六尺寸验收
node tools/extract-content.mjs     # 旧 data.js → packages/content/tables/*.json（116 表）
node tools/extract-content.mjs --check   # 只比对不写：改了数据忘了重抽就红
npm run check:content              # 116 表：类型快照 / id 唯一 / 数值域 / 交叉引用

# 网页单文件
python mobile/build.py            # → mobile/dist/index.html（按 manifest 内联；插画 base64；demo 排除）

# APK 工程
python mobile/sync_apk.py         # → D:\wendao-apk，HBuilderX 里云打包

# 桌面版
cd desktop && npm run pack        # → desktop/release_m4/（2026-11-26 已重打为 11.0.0）
# sync 会先过 assertFresh + assertVersions：源码旧于 dist、或版本号不一致，直接失败

# 插画压缩（原图 → 交付图）
python art/pipeline/compress_art.py
```

## 放置约定

- **新插画原图** → `art/generated/art/<键名>.png`，压缩后进 `art/scenes/<键名>.jpg`；键名与 `wxcs3-art.js` 的 `KEYS`、`compress_art.py` 的 `KEYS` 三处必须一致。
- **新文档** → `docs/` 下对应主题号，不在根目录新增散文档。
- **过期/重复文档** → `docs/99_归档/` 对应子库，不直接删；移动后在 `docs/99_归档/README.md` 总表登记原路径与新路径。
- **文档生命周期**：方案稿在该批次全部落地后归档；落地记录只保留当前版本，旧版按版本归档；常青参考（四艺 / 经济 / 成就 / 恩义 / 行动预算 / 图形规格）永不留档到过期区。跨主题的多篇旧文档先合并成一篇总纲（总纲进活跃目录，原文进 `_已合并/` 子库），不做逐篇搬运。
- **临时文件** → `_archive/tmp/` 或系统临时目录，不在根目录建 `.tmp`。
- **构建产物**（dist / release_m4 / app）→ 各自目录内，已 gitignore。
- **打包忽略规则**：`package.json` 的 `pack` 里有一串 `--ignore`，必须挡住 `art/`、`_archive/`、`_backup/`、`docs/`、`mobile/`、`tools/` 等。漏了会把 1.5 GB 素材塞进 `app.asar`（本轮踩过）。

## 本轮搬迁对照（只移动，未删除任何文件）

| 原位置                                              | 新位置                                                    |
| --------------------------------------------------- | --------------------------------------------------------- |
| `assets/scenes/`                                    | `art/scenes/`                                             |
| `generated-images/`                                 | `art/generated/`                                          |
| `vibe_images/`                                      | `art/vibe/`                                               |
| `tools/art_batch*.json`、`tools/compress_art.py`    | `art/pipeline/`                                           |
| `_shots/`                                           | `_archive/shots/`                                         |
| `.tmp/`                                             | `_archive/tmp/`                                           |
| `.loomy-attachments/`                               | `_archive/loomy-attachments/`                             |
| `小说参考/`                                         | `_archive/小说参考/`                                      |
| `项目地图.md`                                       | `docs/00_项目地图.md`                                     |
| 根目录重复的 `项目进度与优化方向_20261118.md`       | `_archive/docs-duplicates/`                               |
| 根目录重复的 `v9.0_下一版方案_道承百世_20261118.md` | `_archive/docs-duplicates/`（与 `docs/03` 内容 MD5 一致） |

搬迁后素材零丢失：69 个图片文件的 MD5 在移动前后逐一比对，全部一致。
