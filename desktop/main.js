// 问道长生 · Electron 桌面壳
//
// 设计约束：
//   1. 只做「壳」：页面来自 apps/web/dist 的 Vue standalone 产物，游戏逻辑不在壳里。
//   2. 完全离线：loadFile + file:// hash 路由，不启动 HTTP 服务；页面 API 主动离线。
//   3. 存档写入 localStorage —— Electron 把它落在 userData 目录，关掉程序再开还在。
//   4. 不留后门：nodeIntegration 关、contextIsolation 开、sandbox 开，禁止页内跳走或 window.open。

const { app, BrowserWindow, Menu, screen, shell, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { restoreWindowBounds } = require('./window-state.js');
const { readTextFileLimited } = require('./file-import.js');
const APP_ENTRY = path.join(__dirname, 'app', 'index.html');
const APP_URL = pathToFileURL(APP_ENTRY).href;
const ICON = path.join(__dirname, 'assets', 'icon.ico');

let win = null;

/* 游戏菜单：桌面玩家按直觉找「存档 / 年谱 / 视图」，而不是先在页面里找系统按钮 */
function buildMenu() {
  const call = (js) => {
    if (!win || win.isDestroyed()) return;
    win.webContents.executeJavaScript(js).catch(() => { });
  };
  const tpl = [
    {
      label: '游戏', submenu: [
        { label: '返回主页', click: () => call("window.location.hash = '#/home'") },
        { label: '重新加载', accelerator: 'CmdOrCtrl+R', click: () => {
          if (win && !win.isDestroyed()) win.webContents.reload();
        } },
        { type: 'separator' },
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '视图', submenu: [
        { label: '全屏 (F11)', click: () => { if (win) win.setFullScreen(!win.isFullScreen()); } },
        { label: '放大', click: () => { if (win) win.webContents.setZoomLevel(Math.min(3, win.webContents.getZoomLevel() + 0.5)); } },
        { label: '缩小', click: () => { if (win) win.webContents.setZoomLevel(Math.max(-2, win.webContents.getZoomLevel() - 0.5)); } },
        { label: '实际大小', click: () => { if (win) win.webContents.setZoomLevel(0); } }
      ]
    },
    {
      label: '帮助', submenu: [{
        label: '关于问道长生',
        click: () => dialog.showMessageBox(win, {
          type: 'info', title: '问道长生',
          message: '问道长生 ' + app.getVersion(),
          detail: '仙道为主 · 神道并行\n作者：雾见川'
        })
      }]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

/* 窗口尺寸记忆：上次怎么摆的，下次还怎么摆 */
function statePath() { return path.join(app.getPath('userData'), 'window-state.json'); }
function loadWinState() {
  try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return null; }
}
function saveWinState() {
  if (!win || win.isDestroyed()) return;
  try {
    fs.writeFileSync(statePath(), JSON.stringify(Object.assign({}, win.getNormalBounds(), {
      maximized: win.isMaximized()
    })));
  } catch (e) { }
}

/* 原生读写：页面只传文件名与文本，路径选择完全交给系统对话框 */
function registerIpc() {
  ipcMain.handle('wendao:save', async (e, payload) => {
    const p = payload || {};
    const r = await dialog.showSaveDialog(win, {
      title: '导出',
      defaultPath: p.name || '问道长生.txt',
      filters: [
        { name: '存档 / 文本', extensions: ['json', 'txt'] },
        { name: '全部文件', extensions: ['*'] }
      ]
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(r.filePath, String(p.text == null ? '' : p.text), 'utf8');
      return { ok: true, path: r.filePath };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('wendao:open', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '导入存档',
      properties: ['openFile'],
      filters: [
        { name: '存档 / 文本', extensions: ['json', 'txt'] },
        { name: '全部文件', extensions: ['*'] }
      ]
    });
    if (r.canceled || !r.filePaths || !r.filePaths.length) return { ok: false, canceled: true };
    const fp = r.filePaths[0];
    try {
      const text = await readTextFileLimited(fp);
      return { ok: true, path: fp, name: path.basename(fp), text };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

function createWindow() {
  if (!fs.existsSync(APP_ENTRY)) {
    dialog.showErrorBox(
      '缺少页面文件',
      '找不到 app/index.html。\n\n请先在 desktop 目录执行：\n  npm run sync\n'
    );
    app.quit();
    return;
  }

  const st = loadWinState() || {};
  const bounds = restoreWindowBounds(st, screen.getAllDisplays(), screen.getPrimaryDisplay());
  win = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(900, bounds.width),
    minHeight: Math.min(600, bounds.height),
    backgroundColor: '#F5F1E8',
    title: '问道长生',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  // 白屏时间压到最短：页面自带字体与配色，等首帧再显示
  win.once('ready-to-show', () => {
    if (st.maximized) win.maximize();
    win.show();
    win.focus();
  });
  let stTimer = null;
  const markState = () => { clearTimeout(stTimer); stTimer = setTimeout(saveWinState, 400); };
  win.on('resize', markState);
  win.on('move', markState);
  win.on('maximize', markState);
  win.on('unmaximize', markState);

  // 只准停留在本地入口：外链交给系统浏览器，仅放行本地 hash 导航
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== APP_URL && !url.startsWith(APP_URL + '#')) e.preventDefault();
  });

  // 快捷键：F11 全屏、Ctrl +/- 缩放、Ctrl+0 复位。菜单被藏起来了，这几个得自己接
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    } else if (ctrl && (input.key === '=' || input.key === '+')) {
      win.webContents.setZoomLevel(Math.min(3, win.webContents.getZoomLevel() + 0.5));
      e.preventDefault();
    } else if (ctrl && input.key === '-') {
      win.webContents.setZoomLevel(Math.max(-2, win.webContents.getZoomLevel() - 0.5));
      e.preventDefault();
    } else if (ctrl && input.key === '0') {
      win.webContents.setZoomLevel(0);
      e.preventDefault();
    }
  });

  win.on('close', saveWinState);
  win.on('closed', () => { win = null; });

  /* 自检钩子：设了 WENDAO_SMOKE_OUT 就加载完写一份 JSON 再退出。
     打包后是 GUI 程序，stdout 抓不到，所以落文件——这样「壳真能起来」有凭据。 */
  const smokeOut = process.env.WENDAO_SMOKE_OUT;
  if (smokeOut) {
    const smokeFile = path.resolve(smokeOut);
    const errors = [];
    const warnings = [];
    const resourceErrors = [];
    let smokeDone = false;

    win.webContents.on('console-message', (e, level, message) => {
      // Electron 新版把日志细节合并为对象；同时兼容旧版 (level, message) 签名。
      const details = level && typeof level === 'object' ? level : null;
      const actualLevel = details ? details.level : level;
      const text = String(details ? details.message : message).slice(0, 300);
      if (actualLevel >= 3) errors.push(text);
      else if (actualLevel === 2) warnings.push(text);
    });
    win.webContents.on('preload-error', (e, file, error) => {
      errors.push('preload: ' + String((error && error.message) || error));
    });
    win.webContents.on('did-fail-load', (e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      // ERR_ABORTED 通常来自被主动取消的导航，不算资源故障。
      if (errorCode === -3) return;
      resourceErrors.push({
        url: String(validatedURL || ''),
        error: String(errorDescription || errorCode),
        mainFrame: !!isMainFrame
      });
    });

    win.webContents.on('did-finish-load', () => {
      setTimeout(async () => {
        if (smokeDone) return;
        smokeDone = true;
        let payload;
        try {
          const probe = await win.webContents.executeJavaScript(`(() => {
            const app = document.getElementById('app');
            const bridge = window.WENDAO_DESKTOP;
            const headings = Array.from(document.querySelectorAll('#app h1'));
            const hasApp = !!app && app.getClientRects().length > 0;
            const hasWendaoPage = document.title.includes('问道长生') && headings.some((node) =>
              node.getClientRects().length > 0 && (node.textContent || '').includes('问道长生'));
            let localStorageOk = false;
            let lsProbe = 'unavailable';
            try {
              const key = '__wendao_smoke_ls';
              const had = localStorage.getItem(key);
              const marker = 'set@' + Date.now();
              localStorage.setItem(key, marker);
              localStorageOk = localStorage.getItem(key) === marker;
              lsProbe = had || 'first-run';
            } catch (error) {
              lsProbe = String(error);
            }
            return {
              title: document.title,
              hasApp,
              hasWendaoPage,
              hash: window.location.hash,
              hasDesktopBridge: !!bridge && bridge.shell === 'electron' &&
                typeof bridge.saveFile === 'function' && typeof bridge.openFile === 'function',
              localStorageOk,
              lsProbe,
              visibleText: document.body.innerText.trim().length,
              hasLegacyGlobal: !!window.WXCS3
            };
          })()`);
          payload = Object.assign({
            ok: probe.hasApp && probe.hasWendaoPage && probe.hasDesktopBridge &&
              probe.localStorageOk && !probe.hasLegacyGlobal &&
              errors.length === 0 && resourceErrors.length === 0,
            errors,
            warnings,
            resourceErrors
          }, probe);
        } catch (error) {
          payload = {
            ok: false,
            error: String(error),
            errors,
            warnings,
            resourceErrors
          };
        }
        try {
          fs.mkdirSync(path.dirname(smokeFile), { recursive: true });
          fs.writeFileSync(smokeFile, JSON.stringify(payload, null, 2), 'utf8');
        } catch (error) {
          payload.ok = false;
          payload.smokeWriteError = String(error);
        }
        app.exit(payload.ok ? 0 : 1);
      }, 800);
    });
  }

  win.loadFile(APP_ENTRY);
}

// 单实例：第二次双击只是把已有窗口顶到前面，不会开出两份存档
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.wujianchuan.wendao');
    buildMenu();          // 游戏 / 视图 / 帮助；没有编辑器式菜单
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}