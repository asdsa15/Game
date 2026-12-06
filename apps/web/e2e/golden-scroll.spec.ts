import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';

/**
 * S40/S42：四个带内滚的页签必须能滚到底，且不产生横向溢出。
 * 只验滚动可达性，不依赖页面文案（T4：交互定位一律 testid）。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
  await seedGame(page, { place: 'qingyue' });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
});

for (const tab of ['build', 'craft', 'relations', 'ledger'] as const) {
  test(`页签 ${tab} 可滚到底且无横向溢出`, async ({ page }) => {
    await gameNav(page, tab);
    const pageEl = page.locator('.tab-page').first();
    await expect(pageEl).toBeVisible();

    const metrics = await pageEl.evaluate((el) => ({
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    await pageEl.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect
      .poll(() => pageEl.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2))
      .toBe(true);

    const last = pageEl.locator(':scope > *').last();
    await expect(last).toBeVisible();
    const lastBox = await last.boundingBox();
    const pageBox = await pageEl.boundingBox();
    expect(lastBox).not.toBeNull();
    expect(pageBox).not.toBeNull();
    if (lastBox && pageBox) {
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(pageBox.y + pageBox.height + 2);
    }
  });
}
