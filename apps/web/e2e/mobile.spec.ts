import { expect, test } from '@playwright/test';
import {
  actionCard,
  createCharacter,
  expectNoHorizontalOverflow,
  gameNav,
  openBreakPreparation,
  openEncounterPanel,
  openSavePanel,
  openSeclude,
  prepareGuest,
  seedGame,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('390px 主导航 6 栏单行（防回流成两行）', async ({ page }) => {
  await createCharacter(page);
  await expectNoHorizontalOverflow(page);
  // L1：主导航 grid 须为 6 列单行——每个 .wd-mainnav-item 的 offsetTop 必须一致。
  // 若以后再加栏而 grid 仍硬编码列数，第 7 项会掉到第二行，这条断言立刻红。
  const rows = await page.evaluate(() => {
    const items = [...document.querySelectorAll('[data-testid="nav-main"] .wd-mainnav-item')];
    return {
      count: items.length,
      topOffsets: [...new Set(items.map((el) => Math.round(el.getBoundingClientRect().top)))],
    };
  });
  expect(rows.count).toBe(6);
  expect(rows.topOffsets).toHaveLength(1);
});

test('@smoke 390×844 移动端创角、面板与弹窗无横向溢出', async ({ page }) => {
  expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
  await createCharacter(page, { beforeSubmit: () => expectNoHorizontalOverflow(page) });
  await expectNoHorizontalOverflow(page);

  for (const tab of [
    'actions',
    'craft',
    'family',
    'spirits',
    'chronicle',
    'ledger',
    'foundation',
    'titles',
    'dungeon',
  ] as const) {
    await gameNav(page, tab);
    await expectNoHorizontalOverflow(page);
  }

  await gameNav(page, 'actions');
  const dialog = await openBreakPreparation(page);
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

  await gameNav(page, 'bag');
  const bag = page.locator('main.center-col .bag-tab');
  await expect(bag.locator('.bag-artifact-list img')).toHaveCount(3);
  await expectNoHorizontalOverflow(page);

  await openEncounterPanel(page);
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
  await gameNav(page, 'spirits');
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '灵虫' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, 'shinto');
  await expect(page.locator('.celestial-gallery [data-testid="cg-celestial"] img')).toHaveCount(22);
  await expectNoHorizontalOverflow(page);
});

test('390px 称号徽章、福地横幅与神通图标无横向溢出', async ({ page }) => {
  await seedGame(page, {
    skillsEquip: ['zhiquan'],
    mp: 100,
    domains: { cave: { grade: 2 } },
  });
  await page.goto('/play');
  await gameNav(page, 'titles');
  await expect(page.locator('.pb-card img')).toHaveCount(16);
  await gameNav(page, 'cave');
  await expect(page.locator('.pb-anchor__art img')).toHaveCount(1);
  await expect(page.locator('.pb-art-gallery img')).toHaveCount(4);
  await expect(page.locator('.pb-card img')).toHaveCount(17);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, 'actions');
  await actionCard(page, 'start-combat').click();
  await expect(page.locator('.combat-action.has-art img')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
});

test('390px 图腾、成就与连招图片无横向溢出', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'expansion');
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '图腾' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(11);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, 'meta');
  await page.getByTestId('meta-dir-achievements').click();
  await expect(page.locator('.ap-card img').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await gameNav(page, 'build');
  await page.getByTestId('build-mode-build').click();
  await page.getByRole('tab', { name: /连招谱/ }).click();
  await expect(page.locator('.bp-combo-tiles img')).toHaveCount(8);
  await expectNoHorizontalOverflow(page);
});

test('390px 兽苑合击与炼炉动画无横向溢出', async ({ page }) => {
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
  await gameNav(page, 'spirits');
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '合击' })
    .click();
  await expect(page.locator('.pb-card img')).toHaveCount(24);
  await expectNoHorizontalOverflow(page);

  await gameNav(page, 'craft');
  await page.getByRole('button', { name: '四艺', exact: true }).click();
  await expect(page.locator('.furnace-animation')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('390px 闭关提示与重开确认保持单层模态且无横向溢出', async ({ page }) => {
  await createCharacter(page);
  await openSeclude(page, '100');
  await page.getByRole('button', { name: '闭关', exact: true }).click();
  const prompt = page.getByRole('dialog', { name: '岁月流逝', exact: true });
  await expect(prompt).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await expectNoHorizontalOverflow(page);
  await prompt.getByRole('button', { name: '知道了', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // P5 收尾：重开终态入口在存档弹层；移动抽屉内操作仍保持单层模态。
  const savePanel = await openSavePanel(page);
  await expectNoHorizontalOverflow(page);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('重开此世？');
    await dialog.dismiss();
  });
  await savePanel.getByRole('button', { name: '重开此世', exact: true }).click();
  await savePanel.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('cultivate-card')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('390px 长内容工具弹层使用全高视图并可关闭返回', async ({ page }) => {
  await createCharacter(page);
  const dialog = await openBreakPreparation(page);
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(840);
  await expectNoHorizontalOverflow(page);
  await dialog.getByTestId('modal-close').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('cultivate-card')).toBeVisible();
});
