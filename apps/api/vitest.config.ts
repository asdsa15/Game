import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // 与 typecheck 的 tsconfig paths 对齐：API 单测跑源码，避免读到旧的 dist。
      '@wendao/core': fileURLToPath(new URL('../../packages/core/src/index.ts', import.meta.url)),
      '@wendao/contracts': fileURLToPath(
        new URL('../../packages/contracts/src/index.ts', import.meta.url),
      ),
      '@wendao/content': fileURLToPath(
        new URL('../../packages/content/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
