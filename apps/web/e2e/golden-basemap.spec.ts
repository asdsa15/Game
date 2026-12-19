import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest } from './support';

/**
 * L3 据点节点图：我在此州 → 有哪几处 → 此处可做。
 *
 * 与舆图弹层分工：舆图管跨州移动，这里只管当前州的地点与动作。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 据点页显示当前州的节点图与「此处可做」', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'build');

  const map = page.getByTestId('base-node-map');
  await expect(map).toBeVisible();
  await expect(map.getByTestId('base-node-map-here')).toBeVisible();
  await expect(map.getByTestId('base-node-map-region')).not.toBeEmpty();

  // 创角州（青岳）至少有三处地点，且节点带机器键。
  // 节点是舆图上的绝对定位古印，按 testid 计数（li 包裹层本身无尺寸）。
  const pins = map.getByTestId('base-node-list').locator('[data-testid^="base-node-"]');
  await expect(pins.first()).toBeVisible();
  expect(await pins.count()).toBeGreaterThanOrEqual(3);
  await expect(map.getByTestId('base-node-qingyun_sect')).toBeVisible();

  // 「此处可做」至少给出一枚可点的动作 chip。
  const chips = map.getByTestId('base-node-actions');
  await expect(chips).toBeVisible();
  expect(await chips.locator('button').count()).toBeGreaterThan(0);
});

test('@smoke 据点节点图不提供迁州（迁州仍只走舆图）', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'build');

  const map = page.getByTestId('base-node-map');
  await expect(map).toBeVisible();
  await expect(map.getByTestId('map-travel')).toHaveCount(0);
  // 页面里只应挂一处节点图（重复挂载会导致同一条动作出现两次）。
  await expect(page.getByTestId('base-node-map')).toHaveCount(1);
});
