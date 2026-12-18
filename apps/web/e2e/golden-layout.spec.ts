import { expect, test } from '@playwright/test';
import {
  actionCard,
  createCharacter,
  expectNoHorizontalOverflow,
  gameNav,
  prepareGuest,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('1366×768 首屏外壳高度 ≤ 130px、吸底目标条可折叠与右栏断点抽屉', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createCharacter(page);

  await expect(page.locator('.topbar')).toHaveCount(0);
  await expect(page.locator('.foot')).toHaveCount(0);

  const metrics = await page.evaluate(() => {
    const status = document.querySelector('.play-statusbar')?.getBoundingClientRect().height ?? 0;
    const topline = document.querySelector('.play-topline')?.getBoundingClientRect().height ?? 0;
    const center = document.querySelector('main.center-col')?.getBoundingClientRect().height ?? 0;
    return { shellHeight: status + topline, centerRatio: center / 768 };
  });
  expect(metrics.shellHeight).toBeLessThanOrEqual(130);
  expect(metrics.centerRatio).toBeGreaterThanOrEqual(0.78);

  const goalBar = page.getByTestId('goal-bar');
  await expect(goalBar).toBeVisible();
  const toggle = page.getByTestId('goal-bar-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  const railBtn = page.getByTestId('toggle-rail');
  await page.setViewportSize({ width: 1360, height: 800 });
  await expect(railBtn).toBeVisible();
  await railBtn.click();
  await expect(page.locator('.right-col.is-open')).toHaveCount(1);
  await expect(page.locator('.rail-backdrop')).toHaveCount(1);

  await page.setViewportSize({ width: 1361, height: 800 });
  await expect(railBtn).toBeHidden();
  await expect(page.locator('.right-col.is-open')).toHaveCount(0);
  await expect(page.locator('.rail-backdrop')).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(railBtn).toBeVisible();
  await railBtn.click();
  await expect(page.locator('.right-col.is-open')).toHaveCount(1);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(railBtn).toBeHidden();
  await expect(page.locator('.right-col.is-open')).toHaveCount(0);
  await expect(page.locator('.rail-backdrop')).toHaveCount(0);
  await expect(page.locator('.right-col')).toBeVisible();
});

test('暗色模式遍历 UI-1～UI-4 核心页面与战斗态无溢出无报错', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await createCharacter(page);
  await page.locator('button.top-theme-btn').click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  for (const tab of ['build', 'levels', 'craft', 'foundation', 'expansion'] as const) {
    await gameNav(page, tab);
    await expectNoHorizontalOverflow(page);
  }

  await gameNav(page, 'actions');
  await actionCard(page, 'start-combat').click();
  await expect(page.getByTestId('combat-log-strip')).toBeVisible();
  await expect(page.locator('.right-col')).toBeHidden();
  await expectNoHorizontalOverflow(page);

  expect(errors).toEqual([]);
});

test('390×844 移动端 UI-1～UI-4 关键页面无横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await createCharacter(page);

  await expect(page.getByTestId('goal-bar')).toBeVisible();
  const navRows = await page.evaluate(() => {
    const items = [...document.querySelectorAll('[data-testid="nav-main"] .wd-mainnav-item')];
    return {
      count: items.length,
      topOffsets: [...new Set(items.map((el) => Math.round(el.getBoundingClientRect().top)))],
    };
  });
  expect(navRows.count).toBe(6);
  expect(navRows.topOffsets).toHaveLength(1);

  for (const tab of ['build', 'levels', 'craft', 'foundation'] as const) {
    await gameNav(page, tab);
    await expectNoHorizontalOverflow(page);
  }
});
