// 旧运行时单一加载清单：HTML、移动构建、sim、桌面检查与旧测试共用。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(__dirname, 'legacy-manifest.json');
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

function coreByRole() {
  const out = {};
  for (const item of manifest.core) out[item.role] = item.file;
  return out;
}

function legacyFiles(profile) {
  const tokens = manifest.profiles[profile];
  if (!tokens) throw new Error('未知旧脚本加载 profile：' + profile);
  const roles = coreByRole();
  const files = [];
  for (const token of tokens) {
    if (token === 'core') files.push.apply(files, manifest.core.map(function (x) { return x.file; }));
    else if (token === 'extensions') files.push.apply(files, manifest.extensions.map(function (x) { return x.file; }));
    else if (roles[token]) files.push(roles[token]);
    else files.push(token);
  }
  const excluded = (manifest.profileExclusions && manifest.profileExclusions[profile]) || [];
  return files.filter(function (file) { return excluded.indexOf(file) < 0; });
}

function loadLegacy(ctx, profile) {
  const files = legacyFiles(profile);
  for (const file of files) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) throw new Error('旧脚本清单中的文件不存在：' + file);
    vm.runInContext(fs.readFileSync(full, 'utf8'), ctx, { filename: file });
    // 浏览器里 window.WXCS3_* 同时是全局变量；VM 桩需要显式镜像。
    if (ctx.window && typeof ctx.window === 'object') {
      for (const key of Object.keys(ctx.window)) {
        if (key.indexOf('WXCS3') === 0) ctx[key] = ctx.window[key];
      }
    }
  }
  return files;
}

module.exports = { ROOT: ROOT, manifest: manifest, legacyFiles: legacyFiles, loadLegacy: loadLegacy };
