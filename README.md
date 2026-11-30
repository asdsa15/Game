# 问道长生

《问道长生》的可运行游戏项目：Vue/Pinia 玩家端、TypeScript 规则内核、Fastify 服务端与 PGlite 本地数据库。

- 应用版本：**0.2.0**
- 内容版本：**0.3.0**
- 核心状态版本：**v4**
- 内容包：**128 表 / 1366 条**
- 验证基线：**767 项单元测试、46 条 Playwright E2E**

## 先玩这里

| 方式         | 入口                                  | 说明                                              |
| ------------ | ------------------------------------- | ------------------------------------------------- |
| 单机直开     | 根目录 [开始游戏.html](开始游戏.html) | 无需 Node、无需联网                               |
| 在线开发     | `npm install && npm run dev`          | 前端 `5173`，API `8787`；登录后启用云存档与结局榜 |
| 手机 PWA     | `npm run package:mobile`              | 产物在 `mobile/dist/`                             |
| Android 工程 | `python mobile/sync_apk.py`           | HBuilderX 云打包工程在 `mobile/apk/wendao/`       |
| Windows 桌面 | `npm run package:desktop`             | Electron 包在 `desktop/release/`                  |
| 三端重打     | `npm run package:clients`             | Web + PWA/Android 工程 + Electron                 |

> 三端统一使用 `apps/web`。`legacy/` 仅作为旧回归与内容对照 oracle，不再分发旧运行时。旧版 `WXCS3` 存档不会自动转换。

## 当前能力

- 创角、修炼、闭关、破境、天劫、心魔、仙神双修与结局。
- 动态战术时钟战斗、术法/神通/丹药/符箓、敌方意图与本命/灵兽。
- 坊市、四艺、宗门、家族、师徒、NPC、奇遇、时限、遗迹、拍卖与人生元系统。
- 方案 B：季节、称号、目标推导、批量操作、道痕、共鸣、灵虫、福地、正魔阵营与签名存档文本码。
- 本地自动存档、云槽 0 防抖同步、`If-Match` 冲突保护、服务端命令链重放与 verified-only 榜单。
- 内容发布、表编辑、字段 diff、灰度/回滚、运行时内容替换与基础运营看板。
- PWA 预缓存与断网恢复；生产单文件离线直开。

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
│  ├─ content/              128 表 JSON、schema、校验与生成器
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

## 文档导航

| 目的                         | 文档                                                               |
| ---------------------------- | ------------------------------------------------------------------ |
| 项目现状、源码接缝、测试基线 | [项目地图](docs/00_项目地图.md)                                    |
| 当前审查结论与历史演进摘要   | [审查与演进记录](docs/01_审查与诊断/项目整体审查报告_20261126.md)  |
| Web/PWA/Android/桌面部署     | [部署与打包总纲](docs/02_平台部署/部署总纲_移动与桌面_20261126.md) |
| 架构边界、状态与迁移         | [全栈重构总纲](docs/05_架构方案/全栈重构方案_20261126.md)          |
| 图片规格、注册表与接入流程   | [视觉体系总纲](docs/06_界面视觉/插画体系_规格与落地_20261126.md)   |
| 功能玩法唯一依据             | [大改方案 B](docs/大改方案B_功能玩法_20261130.md)                  |
| 美术生图与前端接入依据       | [大改方案 A](docs/大改方案A_美术生图与前端接入_20261130.md)        |
| 资源拆分与按需加载实施顺序   | [资源拆分实施方案](docs/资源拆分实施方案_20261130.md)              |
| 历史版本与已归档方案         | [归档索引](docs/99_归档/README.md)                                 |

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
npm run check:legacy
npm run check:art:plan-b
npm run check:art:brand
npm run check:art:batch9

# 构建与发布
npm run build
npm run build:web
npm run build:portable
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

- 单元测试：contracts 5、content 27、core 460、sim 22、api 117、web 136，共 **767 项**。
- Playwright：**46 条**，覆盖桌面黄金路径、390px 移动布局、标准目录构建、便携单文件与 PWA 断网恢复。
- 旧版回归：`python tools/run_all.py`，与新架构测试分开计数。
- 标准构建首屏壳约 **0.64 MiB / gzip 0.23 MiB**；便携单文件仍约 **15.32 MiB**。
- 原图主仓在 `D:\wendao-art-source\generated`；生产衍生图全部保留在仓库内。
- Android 当前只生成 HBuilderX 工程，实际 APK 需云打包；真机验收尚未完成。
- Electron 安装包打包需要可访问 Electron 下载源；下载超时不会影响 `desktop/app` 同步。
- 正式外部部署、7 天灰度、生产监控与真机验收仍待完成。

## 维护约定

1. 每次代码、数据或资源改动，同一次提交更新 [项目地图](docs/00_项目地图.md)。
2. 新玩法写入 `packages/core` / `packages/content`，不向冻结的 `legacy/` 加功能。
3. 前端规则判定必须调用 core，不在组件内复制公式。
4. 图片原图只读；正式产物走压缩、注册、对账流程。
5. 文档只保留一套现行结论；过期文档先合并摘要，再删除重复原文。
6. 历史证据放 `docs/99_归档/`，当前状态以 README、项目地图和各总纲为准。
7. 提交前运行 `npm run verify`、相关 Playwright 与 `git diff --check`。

_最后更新：2026-11-30（源码分包、PWA 分层缓存、便携构建与原图外置）_
