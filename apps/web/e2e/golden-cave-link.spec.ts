import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';

/**
 * A1 福地错链回归：行事灵脉按钮与道况「查看福地」都应落到 play/base/cave，
 * 真正的道藏页（play/aperture/expansion）仍可独立到达。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
  await seedGame(page, {
    place: 'qingyue',
    domains: { cave: { disaster: { warned: true, dueYear: 390, activeId: '' } } },
  });
});

test('行事灵脉按钮与道况查看福地落到福地页，道藏独立可达', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();

  await page.getByTestId('sanctuary-cave').click();
  await expect(page.getByTestId('nav-sub-cave')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('nav-main-base')).toHaveAttribute('aria-current', 'page');

  await page.getByTestId('nav-main-aperture').click();
  await page.getByTestId('nav-sub-expansion').click();
  await expect(page.getByTestId('nav-sub-expansion')).toHaveAttribute('aria-pressed', 'true');

  await gameNav(page, 'actions');
  await page.getByTestId('toggle-rail').click();
  await expect(page.getByTestId('rail-cave')).toBeVisible();
  await page.getByTestId('rail-cave').click();
  await expect(page.getByTestId('nav-sub-cave')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('nav-main-base')).toHaveAttribute('aria-current', 'page');
});
