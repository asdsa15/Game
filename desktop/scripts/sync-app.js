// 把 apps/web/dist（标准 directory 产物）完整复制到 desktop/app。
// Electron 仍通过 file:// 加载 index.html；复制后开发态与 asar 包共用同一路径。
// 不用 dist-portable：那个单文件把所有图片 base64 内联，桌面是文件夹安装包，内联纯属多交 33% 编码税。

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const {
  assertClientVersions,
  fingerprintDistribution,
  readBuildInfo,
  withDesktopCsp,
} = require('../../scripts/check-distribution.cjs');
const { copyTreeSync } = require('../../scripts/copy-tree.cjs');

const ROOT = path.dirname(__dirname); // desktop/
const PROJECT = path.join(ROOT, '..');
const SRC = path.join(PROJECT, 'apps', 'web', 'dist');
const DST = path.join(ROOT, 'app');
const OLD_SAVE_VER = /(?:^|[^A-Za-z0-9_$])SAVE_VER(?:$|[^A-Za-z0-9_$])/;

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail('无法读取 ' + path.relative(PROJECT, file) + '：' + String(error.message || error));
  }
}

function filesUnder(dir, sourceRoot = dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...filesUnder(full, sourceRoot));
    else if (entry.isFile()) files.push(full);
    else fail('产物包含不支持的文件类型：' + path.relative(sourceRoot, full));
  }
  return files;
}

function validateBuild(source = SRC, project = PROJECT, desktopRoot = ROOT) {
  const entry = path.join(source, 'index.html');
  const buildInfo = path.join(source, 'build-info.json');
  const sourceLabel = path.relative(PROJECT, source).split(path.sep).join('/');
  if (!fs.existsSync(entry) || !fs.statSync(entry).isFile()) {
    fail(`缺少 ${sourceLabel}/index.html，请先在项目根执行：npm run build:web`);
  }
  if (!fs.existsSync(buildInfo)) {
    fail(`缺少 ${sourceLabel}/build-info.json，请重新构建 Vue directory 产物`);
  }

  const pkg = readJson(path.join(desktopRoot, 'package.json'));
  const rootPkg = readJson(path.join(project, 'package.json'));
  const contentPkg = readJson(path.join(project, 'packages', 'content', 'package.json'));
  const info = readBuildInfo(source);
  assertClientVersions(project);
  const problems = [];

  if (info.format !== 'wendao-build') problems.push('build-info.format 必须为 wendao-build');
  const mode = info.mode ?? (info.standalone ? 'portable' : 'directory');
  if (!['directory', 'portable'].includes(mode)) {
    problems.push('build-info.mode 必须为 directory/portable');
  }
  if (info.standalone !== (mode === 'portable')) {
    problems.push('build-info.standalone 与 mode 不一致');
  }
  if (info.appVersion !== pkg.version) {
    problems.push('build-info.appVersion ' + info.appVersion + ' ≠ desktop/package.json ' + pkg.version);
  }
  if (rootPkg.version !== pkg.version) {
    problems.push('根 package.json ' + rootPkg.version + ' ≠ desktop/package.json ' + pkg.version);
  }
  if (info.contentVersion !== contentPkg.version) {
    problems.push(
      'build-info.contentVersion ' + info.contentVersion +
        ' ≠ packages/content/package.json ' + contentPkg.version,
    );
  }
  const fingerprint = fingerprintDistribution(source);
  if (problems.length) {
    fail('构建信息校验失败：\n' + problems.map((item) => '  - ' + item).join('\n'));
  }

  const legacyHits = [];
  for (const file of filesUnder(source)) {
    const text = fs.readFileSync(file).toString('latin1');
    if (text.includes('WXCS3') || OLD_SAVE_VER.test(text)) {
      legacyHits.push(path.relative(source, file));
    }
  }
  if (legacyHits.length) {
    fail('产物仍包含旧运行时标记 WXCS3 / SAVE_VER：\n' +
      legacyHits.map((file) => '  - ' + file).join('\n'));
  }

  console.log('构建校验通过：' + info.appVersion + ' ｜ 内容 ' + info.contentVersion +
    ' ｜ ' + mode + ' ｜ ' + info.buildId);
  return fingerprint;
}

function applyDesktopCsp(entry) {
  const html = fs.readFileSync(entry, 'utf8');
  fs.writeFileSync(entry, withDesktopCsp(html), 'utf8');
}

function replaceTree(staging, target, renameSync = fs.renameSync) {
  const backup = path.join(
    path.dirname(target),
    `.${path.basename(target)}.backup-${process.pid}-${randomBytes(6).toString('hex')}`,
  );
  const hadTarget = fs.existsSync(target);
  if (hadTarget) renameSync(target, backup);
  try {
    renameSync(staging, target);
  } catch (error) {
    if (hadTarget) {
      try {
        renameSync(backup, target);
      } catch (restoreError) {
        throw new Error(`替换失败且旧目录恢复失败：${error.message}；${restoreError.message}`);
      }
    }
    throw error;
  }
  if (hadTarget) {
    try {
      fs.rmSync(backup, { recursive: true, force: true });
    } catch (error) {
      console.warn('新目录已提交，旧备份暂时无法清理：' + backup + '；' + error.message);
    }
  }
}

function syncApp(options = {}) {
  const source = options.source || SRC;
  const destination = options.destination || DST;
  const project = options.project || PROJECT;
  const desktopRoot = options.desktopRoot || ROOT;
  const expectedFingerprint = validateBuild(source, project, desktopRoot);
  if (fs.existsSync(destination)) {
    const stat = fs.lstatSync(destination);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      fail('desktop/app 必须是普通目录，拒绝替换符号链接或文件');
    }
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const staging = fs.mkdtempSync(path.join(path.dirname(destination), '.app.staging-'));
  try {
    const copyTree = options.cpSync || copyTreeSync;
    copyTree(source, staging, { recursive: true, force: true });
    applyDesktopCsp(path.join(staging, 'index.html'));
    if (fingerprintDistribution(staging, { desktop: true }) !== expectedFingerprint) {
      fail('desktop/app 同步后的完整内容指纹与 ' + path.relative(PROJECT, source).split(path.sep).join('/') + ' 不一致');
    }
    replaceTree(staging, destination, options.renameSync);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }

  const files = filesUnder(destination);
  const bytes = files.reduce((total, file) => total + fs.statSync(file).size, 0);
  return { files: files.length, bytes };
}

function main() {
  try {
    const result = syncApp();
    console.log('已完整同步 ' + path.relative(PROJECT, SRC).split(path.sep).join('/') +
      ' → desktop/app（' + result.files + ' 个文件，' + (result.bytes / 1024).toFixed(1) + ' KB）');
  } catch (error) {
    console.error('✗ ' + String((error && error.message) || error));
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { replaceTree, syncApp, validateBuild };
