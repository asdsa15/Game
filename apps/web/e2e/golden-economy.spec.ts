import { expect, test } from '@playwright/test';
import { CONTENT } from '@wendao/content';
import {
  prepareGuest,
  createCharacter,
  gameNav,
  openEncounterPanel,
  openSocialPanel,
  seedGame,
  statusValue,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('三层 tab 压平后：道号归人物、道藏三页、蛊巢两页、福地归据点', async ({ page }) => {
  await createCharacter(page);
  await expect(page.locator('.wd-statusbar .wd-goal')).toContainText('当前目标');

  await gameNav(page, 'titles');
  await expect(page.locator('#pb-section-title')).toHaveText('道号');
  await expect(page.getByRole('navigation', { name: '仙途分类' })).toHaveCount(0);

  await gameNav(page, 'expansion');
  const apertureChips = page.getByRole('navigation', { name: '仙途分类' });
  await expect(apertureChips.getByRole('button')).toHaveCount(3);
  for (const [name, heading] of [
    ['道痕', '道痕'],
    ['图腾', '道脉图腾'],
    ['共鸣', '共鸣图鉴'],
  ] as const) {
    await apertureChips.getByRole('button', { name }).click();
    await expect(page.locator('#pb-section-title')).toHaveText(heading);
  }
  await expect(page.locator('.pb-cards')).toBeVisible();

  await gameNav(page, 'spirits');
  await expect(page.getByRole('heading', { name: '蛊巢', exact: true })).toBeVisible();
  const nestChips = page.getByRole('navigation', { name: '仙途分类' });
  await expect(nestChips.getByRole('button')).toHaveCount(2);
  await nestChips.getByRole('button', { name: '灵虫' }).click();
  await expect(page.locator('#pb-section-title')).toHaveText('灵虫灵兽');

  await gameNav(page, 'cave');
  await expect(page.locator('#pb-section-title')).toHaveText('仙窍福地');
});

test('道脉图腾图鉴加载 11 张图片', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'expansion');
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByRole('button', { name: '图腾' })
    .click();
  const art = page.locator('.pb-card img');
  await expect(art).toHaveCount(11);
  await expect
    .poll(() =>
      art.evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
});

test('元系统成就卡显示分类图标', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'meta');
  const art = page.locator('.ap-card img').first();
  await expect(art).toBeVisible();
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

test('称号徽章与福地品阶场景按内容映射显示', async ({ page }) => {
  await seedGame(page, {
    domains: {
      cave: { grade: 2 },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'titles');
  const badges = page.locator('.pb-card img');
  await expect(badges).toHaveCount(16);
  await expect
    .poll(() => badges.first().evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await gameNav(page, 'cave');
  const banner = page.locator('.pb-anchor__art img');
  await expect(banner).toHaveCount(1);
  await expect
    .poll(() => banner.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  const gallery = page.locator('.pb-art-gallery img');
  await expect(gallery).toHaveCount(2);
  await expect
    .poll(() =>
      gallery.evaluateAll((imgs) =>
        imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0),
      ),
    )
    .toBe(true);
});

test('蛊巢合击页加载 24 张图片并标记激活组合', async ({ page }) => {
  const combos = CONTENT.SPIRIT_COMBOS as Array<{ members: string[] }>;
  const members = combos[0]!.members;
  await seedGame(page, {
    domains: {
      spirits: {
        owned: Object.fromEntries(
          members.map((id) => [id, { count: 1, hunger: 0, refined: false, equipped: true, xp: 0 }]),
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
  const cards = page.locator('.pb-card');
  await expect(cards).toHaveCount(24);
  await expect(cards.first()).toContainText('已激活');
  const art = cards.locator('img');
  await expect(art).toHaveCount(24);
  for (const image of await art.all()) await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      art.evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
  await expect(page.locator('.plan-b .season-weather svg')).toHaveCount(5);
});

test('福地 17 张设施与灵植图片全部加载', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'cave');
  const art = page.locator('.pb-card img');
  await expect(art).toHaveCount(17);
  for (const image of await art.all()) await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      art.evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
});

test('四艺页炼炉可开合并播放十二帧资源', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'craft');
  await page.getByRole('button', { name: '四艺', exact: true }).click();
  const furnace = page.locator('.furnace-animation');
  await expect(furnace).toBeVisible();
  expect(
    await furnace.evaluate((node) => getComputedStyle(node).getPropertyValue('--furnace-11')),
  ).toContain('url(');
  await page.getByRole('button', { name: '打开炼炉', exact: true }).click();
  await expect(page.getByRole('button', { name: '合上炼炉', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('灵虫卡片按内容 art 键显示真实图片', async ({ page }) => {
  await seedGame(page, {
    domains: {
      spirits: {
        owned: {
          sp_01_green_wood: { count: 1, hunger: 0, refined: false, equipped: true, xp: 0 },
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
  const art = page.locator('.pb-card img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

test('人情关系卡按 NPC ID 显示对应立绘', async ({ page }) => {
  await seedGame(page, { npcs: { guqingxuan: { met: true, alive: true, fav: 10 } } });
  await page.goto('/play');
  await openSocialPanel(page);
  const card = page
    .getByRole('region', { name: '人情关系', exact: true })
    .getByRole('article')
    .filter({
      has: page.getByText('顾清玄', { exact: true }),
    });
  const art = card.locator('img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

test('神道图鉴展示十天将与十二地煞立绘', async ({ page }) => {
  await seedGame(page, {});
  await page.goto('/play');
  await gameNav(page, 'shinto');
  await expect(page.getByRole('heading', { name: '天将地煞', exact: true })).toBeVisible();
  const art = page.locator('.celestial-gallery img');
  await expect(art).toHaveCount(22);
  for (let index = 0; index < 22; index += 1) {
    await art.nth(index).scrollIntoViewIfNeeded();
  }
  await expect
    .poll(() =>
      art.evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
});

test('@smoke 百工坊市购买回春丹后灵石减少', async ({ page }) => {
  await createCharacter(page);
  await expect(statusValue(page, 'stones')).toHaveText('200');
  await gameNav(page, 'craft');

  const market = page.getByRole('region', { name: '玩法面板', exact: true });
  await expect(market).toBeVisible();
  await market.getByRole('button', { name: '丹药', exact: true }).click();
  const purchase = market.getByRole('region', { name: '购入', exact: true });
  const pill = purchase.getByRole('article').filter({
    has: page.getByText('回春丹', { exact: true }),
  });
  await expect(pill.getByRole('button', { name: '购入', exact: true })).toBeEnabled();
  const owned = pill.getByText(/^持有 \d+$/);
  await expect(owned).toBeVisible();
  const before = Number((await owned.textContent())?.replaceAll(/\D/g, ''));
  const bundle = Number(CONTENT.SHOP.find((row) => row.name === '回春丹')?.bundle ?? 1);
  await pill.getByRole('button', { name: '购入', exact: true }).click();

  await expect(statusValue(page, 'stones')).toHaveText('150');
  await expect
    .poll(async () => Number((await owned.textContent())?.replaceAll(/\D/g, '')))
    .toBe(before + bundle);
});

test('拍卖年可寄存物品并看到底价', async ({ page }) => {
  const pill = (CONTENT.PILL_EXT as Record<string, unknown>[]).find(
    (row) => Number(row.price) >= 100,
  )!;
  await seedGame(page, { year: 390, bag: { [String(pill.id)]: 2 }, aucSell: [], aucYear: 0 });
  await page.goto('/play');
  await gameNav(page, 'auction');
  const panel = page.getByRole('region', { name: '拍卖会面板', exact: true });
  await expect(panel.getByRole('heading', { name: '可寄存', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '寄存', exact: true }).first().click();
  await expect(panel.getByText('1/3', { exact: true })).toBeVisible();
});

test('三件核心法宝与传道横幅加载真实场景图', async ({ page }) => {
  await seedGame(page, {
    arts: ['jiuzhuan', 'taiyinBao', 'wanlingfan'],
    equipped: { atk: 'jiuzhuan' },
    pendingTx: 'tx_tian2',
  });
  await page.goto('/play');

  await gameNav(page, 'bag');
  const bag = page.locator('main.center-col .bag-tab');
  await expect(bag.getByRole('heading', { name: '核心法宝', exact: true })).toBeVisible();
  const artifacts = bag.locator('.artifact-card img');
  await expect(artifacts).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) {
    await expect
      .poll(() => artifacts.nth(index).evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  }

  await openEncounterPanel(page);
  const encounter = page.getByRole('dialog', { name: '奇遇与事件', exact: true });
  await expect(encounter.getByRole('heading', { name: '雪中授剑', exact: true })).toBeVisible();
  const banner = encounter.getByRole('img', { name: '雪中授剑', exact: true });
  await expect(banner).toBeVisible();
  await expect
    .poll(() => banner.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(encounter.getByRole('button', { name: /^先扫去剑上积雪/ })).toBeEnabled();
});
