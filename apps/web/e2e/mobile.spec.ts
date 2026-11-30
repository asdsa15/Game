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

test('390px 称号徽章、福地横幅与神通图标无横向溢出', async ({ page }) => {
  await seedGame(page, {
    skillsEquip: ['zhiquan'],
    mp: 100,
    domains: { cave: { grade: 2 } },
  });
  await page.goto('/play');
  await gameNav(page, '道藏').click();
  await expect(page.locator('.pb-card img')).toHaveCount(16);
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '福地' })
    .click();
  await expect(page.locator('.pb-page > .plan-b-art img')).toHaveCount(1);
  await expect(page.locator('.pb-art-gallery img')).toHaveCount(2);
  await expect(page.locator('.pb-card img')).toHaveCount(17);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, '行事').click();
  await actionCard(page, '主动斗法').click();
  await expect(page.locator('.combat-action.has-art img')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
});

test('390px 图腾、成就与连招图片无横向溢出', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, '道藏').click();
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '图腾' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(11);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, '仙途').click();
  await page
    .getByRole('navigation', { name: '进阶玩法分类' })
    .getByRole('button', { name: '元系统' })
    .click();
  await expect(page.locator('.ap-card img').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await gameNav(page, '构筑').click();
  await expect(page.locator('.bp-combo-grid img')).toHaveCount(8);
  await expectNoHorizontalOverflow(page);
});

test('390px 灵虫连招与炼炉动画无横向溢出', async ({ page }) => {
  const combos = (await import('@wendao/content')).CONTENT.SPIRIT_COMBOS as Array<{
    members: string[];
  }>;
  await seedGame(page, {
    domains: {
      spirits: {
        owned: Object.fromEntries(
          combos[0]!.members.map((id) => [
            id,
            { count: 1, hunger: 0, refined: false, equipped: true, xp: 0 },
          ]),
        ),
        natalOwned: null,
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, '道藏').click();
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '连招' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(24);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, '百工').click();
  await page.getByRole('button', { name: '四艺', exact: true }).click();
  await expect(page.locator('.furnace-animation')).toBeVisible();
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
