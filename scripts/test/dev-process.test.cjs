'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('Windows 使用 taskkill 杀掉完整进程树', async () => {
  const { terminateTree } = await import('../dev.mjs');
  const calls = [];
  terminateTree(
    {
      pid: 4321,
      killed: false,
      kill() {
        throw new Error('不应只 kill 包装进程');
      },
    },
    'win32',
    (command, args, options) => calls.push({ command, args, options }),
  );
  assert.deepEqual(calls, [
    {
      command: 'taskkill',
      args: ['/PID', '4321', '/T', '/F'],
      options: { stdio: 'ignore', windowsHide: true },
    },
  ]);
});

test('非 Windows 保留普通终止且忽略无效 PID', async () => {
  const { terminateTree } = await import('../dev.mjs');
  let killed = 0;
  terminateTree(
    {
      pid: 4321,
      killed: false,
      kill() {
        killed += 1;
      },
    },
    'linux',
  );
  terminateTree({ pid: undefined }, 'linux');
  assert.equal(killed, 1);
});
