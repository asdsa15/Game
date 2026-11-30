'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

test('包体分析识别标准构建首屏壳、外部图片与预算', async () => {
  const { analyzeBuild } = await import('../analyze-standalone.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-bundle-'));
  try {
    fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div><script type="module" src="./assets/app.js"></script></body></html>',
    );
    fs.writeFileSync(
      path.join(root, 'build-info.json'),
      JSON.stringify({
        format: 'wendao-build',
        mode: 'directory',
        standalone: false,
        buildId: '123456789abc',
      }),
    );
    fs.writeFileSync(path.join(root, 'assets/app.js'), 'console.log("app");');
    fs.writeFileSync(path.join(root, 'assets/app.css'), 'body { color: #333; }');
    fs.writeFileSync(path.join(root, 'assets/scene.jpg'), Buffer.from([1, 2, 3, 4]));
    const result = await analyzeBuild(root);
    assert.equal(result.mode, 'directory');
    assert.equal(result.totals.externalImageCount, 1);
    assert.equal(result.totals.dataUriCount, 0);
    assert.deepEqual(result.shell.files.sort(), ['assets/app.css', 'assets/app.js', 'index.html']);
    assert.equal(result.ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
