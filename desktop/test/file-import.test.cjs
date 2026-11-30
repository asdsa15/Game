'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { readTextFileLimited } = require('../file-import.js');

let root;

beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-import-')); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('空文件、边界内与恰好上限的异步导入均被接受', async () => {
  const file = path.join(root, 'save.json');
  fs.writeFileSync(file, '');
  assert.equal(await readTextFileLimited(file, 8), '');
  fs.writeFileSync(file, '12345678');
  assert.equal(await readTextFileLimited(file, 8), '12345678');
});

test('超过上限的文件在读取前被拒绝且不分配完整文件', async () => {
  const file = path.join(root, 'large.json');
  fs.writeFileSync(file, Buffer.alloc(1024, 1));
  await assert.rejects(readTextFileLimited(file, 8), /不能超过 8 字节/);
});

test('目录和无效上限被拒绝', async () => {
  await assert.rejects(readTextFileLimited(root, 8), /不是普通文件/);
  await assert.rejects(readTextFileLimited(path.join(root, 'missing'), 8), /ENOENT/);
  await assert.rejects(readTextFileLimited(root, -1), /大小上限无效/);
});
