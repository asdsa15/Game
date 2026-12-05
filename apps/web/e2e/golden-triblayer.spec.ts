import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

/**
 * F20 劫层：同一次天劫里的第几层。
 *
 * 劫层与天劫结算的关系是**叠加**：TRIBULATION 仍决定考验与失败代价，
 * 这里只多显示"第几层、加多少码"。所以断言只看层信息，不重复验天劫判定。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke 已备劫时破境面板显示劫层进度', async ({ page }) => {
  await seedGame(page, {
    place: 'qingyue',
    xRealm: 1,
    xStage: 3,
    xiuwei: 400,
    trib: { id: 'lei', name: '三问雷', test: '道心', line: '雷不问你修为，只问你怕不怕。' },
  });
  await page.goto('/play');
  await gameNav(page, 'actions');

  await page.getByTestId('open-break').click();
  const dialog = page.getByRole('dialog', { name: '破境准备' });
  const layer = dialog.getByTestId('trib-layer');
  await expect(layer).toBeVisible();
  await expect(layer).toContainText('第 1 / 3 层');
});

test('@smoke 破境次数推进劫层，第三次停在最高层', async ({ page }) => {
  await seedGame(page, {
    place: 'qingyue',
    xRealm: 1,
    xStage: 3,
    xiuwei: 400,
    trib: { id: 'lei', name: '三问雷', test: '道心', line: '雷不问你修为，只问你怕不怕。' },
    domains: { meta: { tally: { breakCount: 2 } } },
  });
  await page.goto('/play');
  await gameNav(page, 'actions');

  await page.getByTestId('open-break').click();
  const layer = page.getByRole('dialog', { name: '破境准备' }).getByTestId('trib-layer');
  await expect(layer).toContainText('第 3 / 3 层');
  await expect(layer).toContainText('绝劫');
});
