'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const template = fs.readFileSync(path.join(__dirname, '../../apps/web/public/sw.js'), 'utf8');

function harness(addAll) {
  const handlers = new Map();
  const calls = { deleted: [], skipped: 0, warnings: 0 };
  const cache = { addAll };
  const self = {
    registration: { scope: 'http://localhost/game/' },
    location: { origin: 'http://localhost' },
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
    .replace('__PRECACHE_ASSETS__', JSON.stringify(['./index.html']));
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
