import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5173';
const webRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  testDir: './e2e',
  // 产物统一落仓库根 test-results/（已 ignore）：不再落进 e2e/ 源码目录。
  outputDir: '../../test-results/e2e',
  fullyParallel: true,
  // 页面初始化会拉取内容快照并加载多张场景图；本机双 worker 曾因资源竞争超时。
  // 单 worker 全量约 35 秒，稳定优先于并行度。
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1280, height: 900 },
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    // 先探测端口：手动 dev server 占用 5173 会让 Playwright 静默复用旧页面，制造假红。
    // 确实要复用本地 server 时显式设 E2E_REUSE=1（维护提速方案 T7）。
    command: 'node ../../scripts/assert-port-free.mjs 5173 && npm run dev',
    cwd: webRoot,
    url: baseURL,
    // stdout 必须接管（默认 ignore）：dev 前置的 core tsc 构建把诊断写 stdout，
    // 丢弃后 CI 只剩 npm 摘要，windows runner 上的 webServer 失败没法定位（2026-12-06 visual 红的教训）。
    stdout: 'pipe',
    reuseExistingServer: process.env.E2E_REUSE === '1',
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      testMatch: '**/golden-*.spec.ts',
    },
    {
      name: 'visual-chromium',
      testMatch: '**/visual.spec.ts',
      use: {
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 1,
      },
    },
    {
      name: 'mobile-chromium',
      testMatch: '**/mobile.spec.ts',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'portable-chromium',
      testMatch: '**/portable.spec.ts',
    },
    {
      // 视觉验收探针：只截图不断言，**不进 CI**（CI 只跑 chromium/mobile-chromium）。
      // 手动跑：npx playwright test --project=style-probe
      name: 'style-probe',
      testMatch: '**/style-probe.spec.ts',
    },
  ],
});
