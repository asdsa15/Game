'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../..');

test('CI Playwright 不复用已有 server', () => {
  const config = fs.readFileSync(path.join(root, 'apps/web/playwright.config.ts'), 'utf8');
  assert.match(config, /reuseExistingServer:\s*!process\.env\.CI/);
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
