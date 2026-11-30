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
  await expect(encounter).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('390px 灵虫卡与天将地煞图鉴无横向溢出', async ({ page }) => {
  await seedGame(page, {
    domains: {
      spirits: {
        owned: {
          sp_01_green_wood: { count: 1, hunger: 2, refined: false, equipped: true, xp: 30 },
        },
        natalOwned: null,
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, '道藏').click();
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '灵虫' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, '仙途').click();
  await page
    .getByRole('navigation', { name: '进阶玩法分类' })
    .getByRole('button', { name: '神道' })
    .click();
  await expect(page.locator('.celestial-gallery img')).toHaveCount(22);
  await expectNoHorizontalOverflow(page);
});

test('390px 闭关提示与重开确认保持单层模态且无横向溢出', async ({ page }) => {
  await createCharacter(page);
  await page.getByLabel('年', { exact: true }).fill('100');
  await page.getByRole('button', { name: '闭关', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: '岁月流逝', exact: true });
  await expect(prompt).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await expectNoHorizontalOverflow(page);
  await prompt.getByRole('button', { name: '知道了', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('删除当前本地存档');
    await dialog.dismiss();
  });
  await page.getByRole('button', { name: '重开', exact: true }).click();
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
