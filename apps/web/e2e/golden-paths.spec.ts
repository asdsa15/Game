import { expect, test, type Page } from '@playwright/test';
import { CONTENT } from '@wendao/content';
import {
  actionCard,
  createCharacter,
  cultivate,
  gameNav,
  numericValue,
  openArtsPanel,
  openBreakPreparation,
  openEncounterPanel,
  openSavePanel,
  openSocialPanel,
  prepareGuest,
  seedFailedBreak,
  seedGame,
  statusValue,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function prepareAuthenticatedHome(page: Page): Promise<void> {
  await page.unroute('**/auth/**');
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"accessToken":"e2e"}' }),
  );
  await page.route('**/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'e2e-user',
          email: 'e2e@local',
          nickname: '青玄',
          role: 'player',
          createdAt: '2026-01-01',
        },
      }),
    }),
  );
  await page.route('**/saves', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"saves":[]}' }),
  );
  await page.route('**/runs/mine', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"total":0,"runs":[]}' }),
  );
  await page.route('**/leaderboard?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"board":"score","entries":[]}',
    }),
  );
}

test('@smoke 游客从登录页直接创角并进入主界面', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await expect(page.locator('.scroll__art img')).toBeVisible();
  await page.getByRole('link', { name: '直接开始 · 离线可玩', exact: true }).click();

  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  await expect(page.locator('.create-scene img')).toBeVisible();
  await expect(page.locator('.element-card')).toHaveCount(5);
  await page.getByLabel('道号', { exact: true }).fill('游客青玄');
  await page.getByRole('button', { name: '踏入仙途', exact: true }).click();

  await expect(page.getByRole('navigation', { name: '游戏页面' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '游戏页面' }).getByRole('button')).toHaveCount(
    7,
  );
  await expect(page.getByRole('heading', { name: '游客青玄', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  await expect(statusValue(page, 'stones')).toHaveText('200');
});

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1875, height: 856 },
]) {
  test(`创角提交在 ${viewport.width}×${viewport.height} 下完整可见可点`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/play');
    const submit = page.getByRole('button', { name: '踏入仙途', exact: true });
    await expect(submit).toBeVisible();
    await submit.scrollIntoViewIfNeeded();
    const box = await submit.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    expect(
      await page
        .locator('.create-panel')
        .evaluate((panel) => panel.scrollHeight <= panel.clientHeight + 1),
    ).toBe(true);

    await page.getByLabel('道号', { exact: true }).fill('布局散修');
    await submit.click();
    await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  });
}

test('主页以封面画卷与三章卷宗展示存档、结局和榜单', async ({ page }) => {
  await page.unroute('**/auth/**');
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"accessToken":"e2e"}' }),
  );
  await page.route('**/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'e2e',
          email: 'e2e@local',
          nickname: '青玄',
          role: 'player',
          createdAt: '2026-01-01',
        },
      }),
    }),
  );
  await page.route('**/saves', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"saves":[]}' }),
  );
  await page.route('**/runs/mine', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"total":0,"runs":[]}' }),
  );
  await page.route('**/leaderboard?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"board":"score","entries":[]}',
    }),
  );
  await page.route('**/healthz', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"ok":true,"version":"e2e","env":"test"}',
    }),
  );

  await page.goto('/home');
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await expect(page.locator('.hero__art img')).toBeVisible();
  await expect
    .poll(() =>
      page.locator('.hero__art img').evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  const logo = page.locator('.hero__logo');
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.locator('.hero__corner svg')).toHaveCount(1);
  await expect(page.locator('.hero__divider svg')).toHaveCount(1);
  const heroBrush = page.locator('.hero__brush');
  await expect(heroBrush).toBeVisible();
  await expect
    .poll(() => heroBrush.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundImage)).toContain(
    'webp',
  );
  await expect(page.locator('.ink-bloom')).toBeVisible();
  expect(
    await page.locator('.ink-bloom').evaluate((node) => getComputedStyle(node).animationName),
  ).toMatch(/^ink-bloom/);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    'href',
    /(?:^|\/)\.?\/?icons\/favicon-32\.png$/,
  );
  await expect(page.getByRole('heading', { name: '存档洞天', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '签名备份码', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '前世今生', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '群仙谱', exact: true })).toBeVisible();
  await expect(page.getByText('此世未完')).toBeVisible();
});

test('女道者可创角并加载胎息境界立绘', async ({ page }) => {
  await createCharacter(page, { name: '青霓', gender: '女' });
  await gameNav(page, 'foundation');
  // P5 收尾：圆形徽记已删，立绘终态在人物名片左位（规格书 §6.5）。
  const art = page.locator('.person-portrait img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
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

test('术法神通弹窗显示术法与道脉神通图标', async ({ page }) => {
  await seedGame(page, {
    shenTong: ['郁仪文'],
    stEquip: ['郁仪文'],
    domains: { combat: { skillsEquip: ['zhiquan'], skillsKnown: ['zhiquan'] } },
  });
  await page.goto('/play');
  await openArtsPanel(page);
  const dialog = page.getByRole('dialog', { name: '术法与神通', exact: true });
  await expect(dialog.locator('.art-row img')).toHaveCount(1);
  await dialog.getByRole('button', { name: /^神通/ }).click();
  const art = dialog.locator('.art-row img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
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

test('战斗已装备神通显示对应图标', async ({ page }) => {
  await seedGame(page, { skillsEquip: ['zhiquan'], mp: 100 });
  await page.goto('/play');
  await actionCard(page, 'start-combat').click();
  const art = page.locator('.combat-action.has-art img');
  await expect(art).toHaveCount(1);
  await expect
    .poll(() => art.evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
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

test('@smoke 存档文本码可导出，篡改后拒收且保留当前角色', async ({ page }) => {
  await createCharacter(page, { name: '文本码守卫' });
  await openSavePanel(page);
  await page.getByRole('button', { name: '导出文本码', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'WDS2 存档文本码' });
  await expect(input).toHaveValue(/^WDS2\./);
  const code = await input.inputValue();
  await input.fill(`${code[0] === 'A' ? 'B' : 'A'}${code.slice(1)}`);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '导入文本码', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/文码残缺|签名无效|格式无效/);
  await expect(page.getByRole('heading', { name: '文本码守卫', exact: true })).toBeVisible();
});

test('@smoke 打坐后修为增加且纪事记录收益', async ({ page }) => {
  await createCharacter(page);
  const before = await numericValue(statusValue(page, 'xiuwei'));

  await cultivate(page, 'month');
  await expect.poll(() => numericValue(statusValue(page, 'xiuwei'))).toBeGreaterThan(before);

  // 单月结算可能弹出见闻；关闭提示不改变本次修炼收益。
  const prompt = page.getByRole('dialog');
  if (await prompt.isVisible()) {
    const acknowledge = prompt.getByRole('button', { name: '知道了', exact: true });
    if (await acknowledge.isVisible()) await acknowledge.click();
  }

  await gameNav(page, 'chronicle');
  await expect(page.getByRole('heading', { name: '纪事', exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('main')
      .getByRole('listitem')
      .filter({ hasText: /修为 \+\d+/ })
      .first(),
  ).toBeVisible();
});

test('@smoke 观此生传记可打开起居注面板', async ({ page }) => {
  await createCharacter(page);
  await cultivate(page, 'month');
  await gameNav(page, 'chronicle');
  await page.getByTestId('chronicle-read').click();
  const dialog = page.getByTestId('dialog-chronicle');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /起居注/ })).toBeVisible();
});

test('@smoke 坐满后破境成功并回到可操作状态', async ({ page }) => {
  await createCharacter(page, { body: 'dao' });

  await page.getByLabel('年', { exact: true }).fill('100');
  await page.getByRole('button', { name: '闭关', exact: true }).click();
  const meditationResult = page.getByRole('dialog', { name: '岁月流逝', exact: true });
  await expect(meditationResult).toBeVisible();
  await meditationResult.getByRole('button', { name: '知道了', exact: true }).click();
  await expect.poll(() => numericValue(statusValue(page, 'xiuwei'))).toBe(30);

  const preparation = await openBreakPreparation(page);
  await preparation.getByRole('button', { name: '尝试破境', exact: true }).click();
  await expect(page.locator('.wd-statusbar-realm')).toContainText('胎息 · 承明轮');
  await expect(statusValue(page, 'xiuwei')).toHaveText('0 / 30');

  // 破境入口合并后，成功结果就地显示在准备弹窗里，关掉即回行事。
  const result = page.getByRole('dialog', { name: /^破境(?: · |未成 · )/ });
  if (await result.isVisible()) {
    await result.getByRole('button', { name: '继续', exact: true }).click();
  } else {
    await preparation.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
});

test('破境准备后的失败结果可刷新恢复并一次点击继续游戏', async ({ page }) => {
  await seedFailedBreak(page);
  await page.goto('/play');
  const preparation = await openBreakPreparation(page);
  await preparation.getByRole('button', { name: '尝试破境', exact: true }).click();

  const result = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(result).toBeVisible();
  await expect(result).toContainText('破境未成，气血');
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect(page.locator('.game-motion-layer')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  const savedCultivation = await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    return save.state?.domains?.cultivate;
  });
  expect(savedCultivation).toMatchObject({ holdEvent: true, breakPop: { fail: true } });

  await page.reload();
  const restored = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(restored).toBeVisible();
  const continueButton = restored.getByRole('button', { name: '继续', exact: true });
  const box = await continueButton.boundingBox();
  expect(box).not.toBeNull();
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim(),
    { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 },
  );
  expect(hit).toBe('继续');
  await continueButton.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const xun = await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    return save.state?.meta?.xun as number;
  });
  await cultivate(page, 'xun');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
        return save.state?.meta?.xun as number;
      }),
    )
    .toBeGreaterThan(xun);
});

test('@smoke 主动斗法按战术时钟行动并在战后返回主界面', async ({ page }) => {
  await createCharacter(page, { body: 'sword', root: 'heaven' });
  await actionCard(page, 'start-combat').click();

  await expect(page.getByRole('heading', { name: '战况', exact: true })).toBeVisible();
  await expect(page.locator('.battlefield__art img')).toBeVisible();
  await expect(page.locator('.combatant--me img')).toBeVisible();
  await expect(page.locator('.combatant--foe img')).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.battlefield__art img')
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await expect(page.locator('.tab-page')).toHaveCount(0);
  await expect(page.locator('[data-test="action-base:attack"]')).toBeVisible();
  await expect(page.getByText('此刻可用', { exact: true })).toBeVisible();
  expect(
    await page.locator('.battlefield').evaluate((battlefield) => {
      const center = battlefield.closest('main.center-col');
      return (
        !!center &&
        battlefield.getBoundingClientRect().width <= center.getBoundingClientRect().width
      );
    }),
  ).toBe(true);
  await expect(page.locator('.intent-timeline li').first()).toBeVisible();
  await expect(page.locator('.distance-strip')).toContainText('我方中');
  const defend = page.getByRole('button', { name: /^2\s+防御\s/ });
  await defend.scrollIntoViewIfNeeded();
  await defend.click();
  await expect(page.locator('.combat-header .eyebrow')).toHaveText(/^斗法 · 玩家可行动$/);
  await expect(page.locator('.combat-log li').first()).toBeVisible();

  for (let step = 0; step < 40; step += 1) {
    // 战斗期间行事页已卸载，只根据战斗控件判断是否结束。
    if ((await page.locator('.combat-shell').count()) === 0) break;
    const attack = page.locator('[data-test="action-base:attack"]');
    if ((await attack.count()) > 0 && (await attack.isEnabled())) {
      await attack.scrollIntoViewIfNeeded();
      await attack.click();
    }
    if ((await page.locator('.combat-shell').count()) === 0) break;
    const wait = page.getByRole('button', { name: /^等待至下一事件/ });
    if ((await wait.count()) > 0 && (await wait.isEnabled())) {
      await wait.scrollIntoViewIfNeeded();
      await wait.click();
    }
  }

  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '游戏页面' })).toBeVisible();
  await expect(page.locator('.combat-shell')).toHaveCount(0);
  await expect(page.locator('.combat-embed')).toHaveCount(0);
  await expect(page.locator('[data-test="action-base:attack"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^等待至下一事件/ })).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
        return save.state?.meta?.phase;
      }),
    )
    .toBe('play');
  await expect(actionCard(page, 'start-combat')).toBeEnabled();
});

test('移动端战斗替换行事页且等待与行动可滚动到视口', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await createCharacter(page, { body: 'sword', root: 'heaven' });
  await actionCard(page, 'start-combat').click();

  await expect(page.locator('.combat-shell')).toBeVisible();
  await expect(page.locator('.tab-page')).toHaveCount(0);
  const wait = page.getByRole('button', { name: /^等待至下一事件/ });
  await wait.scrollIntoViewIfNeeded();
  await expect(wait).toBeInViewport();
  const attack = page.locator('[data-test="action-base:attack"]');
  await attack.scrollIntoViewIfNeeded();
  await expect(attack).toBeInViewport();
  await wait.click();
  await expect(page.locator('.combat-log li').first()).toBeVisible();
});

test('异步面板加载失败显示可恢复错误', async ({ page }) => {
  await page.route('**/src/components/GamePanels.vue*', (route) => route.abort());
  await createCharacter(page);
  await gameNav(page, 'craft');

  const alert = page.getByRole('alert').filter({ hasText: '此处卷宗未能展开' });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole('button', { name: '重新加载', exact: true })).toBeVisible();
});

test('路由 chunk 首次失败自动重试并恢复', async ({ page }) => {
  let blocked = false;
  await page.route('**/src/views/PlayView.vue*', (route) => {
    if (blocked) return route.continue();
    blocked = true;
    return route.abort();
  });

  await page.goto('/play');
  await expect(page.getByRole('alert')).toContainText('页面资源加载失败');
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('@smoke 秘境可从卷宗进入并推进首个房间', async ({ page }) => {
  await seedGame(page, { place: 'qingyue', xRealm: 0, stones: 1000 });
  await page.goto('/play');
  await gameNav(page, 'dungeon');
  await expect(page.getByRole('heading', { name: '秘境副本', exact: true })).toBeVisible();
  const card = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: '药王谷·百毒药圃', exact: true }),
  });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '进入常境', exact: true }).click();
  await expect(page.getByRole('heading', { name: '药庐残垣', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /缴纳灵石入谷/ }).click();
  await expect(page.getByRole('heading', { name: '毒雾回廊', exact: true })).toBeVisible();
  await expect(page.locator('.route-track i.active')).toHaveCount(1);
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

test('构筑页展示命格候选与五类天劫克法', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'build');

  const panel = page.getByRole('region', { name: '构筑面板', exact: true });
  await expect(panel.getByRole('heading', { name: '命格', exact: true })).toBeVisible();
  await expect(panel.getByText('丹火养命', { exact: true })).toBeVisible();
  await expect(panel.getByRole('heading', { name: '天劫', exact: true })).toBeVisible();
  await expect(panel.getByText('道心 8，其心先怯', { exact: true })).toBeVisible();
  await expect(panel.getByRole('heading', { name: '连招谱', exact: true })).toBeVisible();
  const combos = panel.locator('.bp-combo-grid img');
  await expect(combos).toHaveCount(8);
  await expect
    .poll(() =>
      combos.evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
    )
    .toBe(true);
});

test('时限与人事面板可访问并显示空态', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'timed');
  await expect(page.getByRole('region', { name: '时限事件面板', exact: true })).toContainText(
    '眼下无事催逼',
  );
  await gameNav(page, 'relations');
  const relations = page.getByRole('region', { name: '师徒与道统面板', exact: true });
  await expect(relations).toContainText('门下尚无弟子');
  await relations.getByRole('button', { name: '道统', exact: true }).click();
  await expect(relations.getByRole('heading', { name: '立道统', exact: true })).toBeVisible();
  await gameNav(page, 'companions');
  await expect(page.getByRole('region', { name: '本命与灵兽面板', exact: true })).toContainText(
    '本命未铸',
  );
  await gameNav(page, 'ruin');
  await expect(page.getByRole('region', { name: '上古遗迹面板', exact: true })).toContainText(
    '遗迹隐于山川，尚无线索',
  );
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

test('筑基后可补铸本命并正名', async ({ page }) => {
  await seedGame(page, { xRealm: 2, benming: null });
  await page.goto('/play');
  await gameNav(page, 'companions');
  const panel = page.getByRole('region', { name: '本命与灵兽面板', exact: true });
  await panel.getByLabel('器名', { exact: true }).fill('照影剑');
  await panel.getByRole('button', { name: '就此铸成', exact: true }).click();
  const motion = page.locator('.game-motion-layer');
  await expect(motion).toContainText('本命 · 认主');
  await motion.getByRole('button', { name: '跳过动效', exact: true }).click();
  await expect(motion).toHaveCount(0);
  await expect(panel.getByText('照影剑', { exact: true })).toBeVisible();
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

test('本命缺图时显示可访问回退，四阶轻动效仍可展示', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(/\/natal_bell\.(?:avif|webp|png|jpe?g)(?:\?|$)/, (route) =>
    route.request().resourceType() === 'image' ? route.abort() : route.continue(),
  );
  await seedGame(page, {
    benming: { form: 'bell', name: '守命钟', el: 'metal', tier: 4, xp: 100, dmg: 0 },
  });
  await page.goto('/play');
  await gameNav(page, 'companions');
  const panel = page.getByRole('region', { name: '本命与灵兽面板', exact: true });
  await expect(panel.getByRole('img', { name: '本命神钟（画卷未至）', exact: true })).toBeVisible();
  await expect(panel.locator('.cp-tier-motion.light-motion--natal-tier-4')).toHaveCount(1);
  await expect(panel.getByLabel('本命四阶').getByText('合道', { exact: true })).toBeVisible();
  await expect(panel.locator('.cp-tier-motion .light-motion__ring--outer')).toHaveCSS(
    'animation-name',
    'none',
  );
});

test('六种尺寸下主要页面无横向溢出或脚本异常', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await createCharacter(page);
  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
    { width: 412, height: 915 },
    { width: 496, height: 915 },
  ]) {
    await page.setViewportSize(viewport);
    for (const tab of [
      'build',
      'timed',
      'relations',
      'companions',
      'ruin',
      'auction',
      'family',
      'spirits',
    ] as const) {
      const started = Date.now();
      await gameNav(page, tab);
      await expect(page.locator('main.center-col')).toBeVisible();
      expect(Date.now() - started, `${viewport.width}px ${tab} 交互响应`).toBeLessThan(1500);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        `${viewport.width}px ${tab} 不应横向溢出`,
      ).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('破境准备弹窗可关闭，家族与神道各自归位', async ({ page }) => {
  await createCharacter(page);
  const dialog = await openBreakPreparation(page);

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('progressbar')).toBeVisible();
  await dialog.getByRole('button', { name: /^洞府\s+点击准备$/ }).click();
  await expect(dialog.getByRole('button', { name: /^洞府\s+已选择$/ })).toBeVisible();
  await dialog.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await gameNav(page, 'family');
  const family = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(family.getByRole('heading', { name: '家族', exact: true })).toBeVisible();
  await expect(family.getByRole('navigation', { name: '进阶玩法分类' })).toHaveCount(0);

  await gameNav(page, 'shinto');
  const shinto = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(shinto.getByRole('heading', { name: '神道', exact: true })).toBeVisible();
});

test('闭关提示锁定焦点和滚动，普通提示可 Esc 关闭且业务弹窗不叠加', async ({ page }) => {
  await createCharacter(page);
  await page.getByLabel('年', { exact: true }).fill('100');
  const meditate = page.getByRole('button', { name: '闭关', exact: true });
  await meditate.click();

  const prompt = page.getByRole('dialog', { name: '岁月流逝', exact: true });
  const close = prompt.getByRole('button', { name: '关闭弹窗', exact: true });
  const acknowledge = prompt.getByRole('button', { name: '知道了', exact: true });
  await expect(prompt).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(acknowledge).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(acknowledge).toBeFocused();
  expect(
    await page.evaluate(() => !!document.activeElement?.closest('.relic-bar, .play-topbar')),
  ).toBe(false);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await expect(meditate).toBeFocused();

  // 模拟旧缺陷中背景行动被触发：业务弹窗必须让位给唯一的强制流程提示。
  const backup = await openSavePanel(page);
  await expect(backup).toBeVisible();
  await meditate.evaluate((button: HTMLButtonElement) => button.click());
  await expect(prompt).toBeVisible();
  await expect(page.locator('.game-modal-backdrop')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: '存档与备份', exact: true })).toHaveCount(0);
  await acknowledge.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('破境结果不可随意关闭，Esc 和遮罩不会跳过强制流程', async ({ page }) => {
  await seedFailedBreak(page);
  await page.goto('/play');
  const preparation = await openBreakPreparation(page);
  await preparation.getByRole('button', { name: '尝试破境', exact: true }).click();
  const result = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(result).toBeVisible();
  await expect(result.getByRole('button', { name: '关闭弹窗', exact: true })).toHaveCount(0);
  const continueButton = result.getByRole('button', { name: '继续', exact: true });
  await expect(continueButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(result).toBeVisible();
  const backdrop = page.locator('.game-modal-backdrop').filter({ has: result });
  await expect(backdrop).toHaveCount(1);
  await backdrop.click({ position: { x: 5, y: 5 } });
  await expect(result).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(continueButton).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await continueButton.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('@smoke 重开先确认，取消保留本地档，确认后才删除并回到创角', async ({ page }) => {
  await createCharacter(page);
  const before = await page.evaluate(() => localStorage.getItem('wendao.play.v1'));
  expect(before).not.toBeNull();
  // P5 收尾：重开终态入口在存档弹层（规格书 §5.2），顶栏与道况卡不再常驻。
  const savePanel = await openSavePanel(page);
  const restart = savePanel.getByRole('button', { name: '重开此世', exact: true });

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('重开此世？');
    await dialog.dismiss();
  });
  await restart.click();
  await savePanel.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wendao.play.v1'))).toBe(before);

  const savePanelAgain = await openSavePanel(page);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('重开此世？');
    await dialog.accept();
  });
  await savePanelAgain.getByRole('button', { name: '重开此世', exact: true }).click();
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wendao.play.v1'))).toBeNull();
});

test('结局成功标记按用户和种子持久化，去主页再进入不会重复上报', async ({ page }) => {
  await prepareAuthenticatedHome(page);
  await page.addInitScript(() => {
    localStorage.setItem('wendao.submitted-runs.v1', JSON.stringify({ 'guest:e2e-seed': true }));
  });
  let posts = 0;
  await page.route('**/runs', async (route) => {
    posts += 1;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'run-e2e',
        seed: 'e2e-seed',
        ending: 'fall',
        realm: 0,
        age: 16,
        score: 10,
        verified: true,
        endedAt: '2026-01-01T00:00:00.000Z',
      }),
    });
  });
  await seedGame(page, { phase: 'over', endingId: 'fall', deathReason: '试炼终了' });
  await page.goto('/play');
  await expect(page.locator('.ending-card')).toContainText('结局已上报：陨落');
  await expect.poll(() => posts).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('wendao.submitted-runs.v1') ?? '{}')),
    )
    .toEqual({ 'guest:e2e-seed': true, 'e2e-user:e2e-seed': true });

  const savePanel = await openSavePanel(page);
  await savePanel.getByRole('link', { name: '云存档四槽', exact: true }).click();
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await page.getByRole('link', { name: '开始一世', exact: true }).click();
  await expect(page.locator('.ending-card')).toContainText('此世结局已上报');
  await expect.poll(() => posts).toBe(1);
});

test('结局上报失败不写成功标记，可显式重试', async ({ page }) => {
  await prepareAuthenticatedHome(page);
  let posts = 0;
  await page.route('**/runs', async (route) => {
    posts += 1;
    if (posts === 1) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'E2E', message: '暂时无法上报' } }),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'run-retry',
        seed: 'e2e-seed',
        ending: 'fall',
        realm: 0,
        age: 16,
        score: 10,
        verified: true,
        endedAt: '2026-01-01T00:00:00.000Z',
      }),
    });
  });
  await seedGame(page, { phase: 'over', endingId: 'fall', deathReason: '试炼终了' });
  await page.goto('/play');
  const ending = page.locator('.ending-card');
  await expect(ending.locator('.err')).toHaveText('暂时无法上报');
  await expect(ending.locator('.ok')).toHaveCount(0);
  await expect(ending).not.toContainText('此世结局已上报');
  expect(await page.evaluate(() => localStorage.getItem('wendao.submitted-runs.v1'))).toBeNull();
  const retry = ending.getByRole('button', { name: '重试上报', exact: true });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(ending.locator('.err')).toHaveCount(0);
  await expect(ending.locator('.ok')).toContainText('结局已上报：陨落');
  await expect.poll(() => posts).toBe(2);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('wendao.submitted-runs.v1') ?? '{}')),
    )
    .toEqual({ 'e2e-user:e2e-seed': true });
});
