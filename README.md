<p align="center">
  <img src="assets/cover-main.png" width="100%" alt="问道长生 · 水墨修仙世界" />
</p>

<p align="center">
  <strong>问道长生</strong><br />
  东方修仙人生模拟 × 动态战术时钟战斗
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22.18%2B-339933?logo=node.js&logoColor=white" alt="Node.js 22.18+" />
  <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?logo=vue.js&logoColor=white" alt="Vue 3.5" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Fastify-5.2-000000?logo=fastify&logoColor=white" alt="Fastify 5.2" />
  <img src="https://img.shields.io/badge/Playwright-67-2EAD33?logo=playwright&logoColor=white" alt="Playwright 67" />
  <a href="https://github.com/asdsa15/Game/actions/workflows/ci.yml">
    <img src="https://github.com/asdsa15/Game/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
</p>

> **大改版规划 · 待评审**　[总方案](docs/07_落地执行/问道长生_大改版总方案_20261226.md) · [青岳药路主线](docs/07_落地执行/问道长生_大改版总方案_20261226.md#first) · [可接管的自动斗法](docs/07_落地执行/问道长生_大改版总方案_20261226.md#auto) · [分批交付](docs/07_落地执行/问道长生_大改版总方案_20261226.md#plan)

《问道长生》是一款以东方修仙人生模拟为核心的全栈游戏项目：从创角、修炼、闭关、破境，到天劫、心魔与多结局；也可在动态战术时钟战斗中调配术法、神通、丹药与符箓。项目采用 Vue/Pinia 玩家端、TypeScript 规则内核、Fastify 服务端与 PGlite 本地数据库，支持 Web、PWA、Android 工程和 Windows 桌面端。

> **平台定位（2026-12-17）**：当前以**本地电脑端（桌面 1280px+）**为第一实施与体验目标，美术体量与文件行数约束按 [docs/07_落地执行/问道长生_世界联动与图文机缘完整实施方案_v1.2桌面端执行版_20261217.md](docs/07_落地执行/问道长生_世界联动与图文机缘完整实施方案_v1.2桌面端执行版_20261217.md) §0 放宽；移动端保留「可读不崩」冒烟基线，各端产线不变。

- 应用版本：**0.2.0**
- 内容版本：**0.3.0**
- 核心状态版本：**v5**（16 个状态域；云存档信封 v2）
- 内容包：**171 表 / 2,120 条**（指纹 `c91f4ddb9b4b37e3`；plan-b 160 表 / 1,738 条 / `89e46eaabfd41357`）
- 验证基线：**1,352 项单元测试（contracts 5 / content 45 / core 833 / sim 53 / web 303 / api:quick 113，另 1 跳过；2026-12-27 实测）；全量 api 132（另 1 跳过）；Playwright PR 轨 34 条 @smoke（便携轨 2 条）**

下一轮的八项体验目标、执行顺序与验收样本见[可玩性提升路线图](docs/01_审查与诊断/问道长生_可玩性提升路线_20261227.md)。

## 快速开始

### 在线开发

```bash
git clone https://github.com/asdsa15/Game.git
cd Game
npm ci
npm run dev
```

- 前端：`http://127.0.0.1:5173`
- API：`http://127.0.0.1:8787`
- 游客可直接游玩；登录后启用云存档与结局榜。
- 本地默认使用 PGlite，无需安装 PostgreSQL 或 Docker。

### 离线单机

```bash
npm ci
npm run build:portable
```

构建完成后打开根目录 [开始游戏.html](开始游戏.html)，或直接打开 `apps/web/dist-portable/index.html`。便携产物为全内联单文件，可离线运行；`dist-portable/` 不进入 Git，因此新克隆仓库需要先执行构建。

## 运行与打包

| 方式         | 命令或入口                  | 说明                                              |
| ------------ | --------------------------- | ------------------------------------------------- |
| 在线开发     | `npm ci && npm run dev`     | 前端 `5173`，API `8787`；登录后启用云存档与结局榜 |
| 离线单机     | `npm run build:portable`    | 构建后打开 `开始游戏.html`                        |
| 手机 PWA     | `npm run package:mobile`    | 产物在 `mobile/dist/`                             |
| Android 工程 | `python mobile/sync_apk.py` | HBuilderX 云打包工程在 `mobile/apk/wendao/`       |
| Windows 桌面 | `npm run package:desktop`   | Electron 包在 `desktop/release/`                  |
| 三端重打     | `npm run package:clients`   | Web + PWA/Android 工程 + Electron                 |

### 代码源口径（dev / test / build）

| 场景                       | `@wendao/core`、`@wendao/contracts` | `@wendao/content`  | 说明                                              |
| -------------------------- | ----------------------------------- | ------------------ | ------------------------------------------------- |
| Web dev                    | `src`（Vite alias）                 | `src`（包 `main`） | 改内核无需先 build                                |
| API dev                    | `src`（`scripts/source-alias.mjs`） | `src`              | 与类型检查同源                                    |
| Web/API 单测               | `src`（Vite/Vitest alias）          | `src`              | 避免测到旧 `dist`                                 |
| 生产 build / `npm run api` | `dist`                              | `src`              | 改 `core/contracts` 后先 `npm run build:packages` |

> 三端统一使用 `apps/web`。`legacy/` 仅作为旧回归与内容对照 oracle，不再分发旧运行时。旧版 `WXCS3` 存档不会自动转换。

## 界面预览

> 截图属评审素材，2026-12-02 起不随仓库分发（`art/preview` 已出库，本地仍保留），因此这里不放图。
> 想看界面请直接跑起来：`npm ci && npm run build:portable` → 打开 `开始游戏.html`；
> 或 `npm run dev` → <http://127.0.0.1:5173>。

## 当前能力

- 创角、修炼、闭关、破境、天劫、心魔、仙神双修与结局。
- 动态战术时钟战斗、术法/神通/丹药/符箓、敌方意图与本命/灵兽。自由招式格随历练与修行从 4 开到 6，直取归入普攻，道基功法可按 D 施展。
- 坊市、四艺、宗门、家族、师徒、NPC、奇遇、时限、遗迹、拍卖与人生元系统。
- 方案 B：季节、称号、目标推导、批量操作、道痕、共鸣、灵虫、福地、正魔阵营与签名存档文本码。
- 本地自动存档、云槽 0 防抖同步、`If-Match` 冲突保护、服务端命令链重放与 verified-only 榜单。
- 内容发布、表编辑、字段 diff、灰度/回滚、运行时内容替换与基础运营看板。
- PWA 预缓存与断网恢复；生产单文件离线直开。

## 技术栈

| 层次       | 技术                                                          |
| ---------- | ------------------------------------------------------------- |
| 玩家端     | Vue 3、Pinia、Vue Router、Vite、TypeScript                    |
| 服务端     | Node.js、Fastify、PGlite / PostgreSQL、Zod                    |
| 规则与内容 | TypeScript 规则内核、JSON 内容真源、确定性 RNG、命令 / 事件流 |
| 测试       | Vitest、Playwright、Node test、Python unittest                |
| 多端       | Web、PWA、Electron、HBuilderX / Android 工程                  |

## 目录结构

```text
.
├─ 开始游戏.html             唯一玩家入口
├─ legacy/                  v11 只读回归基线
│  ├─ data/                 旧数据表
│  ├─ engine/               旧规则、引擎与 14 个扩展
│  └─ web/                  旧页面、插画与图标
├─ apps/
│  ├─ web/                  Vue 玩家端、PWA、Playwright
│  │  ├─ dist/              标准目录构建（JS/CSS/图片外置）
│  │  └─ dist-portable/     便携单文件构建（全内联）
│  └─ api/                  Fastify + PGlite 服务端
├─ packages/
│  ├─ contracts/            双端契约与存档信封
│  ├─ content/              138 表 JSON、schema、校验与生成器
│  ├─ core/                 规则内核、命令、状态域与迁移
│  └─ sim/                  旧引擎适配与黄金样本
├─ art/
│  ├─ scenes/               65 张既有场景 JPEG
│  ├─ icons/                83 张既有图标 JPEG
│  ├─ plan-b/               251 张方案 B 正式衍生图与清单
│  ├─ batch9/               33 项纸纹、笔触、SVG 与炼炉帧
│  ├─ brand/                Logo、墨晕三帧与品牌资源清单
│  ├─ generated/            生成原图（gitignore，只读源）
│  └─ pipeline/             压缩、修订版选择、去水印与对账脚本
├─ mobile/                  PWA 与 Android 工程构建
├─ desktop/                 Electron 桌面壳
├─ docs/                    当前总纲、玩法方案、素材库与历史归档
├─ tools/                   legacy 测试、内容抽取与静态检查
└─ _archive/                历史构建与参考资料
```

完整源码落点见 [docs/00_项目地图.md](docs/00_项目地图.md)。

> **根目录三件套**：`README.md`（怎么跑/基线）、`AGENTS.md`（AI 协作硬约束）、`架构分析文档.md`（架构分层与 AI 阅读顺序）是入口文档，按惯例留在仓库根；其余策划/方案/台账一律进 `docs/<分类>/`，不堆在根目录。

## 文档导航

| 目的                                               | 文档                                                                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 项目现状、源码接缝、测试基线与文档治理 | [项目地图](docs/00_项目地图.md) |
| 大改版规划（2026-12-27 修订，待评审） | [主线、自动斗法与验收](docs/07_落地执行/问道长生_大改版总方案_20261226.md) · [问题与复跑数据](docs/07_落地执行/问道长生_大改版总方案_20261226.md#audit) |
| 架构分层、依赖、数据流与 AI 阅读顺序 | [架构与 AI 协作说明](架构分析文档.md) |
| **世界联动与图文机缘（v1.2 已全部落地，2026-12-18 扩加北原断剑/归墟水患）** | [前端与玩法联动具体实施方案](docs/07_落地执行/前端与玩法联动具体实施方案_20261216.md) · [v1.2 执行方案](docs/07_落地执行/问道长生_世界联动与图文机缘完整实施方案_v1.2桌面端执行版_20261217.md) · [执行记录](docs/07_落地执行/问道长生_v1.2_执行记录_20261217.md) |
| 现行审查材料与状态（待评审/已落地） | [审查与诊断总入口](docs/01_审查与诊断/README.md) |
| 门禁/兜底机制清理审查 | [防御性编程清理审查](docs/01_审查与诊断/防御性编程与约束机制清理审查_20261206.md) |
| 落地执行索引与 2026-12-10 五版收口状态 | [落地执行索引](docs/07_落地执行/README.md) / [五版优化索引](docs/07_落地执行/待实施/README.md) |
| 历史审查结论与演进摘要                             | [审查与演进记录（归档）](docs/99_归档/202612_近期项目与过程记录/01_审查与诊断/项目整体审查报告_20261126.md) |
| Web/PWA/Android/桌面部署                           | [部署与打包总纲](docs/02_平台部署/部署总纲_移动与桌面_20261126.md)                                          |
| 架构边界、状态与迁移                               | [全栈重构总纲](docs/05_架构方案/全栈重构方案_20261126.md)                                                   |
| 图片规格、注册表与接入流程                         | [视觉体系总纲](docs/06_界面视觉/插画体系_规格与落地_20261126.md)                                            |
| 功能玩法唯一依据                                   | [大改方案 B](docs/03_玩法设计/大改方案B_功能玩法_20261130.md)                                               |
| 美术生图与前端接入依据                             | [大改方案 A](docs/06_界面视觉/大改方案A_美术生图与前端接入_20261130.md)                                     |
| 资源拆分与按需加载实施顺序                         | [资源拆分实施方案](docs/05_架构方案/资源拆分实施方案_20261130.md)                                           |
| 近期过程记录归档                                   | [202612 归档索引](docs/99_归档/202612_近期项目与过程记录/README.md)                                         |
| 历史版本与已归档方案                               | [归档索引](docs/99_归档/README.md)                                                                          |

### 常青玩法与素材

- `docs/03_玩法设计/`：四艺、经济、成就、恩义、行动预算、战斗与秘境设计。
- `docs/04_叙事与文本/`：文案沿革与 12 份文本素材。
- `docs/99_归档/`：仅用于追溯，不代表当前实现。

## 常用命令

```bash
# 开发
npm run dev
npm run dev:api
npm run dev:web

# 检查
npm run lint
npm run format:check
npm run typecheck
npm test
npm run verify
npm run check:content
npm run check:content:fresh
npm run check:golden
npm run check:legacy
npm run check:art:plan-b
npm run check:art:brand
npm run check:art:batch9
npm run check:art:scenes:keys
npm run check:art:scenes:registry
npm run check:art:scenes:pipeline
npm run gen:scene-assets

# 构建与发布
npm run build            # packages + 标准目录 dist/（不含便携单文件）
npm run build:web        # 只构建 apps/web/dist
npm run build:portable   # 便携单文件 dist-portable/（显式按需，已不在 build 内）
npm run build:release    # build + build:portable（发版/出包用）
npm run analyze:dist
npm run check:bundle
npm run package:mobile
python mobile/sync_apk.py
npm run package:desktop
npm run check:dist

# 浏览器验收
npm -w @wendao/web exec -- playwright test

# 图片重新生成（原图主仓 D:\wendao-art-source\generated，C 盘 art/generated 兜底）
npm run art:plan-b
npm run check:art:plan-b
npm run art:brand
npm run check:art:brand
npm run art:batch9
npm run check:art:batch9

# 旧版回归
python tools/run_all.py
node art/pipeline/check_icons.js
```

### 内容修改

1. 旧内容对照源在 `legacy/data/wxcs3-data.js`。
2. 方案 B 真源在 `packages/content/plan-b/`。
3. 修改后运行对应生成器与 `npm run check:content:fresh`。
4. 不得手改 `tables*.generated.ts` 后跳过生成器校验。

### 图片接入

1. 原图主仓放 `D:\wendao-art-source\generated`；项目内 `art/generated` 作为迁移兜底，不得覆盖既有原图。
2. 运行 `npm run art:plan-b`、`npm run art:brand` 或 `npm run art:batch9`。
3. 正式衍生图进入 `art/scenes/`、`art/icons/`、`art/plan-b/`、`art/brand/` 或 `art/batch9/`。
4. 在内容表或前端注册表中使用稳定 `art` 键。
5. 运行图片对账、Web 构建与 Playwright。

## 验证与已知限制

- 单元测试：contracts 5、content 40、core 547、sim 35、api 129、web 245，共 **1001 项**（2026-12-06 `npm test` 实测全绿）。
- Playwright：**115 条 / 16 文件**（2026-12-10 Feat-1 实测；全仓 24 条 `@smoke`，PR 轨跑其中 22 条），覆盖桌面黄金路径、390px 移动布局、标准目录构建、便携单文件、PWA 断网与视觉回归。
  - `npm -w @wendao/web run test:e2e` 只跑 chromium + mobile-chromium（不依赖便携产物）；便携单文件与 PWA 直开走 `test:e2e:portable`（需先 `npm run build:portable`），全量用 `test:e2e:all`。
- 旧版回归：`python tools/run_all.py`，与新架构测试分开计数。
- 标准构建首屏壳约 **0.68 MiB / gzip 0.23 MiB**（旧记录，未在本次重算）；便携单文件 **45,686,000 B（约 43.56 MiB，2026-12-06 产物）**。
- 原图主仓在 `D:\wendao-art-source\generated`；生产衍生图全部保留在仓库内。
- Android 当前只生成 HBuilderX 工程，实际 APK 需云打包；真机验收尚未完成。
- Electron 安装包打包需要可访问 Electron 下载源；下载超时不会影响 `desktop/app` 同步。
- 正式外部部署、7 天灰度、生产监控与真机验收仍待完成。

## 维护约定

协作规则、硬约束、验证分层与改动纪律统一见 [AGENTS.md](AGENTS.md)（人机同一套规则，避免两处维护）。本文件只保留「怎么跑、跑出什么」的事实。

最低门禁：

1. 提交前 `npm run verify:quick`：只跑受影响 workspace 的增量 typecheck + 单测 + `@smoke`，不跑 build。
2. push / PR 由 CI 跑全量；出包前 `npm run verify` + `npm run build:release` + `npm run check:dist`。
3. 每次代码、数据或资源改动，同一次提交更新 [项目地图](docs/00_项目地图.md)。

_最后更新：2026-12-10（Arch-4 落地：内核热点 dispatch-misc / dungeon / combat-action 模块化拆分并纳管，SceneImage / PlanBArt 补齐 decoding 与 fetchpriority）_
