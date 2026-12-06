import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest } from './support';

/**
 * 世界舆图（方案 B · B2 / F4）。
 *
 * 只断言机器键：五州节点、当前州详情、地点入口、路线条目。
 * 文案随时会改，所以不拿可见文字做定位（AGENTS.md 六、）。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 行事页可打开世界舆图并切换州查看地点与路线', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'actions');
  await page.getByTestId('link-world-map').click();

  const dialog = page.getByTestId('dialog-map');
  await expect(dialog).toBeVisible();

  // 五州都在图上，且默认落在创角州（青岳）。
  for (const id of ['qingyue', 'nanyue', 'xisha', 'beiyuan', 'zhongzhou']) {
    await expect(dialog.getByTestId(`map-node-${id}`)).toBeVisible();
  }
  await expect(dialog.getByTestId('map-region-qingyue')).toBeVisible();
  await expect(dialog.getByTestId('map-place-qingyun_sect')).toBeVisible();
  await expect(dialog.getByTestId('map-route-road_qingyun_tianji')).toBeVisible();
  // 已在此州：迁州键禁用，不能自己迁自己。
  await expect(dialog.getByTestId('map-travel')).toBeDisabled();

  // 切到中州：详情与地点卡随之更换，迁州键可用。
  await dialog.getByTestId('map-node-zhongzhou').click();
  await expect(dialog.getByTestId('map-region-zhongzhou')).toBeVisible();
  await expect(dialog.getByTestId('map-place-tianque_city')).toBeVisible();
  await expect(dialog.getByTestId('map-travel')).toBeEnabled();

  // 地点动作入口按「地点-动作」机器键定位（这里是天阙城入市）。
  await expect(dialog.getByTestId('map-act-tianque_city-market')).toBeVisible();

  await dialog.getByTestId('modal-close').click();
  await expect(dialog).toBeHidden();
});
