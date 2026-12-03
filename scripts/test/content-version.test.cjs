'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { copyTreeSync } = require('../copy-tree.cjs');

const contentRoot = path.resolve(__dirname, '../../packages/content');

test('秘境生成器从 content package 动态读取版本', { timeout: 30_000 }, () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-content-version-'));
  try {
    const content = path.join(fixture, 'packages/content');
    const script = path.join(content, 'scripts/generate-dungeons.mjs');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.mkdirSync(path.join(content, 'src'), { recursive: true });
    fs.copyFileSync(path.join(contentRoot, 'scripts/generate-dungeons.mjs'), script);
    copyTreeSync(path.join(contentRoot, 'tables'), path.join(content, 'tables'), {
      recursive: true,
    });
    fs.writeFileSync(path.join(content, 'package.json'), JSON.stringify({ version: '9.8.7' }));
    const generated = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    assert.equal(generated.status, 0, generated.stderr);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(content, 'tables/dungeon-manifest.json'), 'utf8'),
    );
    assert.equal(manifest.contentVersion, '9.8.7');
    const checked = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});
