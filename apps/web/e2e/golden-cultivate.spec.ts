import { expect, test } from '@playwright/test';
import {
  prepareGuest,
  createCharacter,
  cultivate,
  gameNav,
  numericValue,
  openArtsPanel,
  openBreakPreparation,
  openSavePanel,
  seedFailedBreak,
  seedGame,
  statusValue,
} from './support';

test.beforeEach(async ({ page }) => prepareGuest(page));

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
