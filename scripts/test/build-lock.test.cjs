'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { acquireBuildLock } = require('../build-lock.cjs');

let root;
let lock;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-build-lock-'));
  lock = path.join(root, 'dist.lock');
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('构建锁互斥，释放后可重新取得', async () => {
  const release = await acquireBuildLock(lock);
  await assert.rejects(acquireBuildLock(lock, { timeoutMs: 80, retryMs: 10 }), /等待构建锁超时/);
  await release();
  const second = await acquireBuildLock(lock, { timeoutMs: 100, retryMs: 10 });
  await second();
  assert.equal(fs.existsSync(lock), false);
});

test('超过保护窗口的损坏锁可恢复', async () => {
  fs.writeFileSync(lock, '');
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(lock, old, old);
  const release = await acquireBuildLock(lock, { timeoutMs: 100, retryMs: 10 });
  await release();
  assert.equal(fs.existsSync(lock), false);
});

test('进程退出留下的锁可恢复且释放不会误删新锁', async () => {
  fs.writeFileSync(lock, JSON.stringify({ pid: 2_147_483_647, token: 'dead' }));
  const release = await acquireBuildLock(lock, { timeoutMs: 100, retryMs: 10 });
  const current = JSON.parse(fs.readFileSync(lock, 'utf8'));
  assert.notEqual(current.token, 'dead');
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'new-owner' }));
  await release();
  assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).token, 'new-owner');
  fs.unlinkSync(lock);
});
