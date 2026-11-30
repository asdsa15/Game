# 问道长生移动端发布

当前移动端直接使用 `apps/web` 的最新 Vue directory 产物，不再读取 `legacy-manifest.json`，也不注入旧 `mobile.css`。版本名为 **0.2.0**。

## 发布流程

在项目根目录执行：

```bash
npm run build
python mobile/build.py
python mobile/sync_apk.py
npm --prefix desktop run sync
npm run check:dist
```

1. `build.py` 校验 `apps/web/dist`：`build-info.json` 必须为 `wendao-build`、`mode=directory`、`standalone=false`，且 SW 的 `buildId` 一致；允许外部 JS/CSS/图片，但拒绝旧 `WXCS3` 内容和缺失图标。
2. 完整替换 `mobile/dist`（清除 stale 文件），生成 `mobile/release/问道长生-PWA-0.2.0.zip`。
3. `sync_apk.py` 要求 `apps/web/dist` 与 `mobile/dist` 内容一致。默认只更新项目内 `mobile/apk/wendao/`；写入 `D:/wendao-apk` 时必须显式提供目录、预期 AppID 和包名，且项目内与外部目录的现有身份均须匹配。
4. 对全部载荷计算 SHA-256（忽略 `build-info.builtAt`）；内容变化时取两处较大 `versionCode + 1`，内容不变则不递增。版本名取根 `package.json`，并与 Web/API/桌面包版本一起校验。
5. 生成 `mobile/release/问道长生-Android源码-<version>.zip`。ZIP 内 `index.html`、`manifest.json` 等直接位于根层。
6. `npm run check:dist` 只读比较 Web/Mobile/Desktop/APK 的完整文件指纹；Desktop 仅允许同步脚本注入的固定 CSP 差异，APK 排除 `manifest.json`、`splash.png` 与 `unpackage/`。任一文件变化或 buildId 分叉都会失败。

`D:/wendao-apk` 不会再隐式创建。需要更新外部 HBuilderX 目录时显式运行 `npm run package:mobile:publish`；身份、路径、启动图或同步校验失败时不会替换已有目录，也不会生成不完整的源码 ZIP。

## PWA 使用

- 单机直开：打开 `apps/web/dist-portable/index.html`。`file://` 使用 hash 路由，API 主动离线，不注册 Service Worker。
- 安装 PWA：通过 HTTPS 或 localhost 静态托管整个 `mobile/dist`，例如：

  ```bash
  python -m http.server 8000 --directory mobile/dist
  ```

  浏览器打开 `http://localhost:8000`，通过“安装应用/添加到主屏幕”使用。SW 缓存版本由 Vue 构建的 `buildId` 注入。

## HBuilderX 云打包

**当前项目没有本地 APK 编译器，也没有生成 APK。** 需要 HBuilderX App 开发版、登录并完成实名认证。

1. 用 HBuilderX 打开纯英文路径 `D:/wendao-apk`。
2. 确认 `manifest.json`：AppID 为 `appid=__UNI__WENDAO`，包名为 `com.wendao.changsheng`，`launch_path=index.html`，版本名 `0.2.0`，图标来自 `icons/icon-512.png`，权限为空。若云打包提示 AppID 需重新获取，请在 HBuilderX 登录后重新获取，并同步回项目内 `manifest.json`；更换 AppID 会改变应用身份。
3. 需要时在“图标配置”中自动生成各密度图标，在“启动图配置”中使用 `splash.png`。
4. 选择“发行 → 原生App-云打包”，平台仅选 Android；个人测试可使用公共测试证书。正式发布应使用自己的签名证书。
5. 下载云打包得到的 APK 安装。再次更新时重复发布流程，确保 `versionCode` 递增，并使用相同签名覆盖安装。
