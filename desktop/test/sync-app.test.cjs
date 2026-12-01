'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { fingerprintDistribution } = require('../../scripts/check-distribution.cjs');
const { syncApp } = require('../scripts/sync-app.js');

let root;
let source;
let destination;
let project;
let desktopRoot;

function write(relative, data) {
  const file = path.join(project, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-sync-app-'));
  project = path.join(root, 'project');
  desktopRoot = path.join(project, 'desktop');
  source = path.join(project, 'apps/web/dist-portable');
  destination = path.join(desktopRoot, 'app');
  for (const relative of [
    'package.json',
    'apps/web/package.json',
    'apps/api/package.json',
    'desktop/package.json',
    'packages/content/package.json',
  ]) {
    write(path.join(relative), JSON.stringify({ version: '0.2.0' }));
  }
  const info = {
    format: 'wendao-build', standalone: true, mode: 'portable', appVersion: '0.2.0',
    contentVersion: '0.2.0', buildId: '25da674da6bb', builtAt: '2026-11-29T12:00:00.000Z',
  };
  write('apps/web/dist-portable/index.html', '<html><head></head><body>new</body></html>');
  write('apps/web/dist-portable/build-info.json', JSON.stringify(info));
  write('apps/web/dist-portable/sw.js', "const CACHE = 'wendao-web-25da674da6bb';");
  write('apps/web/dist-portable/icons/icon-192.png', Buffer.from([1, 2, 3]));
  write('desktop/app/old.txt', 'keep until commit');
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function options(extra = {}) {
  return { source, destination, project, desktopRoot, ...extra };
}

test('staging 完整替换旧目录并只注入唯一固定 CSP', () => {
  const result = syncApp(options());
  assert.equal(result.files, 4);
  assert.equal(fs.existsSync(path.join(destination, 'old.txt')), false);
  const html = fs.readFileSync(path.join(destination, 'index.html'), 'utf8');
  assert.equal((html.match(/Content-Security-Policy/g) || []).length, 1);
  assert.equal(
    fingerprintDistribution(destination, { desktop: true }),
    fingerprintDistribution(source),
  );
  assert.deepEqual(fs.readdirSync(desktopRoot).filter((name) => name.startsWith('.app.')), []);
});

test('中文项目路径下也能完整同步（cpSync 非 ASCII 崩溃回归锁）', () => {
  const cnProject = path.join(root, '仙道为主 开发板');
  const mirror = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const from = path.join(dir, entry.name);
      const to = path.join(cnProject, path.relative(project, from));
      if (entry.isDirectory()) {
        fs.mkdirSync(to, { recursive: true });
        mirror(from);
      } else {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
      }
    }
  };
  mirror(project);
  const result = syncApp({
    source: path.join(cnProject, 'apps/web/dist-portable'),
    destination: path.join(cnProject, 'desktop/app'),
    project: cnProject,
    desktopRoot: path.join(cnProject, 'desktop'),
  });
  assert.equal(result.files, 4);
  assert.equal(fs.existsSync(path.join(cnProject, 'desktop/app/old.txt')), false);
  assert.equal(
    fingerprintDistribution(path.join(cnProject, 'desktop/app'), { desktop: true }),
    fingerprintDistribution(path.join(cnProject, 'apps/web/dist-portable')),
  );
});

test('复制失败时保留旧目录并清理 staging', () => {
  assert.throws(() => syncApp(options({ cpSync() { throw new Error('copy failed'); } })), /copy failed/);
  assert.equal(fs.readFileSync(path.join(destination, 'old.txt'), 'utf8'), 'keep until commit');
  assert.equal(fs.existsSync(path.join(destination, 'index.html')), false);
  assert.deepEqual(fs.readdirSync(desktopRoot).filter((name) => name.startsWith('.app.')), []);
});

test('提交替换失败时从同级备份回滚旧目录', () => {
  const renameSync = (from, to) => {
    if (from.includes('.app.staging-') && to === destination) throw new Error('replace failed');
    fs.renameSync(from, to);
  };
  assert.throws(() => syncApp(options({ renameSync })), /replace failed/);
  assert.equal(fs.readFileSync(path.join(destination, 'old.txt'), 'utf8'), 'keep until commit');
  assert.equal(fs.existsSync(path.join(destination, 'index.html')), false);
  assert.deepEqual(fs.readdirSync(desktopRoot).filter((name) => name.startsWith('.app.')), []);
});

test('CSP 注入或指纹校验失败时旧目录不变', () => {
  write('apps/web/dist-portable/index.html', '<html><head><meta http-equiv="Content-Security-Policy" content="default-src *"></head></html>');
  assert.throws(() => syncApp(options()), /非固定或重复的桌面 CSP/);
  assert.equal(fs.readFileSync(path.join(destination, 'old.txt'), 'utf8'), 'keep until commit');
});
