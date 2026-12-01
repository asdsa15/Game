'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { copyTreeSync } = require('../copy-tree.cjs');

function snapshotTree(dir, prefix = '') {
  const out = {};
  for (const entry of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const key = prefix + entry.name;
    if (entry.isDirectory())
      Object.assign(out, snapshotTree(path.join(dir, entry.name), key + '/'));
    else out[key] = fs.readFileSync(path.join(dir, entry.name), 'utf8');
  }
  return out;
}

test('copyTreeSync 在中文源/中文目标路径下完整复制目录树', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-copytree-'));
  const src = path.join(base, '仙道为主', '产物 目录');
  const dst = path.join(base, '中文目标 目录');
  try {
    fs.mkdirSync(path.join(src, '内层目录'), { recursive: true });
    fs.writeFileSync(path.join(src, '入口.html'), '<html>正</html>');
    fs.writeFileSync(path.join(src, '内层目录', '脚 本.js'), 'console.log(1)');
    fs.writeFileSync(path.join(src, '内层目录', '数据.中文.json'), '{"名字":"青玄"}');
    fs.writeFileSync(path.join(src, '空目录占位.txt'), '');

    copyTreeSync(src, dst, { recursive: true, force: true });

    assert.deepEqual(snapshotTree(dst), {
      '入口.html': '<html>正</html>',
      '空目录占位.txt': '',
      '内层目录/脚 本.js': 'console.log(1)',
      '内层目录/数据.中文.json': '{"名字":"青玄"}',
    });
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('copyTreeSync 保留空目录结构', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-copytree-empty-'));
  try {
    const src = path.join(base, '源');
    fs.mkdirSync(path.join(src, '空巢', '更深'), { recursive: true });
    fs.writeFileSync(path.join(src, '只有一层.txt'), 'x');
    copyTreeSync(src, path.join(base, '目标'));
    assert.ok(fs.statSync(path.join(base, '目标', '空巢', '更深')).isDirectory());
    assert.equal(fs.readFileSync(path.join(base, '目标', '只有一层.txt'), 'utf8'), 'x');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('copyTreeSync 拒绝符号链接，force=false 不覆盖已有文件', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-copytree-guard-'));
  try {
    const src = path.join(base, '源');
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, 'a.txt'), '新');
    try {
      fs.symlinkSync(path.join(src, 'a.txt'), path.join(src, 'link.txt'), 'file');
      assert.throws(() => copyTreeSync(src, path.join(base, '目标')), /符号链接/);
    } catch (err) {
      if (err.code === 'EPERM' || err.code === 'ENOSYS') {
        console.log('（无符号链接权限，跳过符号链接断言）');
      } else {
        throw err;
      }
    }
    const dstFile = path.join(base, '已有.txt');
    fs.writeFileSync(dstFile, '旧');
    copyTreeSync(path.join(src, 'a.txt'), dstFile, { force: false });
    assert.equal(fs.readFileSync(dstFile, 'utf8'), '旧');
    copyTreeSync(path.join(src, 'a.txt'), dstFile, { force: true });
    assert.equal(fs.readFileSync(dstFile, 'utf8'), '新');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
