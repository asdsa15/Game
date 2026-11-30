'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const template = fs.readFileSync(path.join(__dirname, '../../apps/web/public/sw.js'), 'utf8');

function harness(addAll, runtimeAssets = []) {
  const handlers = new Map();
  const calls = { deleted: [], skipped: 0, warnings: 0, messages: [] };
  const cache = { addAll };
  const client = {
    postMessage(message) {
      calls.messages.push(message);
    },
  };
  const self = {
    registration: { scope: 'http://localhost/game/' },
    location: { origin: 'http://localhost' },
    clients: { get: async () => client },
    addEventListener(name, handler) {
      handlers.set(name, handler);
    },
    skipWaiting() {
      calls.skipped += 1;
    },
  };
  const context = {
    self,
    caches: {
      open: async () => cache,
      delete: async (name) => {
        calls.deleted.push(name);
        return true;
      },
    },
    URL,
    Response,
    console: {
      warn() {
        calls.warnings += 1;
      },
    },
  };
  const source = template
    .replace('__BUILD_ID__', 'test-build')
    .replace('__PRECACHE_ASSETS__', JSON.stringify(['./index.html']))
    .replace('__RUNTIME_ASSETS__', JSON.stringify(runtimeAssets));
  vm.runInNewContext(source, context);
  return { handlers, calls };
}

test('预缓存失败时清理半成品缓存并继续启用 SW', async () => {
  const { handlers, calls } = harness(async () => {
    throw new Error('missing icon');
  });
  let settled = false;
  handlers.get('install')({
    waitUntil(promise) {
      promise.then(() => {
        settled = true;
      });
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, true);
  assert.equal(calls.skipped, 1);
  assert.deepEqual(calls.deleted, ['wendao-web-test-build']);
  assert.equal(calls.warnings, 1);
});

test('预缓存成功时正常启用且不误删缓存', async () => {
  const { handlers, calls } = harness(async () => undefined);
  let promise;
  handlers.get('install')({
    waitUntil(value) {
      promise = value;
    },
  });
  await promise;
  assert.equal(calls.skipped, 1);
  assert.deepEqual(calls.deleted, []);
});

test('CACHE_ALL 分批缓存运行期资源并回报进度', async () => {
  const batches = [];
  const { handlers, calls } = harness(
    async (assets) => {
      batches.push(assets);
    },
    ['./assets/a.jpg', './assets/b.jpg', './assets/c.jpg'],
  );
  let promise;
  handlers.get('message')({
    data: { type: 'CACHE_ALL' },
    clientId: 'client-1',
    waitUntil(value) {
      promise = value;
    },
  });
  await promise;
  assert.deepEqual(JSON.parse(JSON.stringify(batches)), [
    ['./assets/a.jpg', './assets/b.jpg', './assets/c.jpg'],
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.messages.at(-1))), {
    type: 'CACHE_ALL_DONE',
    cached: 3,
    total: 3,
  });
});
