/**
 * 开发态源码别名（维护提速方案 T3）。
 *
 * 各包 `exports` 指向 `dist`，Node 直接跑 `src` 时会解析到上次构建的产物——
 * 改了内核却看不到效果，或者更糟：测试比的是旧内核。
 * 这里用 Node 22 的同步 `registerHooks` 把三个共享包指回源码，只影响显式加载本模块的进程：
 *   - `apps/api` 的 dev（`--import ../../scripts/source-alias.mjs`）
 *   - `scripts/check-golden-consistency.mjs`
 *
 * 生产启动（`npm run api`）不加载本模块，仍走 dist，口径不变。
 */
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const SOURCE_ALIAS = {
  '@wendao/core': join(ROOT, 'packages/core/src/index.ts'),
  '@wendao/content': join(ROOT, 'packages/content/src/index.ts'),
  '@wendao/contracts': join(ROOT, 'packages/contracts/src/index.ts'),
  '@wendao/sim': join(ROOT, 'packages/sim/src/index.ts'),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = SOURCE_ALIAS[specifier];
    if (target) return { url: pathToFileURL(target).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
