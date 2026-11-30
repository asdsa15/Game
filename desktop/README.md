# 问道长生 · Electron 桌面版

基于最新 Vue portable 产物的离线桌面壳，应用版本 **0.2.0**。

## 架构

- 页面源产物是 `apps/web/dist-portable/`：`index.html` 内联 JS、CSS 与图片，另有 `build-info.json`、PWA 文件和 `icons/`。
- `scripts/sync-app.js` 校验构建格式、`mode=portable`、`standalone=true`、版本与旧运行时标记，再**完整递归复制**到 `desktop/app/`，并给入口补桌面 CSP；同步后再次比较完整内容指纹，不按文件修改时间判断新鲜度。
- Electron 通过 `loadFile` 打开本地 `index.html`，使用 hash 路由，**不启动 HTTP 服务**。页面 API 在 `file://` 下主动进入离线模式，使用构建内内容。
- `desktop/app/` 是生成目录；`npm run sync`、`start`、`pack` 都会以校验后的新产物覆盖它。

```text
desktop/
├─ main.js
├─ preload.js
├─ scripts/
│  ├─ sync-app.js
│  └─ zip-release.js
├─ app/                        # 由 apps/web/dist 完整同步，已忽略
├─ assets/icon.ico
└─ release/                    # 打包目录与 zip，已忽略
```

## 构建、同步与分发

在项目根构建网页，再进入桌面端：

```bash
npm run build:web
cd desktop
npm run sync

# 开发运行（包含 sync）
npm start

# Windows x64 打包（包含 sync）
npm run pack

# 将已打包目录压缩为分发 zip
npm run zip

# 只读检查 web/mobile/desktop 完整产物指纹（不重建、不写文件）
npm run check:dist
```

首次安装桌面依赖（国内网络可使用镜像）：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm install
```

`sync` 要求 `build-info.json` 的 `format=wendao-build`、`mode=portable`、`standalone=true`，且 `appVersion` 与 `desktop/package.json` 一致；根项目、Web、API 与桌面端版本也必须一致。产物含 `WXCS3` 或旧 `SAVE_VER` 标记时会拒绝同步，避免把 legacy 运行时打进桌面包。`check:dist` 会拒绝三端 buildId 或任一载荷文件不一致。

## 产物路径

| 项 | 路径 |
|---|---|
| 解压即用目录 | `desktop/release/问道长生-win32-x64/` |
| 可执行文件 | `desktop/release/问道长生-win32-x64/问道长生.exe` |
| 分发压缩包 | `desktop/release/问道长生-win32-x64.zip` |

zip 内保留 `问道长生-win32-x64/` 顶层目录。解压后双击其中的 `问道长生.exe`，无需 Node 或网络；发布时优先分发 zip。

## 离线存档与旧档

新桌面版使用页面内的 `localStorage`，键为 `wendao.play.v1`，存档格式为 `wendao-play` version 1。Electron 将其保存在：

```text
C:\Users\<用户名>\AppData\Roaming\问道长生\Local Storage\
```

窗口位置保存在 Electron userData 根目录的 `window-state.json`。启动时通过 Electron `screen` 的工作区校验并 clamp 持久化尺寸与坐标；完全离开屏幕的窗口回到主屏工作区。关闭程序或覆盖安装新包不会自动清除这些数据；删除上述存储目录会清空本地进度。

**旧 v11 / legacy `WXCS3` 存档不会自动迁移或加载。** 本次迁移只替换运行时，不转换用户数据；需要保留旧档的用户应自行备份，不要删除原存档。

## 桌面行为与安全

- 游戏菜单提供“返回主页 / 重新加载 / 退出”；另有视图与关于菜单，默认隐藏菜单栏。
- 返回主页通过 `#/home` hash 导航；F11 全屏，`Ctrl + / - / 0` 缩放与复位。
- 单实例运行，重复启动只聚焦已有窗口。
- 外链交给系统浏览器，拒绝 `window.open`；页内导航只允许本地入口及其 hash。
- `nodeIntegration=false`、`contextIsolation=true`、渲染进程 `sandbox=true`。
- `WENDAO_DESKTOP` 桥只提供系统对话框形式的文件导入/导出，不暴露任意路径或 Node 能力。

## Smoke 自检

设置 `WENDAO_SMOKE_OUT` 后，桌面程序完成加载会写出 JSON 并退出：

```bash
WENDAO_SMOKE_OUT="C:/temp/wendao-smoke.json" \
  "release/问道长生-win32-x64/问道长生.exe"
```

探针检查 `#app` 是否可见、页面标题与“问道长生”标题、`WENDAO_DESKTOP` 桥、`localStorage` 读写以及加载/资源错误。`ok` 仅在全部检查通过时为 `true`；`errors`、`warnings`、`resourceErrors` 分别记录控制台错误、警告和资源失败。`lsProbe` 首次为 `first-run`，再次启动会读到此前写入的标记。离线内容回退产生的 warning 不会单独判定失败。

## 常见问题

**同步提示版本不一致**

确认根项目与 `desktop/package.json` 的版本已统一为 0.2.0，重新执行 `npm run build:web`，再运行 `npm run sync`。

**提示缺少 standalone 构建信息或包含旧标记**

不要直接复制旧网页或 legacy 产物；重新构建 `apps/web`，确认生成 `build-info.json` 且 `standalone=true`。

**打包时卡在下载 Electron**

设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`；`@electron/packager` 下载运行时也使用该镜像。
