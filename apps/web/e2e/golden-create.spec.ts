import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, statusValue, prepareGuest } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 游客从登录页直接创角并进入主界面', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByTestId('auth-guest-start')).toBeVisible();
  await page.getByTestId('auth-guest-start').click();

  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('create-name')).toBeVisible();
  await expect(page.locator('.create-scene img')).toBeVisible();
  // R2：创角改为三张投胎帖（随机池），不再是五行灵根卡片。
  await expect(page.getByTestId('create-pool-0')).toBeVisible();
  await expect(page.getByTestId('create-pool-1')).toBeVisible();
  await expect(page.getByTestId('create-pool-2')).toBeVisible();
  await page.getByTestId('create-name').fill('游客青玄');
  await page.getByTestId('create-submit').click();

  await expect(page.getByTestId('nav-main')).toBeVisible();
  await expect(page.getByTestId('nav-main').getByRole('button')).toHaveCount(6);
  await expect(statusValue(page, 'stones')).toHaveText('200');
});

test('@copy 创角页保留文案', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await page.getByTestId('auth-guest-start').click();
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  await page.getByTestId('create-name').fill('游客青玄');
  await page.getByTestId('create-submit').click();
  await expect(page.getByRole('heading', { name: '游客青玄', exact: true })).toBeVisible();
  // A3 行事页改「左画右卷」后主标题为「修炼」，行事仍在子页签中。
  await expect(page.getByRole('heading', { name: '修炼', exact: true })).toBeVisible();
  await expect(page.getByTestId('nav-sub')).toContainText('行事');
});

test('女道者可创角并加载胎息境界立绘', async ({ page }) => {
  await createCharacter(page, { name: '青霓', gender: '女' });
  await gameNav(page, 'foundation');
  // P5 收尾：圆形徽记已删，立绘终态在人物名片左位（规格书 §6.5）。
  const art = page.locator('.person-portrait img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

test('六种尺寸下主要页面无横向溢出或脚本异常', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await createCharacter(page);
  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 496, height: 915 },
  ]) {
    await page.setViewportSize(viewport);
    for (const tab of [
      'build',
      'timed',
      'relations',
      'companions',
      'ruin',
      'auction',
      'family',
      'spirits',
    ] as const) {
      const started = Date.now();
      await gameNav(page, tab);
      await expect(page.locator('main.center-col')).toBeVisible();
      expect(Date.now() - started, `${viewport.width}px ${tab} 交互响应`).toBeLessThan(1500);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${viewport.width}px ${tab} 不应横向溢出`,
      ).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});
