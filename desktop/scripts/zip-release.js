// 把 electron-packager 生成的目录压成可分发 zip，保留顶层目录。
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const RELEASE_DIR = path.join(__dirname, '..', 'release', '问道长生-win32-x64');
const ZIP_FILE = RELEASE_DIR + '.zip';

function fail(message) {
  console.error('✗ ' + message);
  process.exit(1);
}

if (process.platform !== 'win32') fail('zip 脚本仅支持在 Windows 上运行');
if (!fs.existsSync(path.join(RELEASE_DIR, '问道长生.exe'))) {
  fail('找不到已打包的 问道长生.exe，请先运行：npm run pack');
}

const command = [
  '$ErrorActionPreference = "Stop";',
  'Compress-Archive -LiteralPath $env:WENDAO_RELEASE_DIR ' +
    '-DestinationPath $env:WENDAO_RELEASE_ZIP -CompressionLevel Optimal -Force'
].join(' ');
const result = spawnSync('powershell.exe', [
  '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command
], {
  env: Object.assign({}, process.env, {
    WENDAO_RELEASE_DIR: RELEASE_DIR,
    WENDAO_RELEASE_ZIP: ZIP_FILE
  }),
  stdio: 'inherit'
});

if (result.error) fail('无法启动 PowerShell：' + String(result.error.message || result.error));
if (result.status !== 0) fail('Compress-Archive 失败，退出码 ' + result.status);
if (!fs.existsSync(ZIP_FILE)) fail('压缩命令结束，但未生成 ' + ZIP_FILE);

console.log('已生成 ' + path.relative(path.join(__dirname, '..'), ZIP_FILE) + '　' +
  (fs.statSync(ZIP_FILE).size / 1024 / 1024).toFixed(1) + ' MB');
