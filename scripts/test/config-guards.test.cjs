'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../..');

test('Playwright 端口守卫：默认不复用已有 server', () => {
  const config = fs.readFileSync(path.join(root, 'apps/web/playwright.config.ts'), 'utf8');
  // 维护提速方案 T7：本地也默认 false，手动 dev server 占用 5173 时先报错而不是静默复用旧页面。
  assert.match(config, /reuseExistingServer:\s*process\.env\.E2E_REUSE === '1'/);
  assert.match(config, /assert-port-free\.mjs 5173/);
  assert.equal(fs.existsSync(path.join(root, 'scripts/assert-port-free.mjs')), true);
  assert.doesNotMatch(config, /reuseExistingServer:\s*!process\.env\.CI/);
});

test('lint 与 format:check 覆盖 apps', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.lint, /\bapps\b/);
  assert.match(pkg.scripts['format:check'], /\bapps\b/);
});

test('旧 mobile Service Worker 模板已删除且现构建不再引用', () => {
  assert.equal(fs.existsSync(path.join(root, 'mobile/sw.js')), false);
  const build = fs.readFileSync(path.join(root, 'mobile/build.py'), 'utf8');
  assert.doesNotMatch(build, /mobile[/\\]sw\.js/);
});

test('标准与便携构建使用不同包体策略', () => {
  const shared = fs.readFileSync(path.join(root, 'apps/web/vite.shared.ts'), 'utf8');
  const standard = fs.readFileSync(path.join(root, 'apps/web/vite.config.ts'), 'utf8');
  const portable = fs.readFileSync(path.join(root, 'apps/web/vite.portable.config.ts'), 'utf8');
  assert.match(
    shared,
    /assetsInlineLimit:\s*shape\.portable\s*\?\s*100\s*\*\s*1024\s*\*\s*1024\s*:\s*4\s*\*\s*1024/,
  );
  assert.match(shared, /codeSplitting:\s*!shape\.portable/);
  assert.match(standard, /portable:\s*false/);
  assert.match(portable, /portable:\s*true/);
});

test('包体分析与便携构建脚本已接入 npm scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.doesNotMatch(pkg.scripts.build, /build:portable/);
  assert.match(pkg.scripts['build:release'], /build:portable/);
  assert.ok(pkg.scripts['build:portable']);
  assert.match(pkg.scripts['check:bundle'], /analyze-standalone\.mjs/);
  assert.equal(fs.existsSync(path.join(root, 'scripts/analyze-standalone.mjs')), true);
});
