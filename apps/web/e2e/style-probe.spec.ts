import { test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';
import { mkdirSync } from 'node:fs';

const OUT = '../../test-results/style-probe';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
  await seedGame(page, { place: 'qingyue' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/play');
});

/**
 * P1 视觉验收探针：据点舆图 + 道基抽屉 + 坊市/福地，亮/暗双主题。
 *
 * 这是**截图工具**，不参与 CI 回归（文件名不匹配 playwright 的 golden-*.spec.ts 匹配规则，
 * 需手动运行）：npx playwright test --project=chromium e2e/style-probe.spec.ts
 */
test('P1 视觉验收：亮/暗双主题', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });

  const shots = async (name: string, tab: Parameters<typeof gameNav>[1]) => {
    await gameNav(page, tab);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  };

  await shots('p1-build-light', 'build');
  await shots('p1-market-light', 'craft');
  await shots('p1-cave-light', 'cave');

  // 暗色主题：同一批页面重拍。
  await page.getByRole('button', { name: '切换到暗色模式' }).click();
  await page.waitForTimeout(400);
  await shots('p1-build-dark', 'build');
  await shots('p1-market-dark', 'craft');
  await shots('p1-cave-dark', 'cave');

  // 道基抽屉（体质/灵根展开）——亮色。
  await page.getByRole('button', { name: '切换到日间模式' }).click();
  await gameNav(page, 'foundation');
  await page.getByTestId('person-body-toggle').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/p1-body-drawer.png` });
});
