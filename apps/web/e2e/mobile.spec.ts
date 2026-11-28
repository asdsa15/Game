import { expect, test } from '@playwright/test';
import {
  actionCard,
  createCharacter,
  expectNoHorizontalOverflow,
  gameNav,
  prepareGuest,
  seedGame,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('390×844 移动端创角、面板与弹窗无横向溢出', async ({ page }) => {
  expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
  await createCharacter(page, { beforeSubmit: () => expectNoHorizontalOverflow(page) });
  await expectNoHorizontalOverflow(page);

  for (const label of ['行事', '百工', '仙途', '纪事', '账目', '道基', '秘境']) {
    await gameNav(page, label).click();
    await expectNoHorizontalOverflow(page);
  }

  await gameNav(page, '行事').click();
  await actionCard(page, '破境准备').click();
  const dialog = page.getByRole('dialog', { name: '破境准备', exact: true });
  await expect(dialog).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await dialog.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test('390px 核心法宝与传道横幅弹窗无横向溢出', async ({ page }) => {
  await seedGame(page, {
    arts: ['jiuzhuan', 'taiyinBao', 'wanlingfan'],
    equipped: { atk: 'jiuzhuan' },
    pendingTx: 'tx_tian2',
  });
  await page.goto('/play');
  await expectNoHorizontalOverflow(page);

  await actionCard(page, '行囊装备').click();
  const bag = page.getByRole('dialog', { name: '行囊与装备', exact: true });
  await expect(bag.locator('.artifact-card img')).toHaveCount(3);
  await expectNoHorizontalOverflow(page);
  await bag.getByRole('button', { name: '关闭弹窗', exact: true }).click();

  await actionCard(page, '奇遇事件').click();
  const encounter = page.getByRole('dialog', { name: '奇遇与事件', exact: true });
  await expect(encounter.locator('.transmission-art img')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
