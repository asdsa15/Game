'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { spawnSync } = require('node:child_process');
const asar = require('@electron/asar');
const {
  assertBuildInfoVersions,
  assertClientVersions,
  assertDistribution,
  fingerprintDistribution,
  readBuildInfo,
  validateBuildInfo,
  withDesktopCsp,
} = require('../check-distribution.cjs');
const { copyTreeSync } = require('../copy-tree.cjs');

let root;
const targets = [
  ['web', path.join('apps', 'web', 'dist')],
  ['mobile', path.join('mobile', 'dist')],
  ['portable', path.join('apps', 'web', 'dist-portable')],
  ['desktop', path.join('desktop', 'app')],
  ['apk', path.join('mobile', 'apk', 'wendao')],
];
const archiveRelative = path.join(
  'desktop',
  'release',
  '问道长生-win32-x64',
  'resources',
  'app.asar',
);

function write(relative, data) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

async function rebuildAsar() {
  const source = path.join(root, '.asar-source');
  const archive = path.join(root, archiveRelative);
  fs.rmSync(source, { recursive: true, force: true });
  fs.rmSync(archive, { force: true });
  fs.mkdirSync(path.join(source, 'app'), { recursive: true });
  copyTreeSync(path.join(root, 'desktop/app'), path.join(source, 'app'), { recursive: true });
  write('.asar-source/package.json', JSON.stringify({ version: '0.2.0' }));
  write('.asar-source/main.js', '// main');
  write('.asar-source/preload.js', '// preload');
  write('.asar-source/window-state.js', '// window state');
  write('.asar-source/file-import.js', '// file import');
  for (const relative of [
    'package.json',
    'main.js',
    'preload.js',
    'window-state.js',
    'file-import.js',
  ]) {
    write(path.join('desktop', relative), fs.readFileSync(path.join(source, relative)));
  }
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  await asar.createPackage(source, archive);
}

function fixture() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-distribution-'));
  for (const relative of [
    'package.json',
    'apps/web/package.json',
    'apps/api/package.json',
    'desktop/package.json',
    'packages/content/package.json',
  ]) {
    write(relative, JSON.stringify({ version: '0.2.0' }));
  }
  for (const [name, relative] of targets) {
    const portable = name === 'portable';
    const info = {
      format: 'wendao-build',
      standalone: portable,
      mode: portable ? 'portable' : 'directory',
      appVersion: '0.2.0',
      contentVersion: '0.2.0',
      buildId: '25da674da6bb',
      builtAt: '2026-11-29T12:05:07.590Z',
    };
    const html = '<!doctype html><html><head></head><body><div id="app"></div></body></html>';
    write(path.join(relative, 'index.html'), name === 'desktop' ? withDesktopCsp(html) : html);
    write(path.join(relative, 'build-info.json'), JSON.stringify(info));
    write(path.join(relative, 'sw.js'), `const CACHE = 'wendao-${info.buildId}';`);
    write(path.join(relative, 'icons/icon-192.png'), Buffer.from([0, 1, 2, 3]));
    if (name === 'apk') {
      write(path.join(relative, 'manifest.json'), JSON.stringify({ id: 'appid=__UNI__WENDAO' }));
      write(path.join(relative, 'splash.png'), Buffer.from([4, 5, 6]));
      write(path.join(relative, 'unpackage/cache.tmp'), 'ignored');
    }
  }
}

beforeEach(async () => {
  fixture();
  await rebuildAsar();
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('六端完整内容一致时通过，builtAt 与 APK 打包配置不参与指纹', () => {
  const file = path.join(root, 'mobile/dist/build-info.json');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.builtAt = '2026-11-29T13:00:00.000Z';
  write('mobile/dist/build-info.json', JSON.stringify(info));
  const result = assertDistribution(root);
  assert.equal(result.buildId, '25da674da6bb');
  assert.equal(result.artifacts.length, 6);
  const byName = new Map(result.artifacts.map((item) => [item.name, item.fingerprint]));
  assert.equal(byName.get('web'), byName.get('mobile'));
  assert.equal(byName.get('web'), byName.get('apk'));
  assert.equal(byName.get('web'), byName.get('desktop'));
  assert.equal(byName.get('web'), byName.get('desktop-asar'));
  assert.notEqual(byName.get('web'), byName.get('portable'));
});

test('directory 与 portable 模式必须匹配端点', () => {
  const file = path.join(root, 'apps/web/dist/build-info.json');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.mode = 'portable';
  info.standalone = true;
  write('apps/web/dist/build-info.json', JSON.stringify(info));
  assert.throws(() => assertDistribution(root), /web 必须是 directory/);
});

test('桌面必须回到 directory 模式（不接受便携单文件产物）', () => {
  const file = path.join(root, 'desktop/app/build-info.json');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.mode = 'portable';
  info.standalone = true;
  write('desktop/app/build-info.json', JSON.stringify(info));
  assert.throws(() => assertDistribution(root), /desktop 必须是 directory 模式产物/);
});

test('buildId 分叉被拒绝', () => {
  const file = path.join(root, 'mobile/dist/build-info.json');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.buildId = 'e3ee1c4b1e44';
  write('mobile/dist/build-info.json', JSON.stringify(info));
  write('mobile/dist/sw.js', "const CACHE = 'wendao-e3ee1c4b1e44';");
  assert.throws(() => assertDistribution(root), /mobile buildId\/contentVersion/);
});

test('buildId 相同但载荷被篡改也被拒绝', () => {
  write(
    'mobile/dist/index.html',
    fs.readFileSync(path.join(root, 'mobile/dist/index.html'), 'utf8') + '<!-- stale -->',
  );
  assert.throws(() => assertDistribution(root), /mobile 完整内容指纹/);
});

test('APK 载荷陈旧或缺失状态面板时被拒绝', () => {
  write('mobile/apk/wendao/index.html', '<html><head></head><body>stale</body></html>');
  assert.throws(() => assertDistribution(root), /apk 完整内容指纹/);
});

test('桌面缺少 CSP 不再被归一化为假绿', () => {
  write('desktop/app/index.html', '<html><head></head><body>same</body></html>');
  assert.throws(() => assertDistribution(root), /固定桌面 CSP/);
});

test('桌面任意或重复 CSP 均被拒绝', () => {
  const html =
    '<html><head><meta http-equiv="Content-Security-Policy" content="default-src *"></head></html>';
  write('desktop/app/index.html', html);
  assert.throws(() => assertDistribution(root), /固定桌面 CSP/);
  const fixed = withDesktopCsp('<html><head></head></html>');
  const csp = fixed.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
  write('desktop/app/index.html', fixed.replace('</head>', csp + '</head>'));
  assert.throws(() => assertDistribution(root), /固定桌面 CSP/);
});

test('用户端 package 版本分叉被拒绝', () => {
  write('apps/api/package.json', JSON.stringify({ version: '0.1.0' }));
  assert.throws(() => assertClientVersions(root), /apps\/api\/package.json=0.1.0/);
  assert.throws(() => assertDistribution(root), /用户端版本不一致/);
});

test('内容版本必须匹配 content package，而不是只比较四端', () => {
  write('packages/content/package.json', JSON.stringify({ version: '0.2.1' }));
  assert.throws(
    () => assertDistribution(root),
    /内容版本 0\.2\.0 ≠ packages[\\/]content[\\/]package\.json 0\.2\.1/,
  );
});

test('桌面归一化指纹与 sync-app 使用同一固定 CSP 变换', () => {
  const html = '<html><head></head><body></body></html>';
  assert.equal(withDesktopCsp(withDesktopCsp(html)), withDesktopCsp(html));
  assert.equal(
    fingerprintDistribution(path.join(root, 'desktop/app'), { desktop: true }),
    fingerprintDistribution(path.join(root, 'apps/web/dist')),
  );
});

test('ASAR buildId 与 web 不一致被明确拒绝', async () => {
  const file = path.join(root, '.asar-source/app/build-info.json');
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.buildId = 'e3ee1c4b1e44';
  fs.writeFileSync(file, JSON.stringify(info));
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  await asar.createPackage(path.join(root, '.asar-source'), archive);
  assert.throws(() => assertDistribution(root), /desktop-asar buildId e3ee1c4b1e44 ≠ web/);
});

test('ASAR 桌面壳源码陈旧被拒绝', async () => {
  write('.asar-source/main.js', '// stale main');
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  await asar.createPackage(path.join(root, '.asar-source'), archive);
  assert.throws(
    () => assertDistribution(root),
    /桌面壳文件 main\.js 与 desktop[\\/]main\.js 不一致/,
  );
});

test('ASAR 完整 app 载荷中的额外文件被拒绝', async () => {
  write('.asar-source/app/stale.txt', 'not in web');
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  await asar.createPackage(path.join(root, '.asar-source'), archive);
  assert.throws(() => assertDistribution(root), /desktop-asar 完整 app 载荷指纹/);
});

test('ASAR 缺少桌面壳文件被拒绝', async () => {
  fs.unlinkSync(path.join(root, '.asar-source/preload.js'));
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  await asar.createPackage(path.join(root, '.asar-source'), archive);
  assert.throws(() => assertDistribution(root), /缺少桌面壳文件 preload\.js/);
});

test('build-info 字段规则只在 check-distribution 里维护一份', () => {
  const info = {
    format: 'wendao-build',
    standalone: false,
    mode: 'directory',
    appVersion: '0.2.0',
    contentVersion: '0.2.0',
    buildId: '25da674da6bb',
    builtAt: '2026-11-29T12:05:07.590Z',
  };
  assert.equal(validateBuildInfo({ ...info }, 'build-info.json').mode, 'directory');
  assert.throws(
    () => validateBuildInfo({ ...info, format: 'other' }, 'build-info.json'),
    /不是 wendao-build 产物/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, standalone: true }, 'build-info.json'),
    /standalone 与 mode=directory 不一致/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, mode: 'flat' }, 'build-info.json'),
    /mode 必须是 directory\/portable/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, buildId: 'ABC' }, 'build-info.json'),
    /12 位小写十六进制/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, builtAt: '2026-11-29T12:05:07.590' }, 'build-info.json'),
    /带时区的 ISO 8601/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, builtAt: 'not a date' }, 'build-info.json'),
    /带时区的 ISO 8601/,
  );
  assert.throws(
    () => validateBuildInfo({ ...info, appVersion: undefined }, 'build-info.json'),
    /缺少有效字段 appVersion/,
  );
});

test('build-info CLI 输出与版本断言供 desktop/mobile 打包脚本共用', () => {
  assert.deepEqual(assertBuildInfoVersions(readBuildInfo(path.join(root, 'apps/web/dist')), root), {
    version: '0.2.0',
    contentVersion: '0.2.0',
  });
  const script = path.resolve(__dirname, '../check-distribution.cjs');
  const file = path.join(root, 'apps/web/dist/build-info.json');
  const ok = spawnSync(process.execPath, [script, '--build-info', file, '--project', root], {
    encoding: 'utf8',
  });
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.version, '0.2.0');
  assert.equal(parsed.contentVersion, '0.2.0');
  assert.equal(parsed.buildInfo, 'apps/web/dist/build-info.json');
  assert.equal(parsed.info.buildId, '25da674da6bb');

  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  info.format = 'stale-build';
  fs.writeFileSync(file, JSON.stringify(info));
  const bad = spawnSync(process.execPath, [script, '--build-info', file, '--project', root], {
    encoding: 'utf8',
  });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /build-info 校验失败：.*不是 wendao-build 产物/);
  assert.doesNotMatch(bad.stderr, /\bat .*\.cjs:\d+/);
});

test('build-info CLI 拒绝未知参数而不是静默忽略', () => {
  const script = path.resolve(__dirname, '../check-distribution.cjs');
  const result = spawnSync(process.execPath, [script, '--build-ino', 'x'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /不认识的参数 --build-ino/);
});

test('ASAR 桌面壳版本分叉被拒绝', async () => {
  write('.asar-source/package.json', JSON.stringify({ version: '0.1.0' }));
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  await asar.createPackage(path.join(root, '.asar-source'), archive);
  assert.throws(
    () => assertDistribution(root),
    /桌面壳文件 package\.json 与 desktop[\\/]package\.json 不一致/,
  );
});

test('CI 未打包 ASAR 时：默认拒绝，显式开关才跳过', () => {
  const archive = path.join(root, archiveRelative);
  fs.rmSync(archive, { force: true });
  assert.throws(() => assertDistribution(root), /缺少桌面 ASAR/);
  const result = assertDistribution(root, { allowMissingAsar: true });
  assert.ok(result.artifacts.length >= 5);
  assert.equal(
    result.artifacts.some((item) => item.name === 'desktop-asar'),
    false,
    '跳过时不得伪造 desktop-asar 条目',
  );
});
