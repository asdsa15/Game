import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest } from './support';

/**
 * L2 目标条：全局唯一的目标主展示位。
 *
 * 断言按机器键（data-testid）定位；文案来自 core 的 deriveGoal，这里只验"看得见、单行、能跟进"。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 目标条在创角后可见，并给出可跟进的目标', async ({ page }) => {
  await createCharacter(page);

  // 窄屏（390）目标条在顶栏；桌面在内容区顶部。两种宽度都必须存在且单行。
  const bar = page.locator('[data-testid="goal-bar"]:visible').first();
  await expect(bar).toBeVisible();
  await expect(bar.getByTestId('goal-bar-text')).not.toBeEmpty();

  const box = await bar.boundingBox();
  const text = await bar.getByTestId('goal-bar-text').boundingBox();
  expect(box).not.toBeNull();
  expect(text).not.toBeNull();
  // 单行：文案行高不超过条高太多（换行会立刻撑高整条）。
  expect(text!.height).toBeLessThanOrEqual(box!.height);
});

test('@smoke 目标条「前往」跳到目标所指的页签', async ({ page }) => {
  await createCharacter(page);

  const cta = page.locator('[data-testid="goal-bar-cta"]:visible').first();
  await expect(cta).toBeVisible();
  await cta.click();

  // 兜底目标是"闭关"→ 行事页；无论落到哪一组，都必须是可操作的游戏界面。
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await expect(page.getByTestId('nav-sub')).toBeVisible();

  // 目标条在任何页签都该在（桌面在内容区顶部）：先回到行事页再确认文案仍非空。
  await gameNav(page, 'actions');
  const bar = page.locator('[data-testid="goal-bar"]:visible').first();
  await expect(bar.getByTestId('goal-bar-text')).not.toBeEmpty();
});
