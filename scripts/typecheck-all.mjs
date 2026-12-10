#!/usr/bin/env node
/**
 * 全仓 typecheck 并发调度（Arch-1 · A4-1）。
 *
 *   npm run typecheck          # 6 个 workspace 并发跑 tsc / vue-tsc
 *   npm run typecheck -- --dry-run
 *
 * 为什么可以完全并发：六个包的 tsconfig 都用 `paths` 直接映射到彼此 **源码**
 * （`@wendao/core` → `packages/core/src/index.ts`），没有任何一个包在 typecheck 阶段
 * 依赖别的包的 `dist`。原先串行 `&&` 只是历史写法，白白把 6 段耗时加在一起。
 *
 * 退出码：0 全绿；1 有包失败。
 */
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPool, runCaptured } from './lib/concurrent.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const DRY_RUN = process.argv.includes('--dry-run');

/**
 * 顺序即打印顺序。contracts 排第一只是可读性——它不是别人的构建前置，
 * 六个包在类型层面互为源码依赖，没有先后。
 */
const PACKAGES = [
  { dir: 'packages/contracts', label: '@wendao/contracts' },
  { dir: 'packages/content', label: '@wendao/content' },
  { dir: 'packages/core', label: '@wendao/core' },
  { dir: 'packages/sim', label: '@wendao/sim' },
  { dir: 'apps/api', label: '@wendao/api' },
  { dir: 'apps/web', label: '@wendao/web' },
];

/** 并发度：包数，但不超过 CPU 核数——核少时压满只会互相抢。 */
function concurrency() {
  return Math.max(1, Math.min(PACKAGES.length, cpus().length));
}

async function main() {
  if (DRY_RUN) {
    for (const pkg of PACKAGES) console.log(`${NPM} -w ${pkg.label} run typecheck`);
    return 0;
  }

  const started = Date.now();
  console.log(`[typecheck] 并发跑 ${PACKAGES.length} 个 workspace…`);
  const results = await runPool(
    PACKAGES.map(
      (pkg) => () => runCaptured(NPM, ['-w', pkg.label, 'run', 'typecheck'], { cwd: ROOT }),
    ),
    { limit: concurrency() },
  );

  const failures = [];
  results.forEach((result, index) => {
    const pkg = PACKAGES[index];
    const seconds = (result.ms / 1000).toFixed(1);
    if (result.ok) {
      console.log(`  ✓ ${pkg.label} · ${seconds}s`);
      return;
    }
    failures.push(pkg.label);
    console.log(`  ✗ ${pkg.label} · ${seconds}s`);
    const text = result.output.trim();
    if (text) console.log(text.replace(/^/gm, '    '));
  });

  const total = ((Date.now() - started) / 1000).toFixed(1);
  if (failures.length) {
    console.error(`\n[typecheck] 失败：${failures.join('、')} · 合计 ${total}s`);
    return 1;
  }
  console.log(`\n[typecheck] 全部通过 · 合计 ${total}s`);
  return 0;
}

process.exit(await main());
