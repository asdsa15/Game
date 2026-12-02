'use strict';

// 三端发布产物只读校验：比较完整内容，而不是只看容易过期的 buildId。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const TARGETS = [
  ['web', path.join(PROJECT_ROOT, 'apps', 'web', 'dist')],
  ['mobile', path.join(PROJECT_ROOT, 'mobile', 'dist')],
  ['desktop', path.join(PROJECT_ROOT, 'desktop', 'app')],
  ['apk', path.join(PROJECT_ROOT, 'mobile', 'apk', 'wendao')],
];
const DESKTOP_ASAR = path.join(
  PROJECT_ROOT,
  'desktop',
  'release',
  '问道长生-win32-x64',
  'resources',
  'app.asar',
);
const VERSION_FILES = [
  'package.json',
  'apps/web/package.json',
  'apps/api/package.json',
  'desktop/package.json',
];
const CONTENT_PACKAGE = path.join('packages', 'content', 'package.json');
const DESKTOP_SHELL_FILES = [
  'package.json',
  'main.js',
  'preload.js',
  'window-state.js',
  'file-import.js',
];
const DESKTOP_CSP =
  '<meta http-equiv="Content-Security-Policy" content="' +
  "default-src 'self' data: blob:; " +
  "script-src 'self' 'unsafe-inline'; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; " +
  "font-src 'self' data:; " +
  "connect-src 'self' data: blob:; " +
  "object-src 'none'; base-uri 'none'" +
  '">';

function readJson(file) {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`无法读取 ${file}：${error.message}`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`JSON 顶层必须是对象：${file}`);
  }
  return value;
}

function cspCount(html) {
  return (html.match(/Content-Security-Policy/gi) || []).length;
}

function assertDesktopCsp(html, label = 'desktop/index.html') {
  if (cspCount(html) !== 1 || !html.includes(`<head>${DESKTOP_CSP}`)) {
    throw new Error(`${label} 必须在 <head> 后恰好注入一次固定桌面 CSP`);
  }
}

function withDesktopCsp(html) {
  const count = cspCount(html);
  if (count > 1 || (count === 1 && !html.includes(`<head>${DESKTOP_CSP}`))) {
    throw new Error('standalone index.html 已包含非固定或重复的桌面 CSP');
  }
  if (count === 1) return html;
  if (!html.includes('<head>')) throw new Error('standalone index.html 缺少 <head>');
  return html.replace('<head>', '<head>' + DESKTOP_CSP);
}

function canonicalDesktopEntry(html) {
  return html.replace(`<head>${DESKTOP_CSP}`, '<head>');
}

function filesUnder(root) {
  const stat = fs.lstatSync(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`发布目录必须是普通目录：${root}`);
  }
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`发布产物不允许符号链接：${full}`);
    if (entry.isDirectory()) files.push(...filesUnder(full));
    else if (entry.isFile()) files.push(full);
    else throw new Error(`发布产物包含不支持的文件类型：${full}`);
  }
  return files.sort();
}

function validateBuildInfo(info, label) {
  if (!info || typeof info !== 'object' || Array.isArray(info)) {
    throw new Error(`${label} 的 build-info 必须是对象`);
  }
  if (info.format !== 'wendao-build') {
    throw new Error(`${label} 不是 wendao-build 产物`);
  }
  if (typeof info.standalone !== 'boolean') {
    throw new Error(`${label} 的 standalone 必须是布尔值`);
  }
  const mode = info.mode ?? (info.standalone ? 'portable' : 'directory');
  if (!['directory', 'portable'].includes(mode)) {
    throw new Error(`${label} 的 mode 必须是 directory/portable`);
  }
  if (info.standalone !== (mode === 'portable')) {
    throw new Error(`${label} 的 standalone 与 mode=${mode} 不一致`);
  }
  info.mode = mode;
  for (const key of ['appVersion', 'contentVersion', 'buildId', 'builtAt']) {
    if (typeof info[key] !== 'string' || !info[key].trim()) {
      throw new Error(`${label} 缺少有效字段 ${key}`);
    }
  }
  if (!/^[0-9a-f]{12}$/.test(info.buildId)) {
    throw new Error(`${label} 的 buildId 必须是 12 位小写十六进制`);
  }
  if (!Number.isFinite(Date.parse(info.builtAt))) {
    throw new Error(`${label} 的 builtAt 无效`);
  }
  return info;
}

function readBuildInfo(root) {
  const label = `${root}/build-info.json`;
  const info = validateBuildInfo(readJson(path.join(root, 'build-info.json')), label);
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  if (!sw.includes(info.buildId)) {
    throw new Error(`${root}/sw.js 缓存版本与 build-info.json 不一致`);
  }
  return info;
}

function fingerprintEntries(entries, options = {}) {
  const excluded = new Set(options.exclude ?? []);
  let info = options.info;
  if (!info) {
    const raw = entries.get('build-info.json');
    if (!raw) throw new Error('发布载荷缺少 build-info.json');
    info = validateBuildInfo(JSON.parse(raw.toString('utf8')), 'build-info.json');
    const sw = entries.get('sw.js');
    if (!sw || !sw.toString('utf8').includes(info.buildId)) {
      throw new Error('发布载荷 sw.js 缓存版本与 build-info.json 不一致');
    }
  }
  const names = [...entries.keys()]
    .filter((name) => !excluded.has(name) && !name.startsWith('unpackage/'))
    .sort();
  if (names.length === 0) throw new Error('发布载荷为空');
  const digest = createHash('sha256');
  for (const name of names) {
    let data = entries.get(name);
    if (name === 'build-info.json') {
      const canonical = { ...info };
      delete canonical.builtAt;
      data = Buffer.from(JSON.stringify(canonical));
    } else if (name === 'index.html' && options.desktop) {
      const html = data.toString('utf8');
      assertDesktopCsp(html, 'desktop app/index.html');
      data = Buffer.from(canonicalDesktopEntry(html));
    }
    digest.update(name);
    digest.update('\0');
    digest.update(data.length.toString(16).padStart(16, '0'));
    digest.update(data);
  }
  return digest.digest('hex');
}

function fingerprintDistribution(root, options = {}) {
  root = path.resolve(root);
  const info = readBuildInfo(root);
  const entries = new Map();
  for (const file of filesUnder(root)) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    entries.set(relative, fs.readFileSync(file));
  }
  return fingerprintEntries(entries, { ...options, info });
}

function loadAsar() {
  try {
    return require(
      require.resolve('@electron/asar', {
        paths: [PROJECT_ROOT, path.join(PROJECT_ROOT, 'desktop')],
      }),
    );
  } catch (error) {
    throw new Error(`无法加载项目已有的 @electron/asar：${error.message}`);
  }
}

function readAsarApp(archive) {
  if (!fs.existsSync(archive)) throw new Error(`缺少桌面 ASAR：${archive}`);
  const asar = loadAsar();
  const listed = asar.listPackage(archive).map((entry) => ({
    raw: entry,
    name: entry.replaceAll('\\', '/').replace(/^\/+/, ''),
  }));
  const files = new Set();
  for (const entry of listed) {
    if (files.has(entry.name)) throw new Error(`ASAR 包含归一化后重复的路径：${entry.name}`);
    files.add(entry.name);
  }
  for (const required of DESKTOP_SHELL_FILES) {
    if (!files.has(required)) throw new Error(`${archive} 缺少桌面壳文件 ${required}`);
  }
  const entries = new Map();
  const shell = new Map();
  for (const required of DESKTOP_SHELL_FILES) {
    shell.set(required, asar.extractFile(archive, required));
  }
  for (const entry of listed) {
    if (entry.name !== 'app' && !entry.name.startsWith('app/')) continue;
    const archiveEntry = entry.raw.replace(/^[\\/]+/, '');
    const stat = asar.statFile(archive, archiveEntry);
    if (stat.link) throw new Error(`ASAR app 载荷不允许符号链接：${entry.name}`);
    if (stat.unpacked) throw new Error(`ASAR app 载荷必须是完整内嵌文件：${entry.name}`);
    if (stat.files) continue;
    if (!Number.isInteger(stat.size) || stat.size < 0) {
      throw new Error(`ASAR app 载荷包含不支持的文件：${entry.name}`);
    }
    entries.set(entry.name.slice(4), asar.extractFile(archive, archiveEntry));
  }
  return { entries, files, shell };
}

function assertClientVersions(projectRoot = PROJECT_ROOT) {
  const versions = VERSION_FILES.map((relative) => {
    const file = path.join(projectRoot, relative);
    const value = readJson(file).version;
    if (typeof value !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(value)) {
      throw new Error(`${file} 的 version 不是有效语义版本`);
    }
    return [relative, value];
  });
  const version = versions[0][1];
  for (const [relative, actual] of versions) {
    if (actual !== version) {
      throw new Error(`用户端版本不一致：${versions[0][0]}=${version}，${relative}=${actual}`);
    }
  }
  return version;
}

function assertDistribution(projectRoot = PROJECT_ROOT) {
  projectRoot = path.resolve(projectRoot);
  const version = assertClientVersions(projectRoot);
  const contentVersion = readJson(path.join(projectRoot, CONTENT_PACKAGE)).version;
  if (
    typeof contentVersion !== 'string' ||
    !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(contentVersion)
  ) {
    throw new Error(`${CONTENT_PACKAGE} 的 version 不是有效语义版本`);
  }
  const standardTargets = [
    ['web', path.join('apps', 'web', 'dist'), []],
    ['mobile', path.join('mobile', 'dist'), []],
    ['apk', path.join('mobile', 'apk', 'wendao'), ['manifest.json', 'splash.png']],
  ];
  const artifacts = standardTargets.map(([name, relative, exclude]) => {
    const root = path.join(projectRoot, relative);
    const info = readBuildInfo(root);
    if (info.mode !== 'directory') {
      throw new Error(`${name} 必须是 directory 模式产物`);
    }
    if (info.appVersion !== version) {
      throw new Error(`${name} 产物版本 ${info.appVersion} ≠ 用户端版本 ${version}`);
    }
    if (info.contentVersion !== contentVersion) {
      throw new Error(
        `${name} 内容版本 ${info.contentVersion} ≠ ${CONTENT_PACKAGE} ${contentVersion}`,
      );
    }
    return {
      name,
      root,
      info,
      fingerprint: fingerprintDistribution(root, { exclude }),
    };
  });
  const identity = artifacts[0].info;
  for (const artifact of artifacts) {
    if (
      artifact.info.buildId !== identity.buildId ||
      artifact.info.contentVersion !== identity.contentVersion
    ) {
      throw new Error(
        `${artifact.name} buildId/contentVersion ${artifact.info.buildId}/${artifact.info.contentVersion} ` +
          `≠ web ${identity.buildId}/${identity.contentVersion}`,
      );
    }
    if (artifact.fingerprint !== artifacts[0].fingerprint) {
      throw new Error(`${artifact.name} 完整内容指纹与 web 不一致`);
    }
  }

  // 便携单文件只用于网页分发；它仍要自洽，但不再作为桌面端的基线。
  const portableRoot = path.join(projectRoot, 'apps', 'web', 'dist-portable');
  const portableInfo = readBuildInfo(portableRoot);
  if (portableInfo.mode !== 'portable') {
    throw new Error('portable 产物必须为 portable 模式');
  }
  if (portableInfo.appVersion !== version || portableInfo.contentVersion !== contentVersion) {
    throw new Error('portable 产物版本与发布版本不一致');
  }
  // 注意：buildId 的哈希输入包含 mode（vite.shared.ts），portable 与 directory 必然不同，
  // 这里只比版本与内容版本，不比 buildId；完整指纹各算各的。
  const portableFingerprint = fingerprintDistribution(portableRoot);
  artifacts.push({
    name: 'portable',
    root: portableRoot,
    info: portableInfo,
    fingerprint: portableFingerprint,
  });

  // 桌面用 directory 模式（与 web dist 同源）：图片外置，不为 base64 多交 33% 编码税。
  // 基线是 web dist 的完整指纹；桌面的唯一合法差异是 <head> 后注入的固定 CSP，归一化后必须相等。
  const desktopRoot = path.join(projectRoot, 'desktop', 'app');
  const desktopInfo = readBuildInfo(desktopRoot);
  if (desktopInfo.mode !== 'directory') {
    throw new Error('desktop 必须是 directory 模式产物');
  }
  if (desktopInfo.appVersion !== version || desktopInfo.contentVersion !== contentVersion) {
    throw new Error('desktop 产物版本与发布版本不一致');
  }
  if (desktopInfo.buildId !== identity.buildId) {
    throw new Error(`desktop buildId ${desktopInfo.buildId} ≠ web ${identity.buildId}`);
  }
  const desktopFingerprint = fingerprintDistribution(desktopRoot, { desktop: true });
  if (desktopFingerprint !== artifacts[0].fingerprint) {
    throw new Error('desktop 完整内容指纹与 web 不一致（仅允许固定桌面 CSP）');
  }
  artifacts.push({
    name: 'desktop',
    root: desktopRoot,
    info: desktopInfo,
    fingerprint: desktopFingerprint,
  });

  const archive = path.join(projectRoot, path.relative(PROJECT_ROOT, DESKTOP_ASAR));
  const { entries, shell } = readAsarApp(archive);
  for (const relative of DESKTOP_SHELL_FILES) {
    const source = fs.readFileSync(path.join(projectRoot, 'desktop', relative));
    if (!shell.get(relative).equals(source)) {
      throw new Error(`desktop-asar 桌面壳文件 ${relative} 与 desktop/${relative} 不一致`);
    }
  }
  const shellVersion = JSON.parse(shell.get('package.json').toString('utf8')).version;
  if (shellVersion !== version) {
    throw new Error(`desktop ASAR package.version ${shellVersion} ≠ 用户端版本 ${version}`);
  }
  if (!entries.has('build-info.json')) throw new Error(`${archive} 缺少 app/build-info.json`);
  const asarInfo = validateBuildInfo(
    JSON.parse(entries.get('build-info.json').toString('utf8')),
    `${archive}/app/build-info.json`,
  );
  if (asarInfo.appVersion !== version || asarInfo.contentVersion !== contentVersion) {
    throw new Error('desktop-asar appVersion/contentVersion 与发布版本不一致');
  }
  if (asarInfo.buildId !== identity.buildId) {
    throw new Error(`desktop-asar buildId ${asarInfo.buildId} ≠ web ${identity.buildId}`);
  }
  const asarFingerprint = fingerprintEntries(entries, { desktop: true });
  if (asarFingerprint !== desktopFingerprint) {
    throw new Error('desktop-asar 完整 app 载荷指纹与 desktop 不一致');
  }
  artifacts.push({
    name: 'desktop-asar',
    root: archive,
    info: asarInfo,
    fingerprint: asarFingerprint,
  });

  return { version, contentVersion, buildId: identity.buildId, artifacts };
}

function main() {
  try {
    const result = assertDistribution();
    console.log(
      `分发一致性通过：${result.version} ｜ 内容 ${result.contentVersion} ｜ buildId ${result.buildId} ｜ ` +
        result.artifacts
          .map((item) => `${item.name}=${item.fingerprint.slice(0, 16)}`)
          .join(' ｜ '),
    );
  } catch (error) {
    console.error(`分发一致性失败：${error.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  DESKTOP_CSP,
  TARGETS,
  assertClientVersions,
  assertDistribution,
  assertDesktopCsp,
  fingerprintDistribution,
  readAsarApp,
  readBuildInfo,
  withDesktopCsp,
};
