import { expect, test } from '@playwright/test';
import { actionCard, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

const VIEWPORTS = [
  { width: 1080, height: 720 },
  { width: 720, height: 900 },
  { width: 420, height: 844 },
];

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}×${viewport.height} 斗法：时钟/意图/行动栏/日志联动与退出演武`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seedGame(page, { body: 'sword', root: 'heaven', rootEls: ['metal'] });
    await page.goto('/play');
    await actionCard(page, 'start-combat').click();
    await expect(page.locator('.combat-shell')).toBeVisible();

    // 战术时钟三游标与敌方意图始终可达。
    await expect(page.getByTestId('combat-clock-bar')).toBeVisible();
    await expect(page.getByTestId('combat-clock-now')).toBeVisible();
    await expect(page.getByTestId('combat-clock-me')).toBeVisible();
    await expect(page.getByTestId('combat-clock-foe')).toBeVisible();
    const intent = page.locator('.intent-timeline li').first();
    await intent.scrollIntoViewIfNeeded();
    await expect(intent).toBeInViewport();
    await expect(intent).toContainText('下一拍');

    // 当前可操作项在窄档也要滚得到、点得动。
    const attack = page.locator('[data-test="action-base:attack"]');
    await attack.scrollIntoViewIfNeeded();
    await expect(attack).toBeInViewport();
    await expect(attack).toBeEnabled();
    const wait = page.getByTestId('combat-wait');
    await wait.scrollIntoViewIfNeeded();
    await expect(wait).toBeInViewport();

    // 出手产生战报；展开完整日志再收起，行动栏仍在原处。
    const defend = page.locator('[data-test="action-base:defend"]');
    await defend.scrollIntoViewIfNeeded();
    await defend.click();
    await expect(page.locator('.combat-log li').first()).toBeVisible();
    const toggle = page.getByTestId('combat-log-toggle');
    if ((await toggle.count()) > 0) {
      await toggle.click();
      await expect(page.getByTestId('combat-log-full')).toBeVisible();
      await toggle.click();
      await expect(page.getByTestId('combat-log-full')).toHaveCount(0);
    }
    await expect(attack).toHaveCount(1);

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${viewport.width}px 斗法不应横向溢出`,
    ).toBe(true);

    // 退出演武回到行事主界面。
    const exit = page.getByTestId('combat-exit-practice');
    await exit.scrollIntoViewIfNeeded();
    await exit.click();
    await expect(page.locator('.combat-shell')).toHaveCount(0);
    await expect(page.getByTestId('nav-main')).toBeVisible();
  });
}
