#!/usr/bin/env node
/**
 * e2e 前置端口守卫（维护提速方案 T7）。
 *
 * 手动 dev server 占着 5173 时，Playwright 会静默复用「旧缓存页面」，
 * 结果是 41 条假红——排障成本远高于先探测一次端口。
 *
 *   node scripts/assert-port-free.mjs 5173
 *
 * 端口被占：打印可执行的下一步并退出 1，让失败发生在最便宜的位置。
 */
import { connect } from 'node:net';

const port = Number(process.argv[2] ?? 5173);

const socket = connect({ host: '127.0.0.1', port }, () => {
  console.error(
    `[e2e] 端口 ${port} 已被占用：很可能有手动 dev server 在跑。\n` +
      '  先停掉它，再跑 e2e；确实要复用这个 server 时设 E2E_REUSE=1。',
  );
  socket.destroy();
  process.exit(1);
});

socket.on('error', () => {
  // 连接失败 = 端口空闲，正是我们要的状态。
  socket.destroy();
  process.exit(0);
});

socket.setTimeout(2000, () => {
  socket.destroy();
  process.exit(0);
});
