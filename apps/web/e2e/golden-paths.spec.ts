import { expect, test } from '@playwright/test';
import {
  actionCard,
  createCharacter,
  gameNav,
  numericValue,
  prepareGuest,
  statusValue,
} from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('游客从登录页直接创角并进入主界面', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: '问道长生', exact: true })).toBeVisible();
  await page.getByRole('link', { name: '直接开始 · 离线可玩', exact: true }).click();

  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole('heading', { name: '立道籍', exact: true })).toBeVisible();
  await page.getByLabel('道号', { exact: true }).fill('游客青玄');
  await page.getByRole('button', { name: '踏入仙途', exact: true }).click();

  await expect(page.getByRole('navigation', { name: '游戏页面' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '游客青玄', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  await expect(statusValue(page, '灵石')).toHaveText('200');
});

test('打坐后修为增加且纪事记录收益', async ({ page }) => {
  await createCharacter(page);
  const before = await numericValue(statusValue(page, '修为'));

  await actionCard(page, '打坐').click();
  await expect.poll(() => numericValue(statusValue(page, '修为'))).toBeGreaterThan(before);

  // 单月结算可能弹出见闻；关闭提示不改变本次修炼收益。
  const prompt = page.getByRole('dialog');
  if (await prompt.isVisible()) {
    const acknowledge = prompt.getByRole('button', { name: '知道了', exact: true });
    if (await acknowledge.isVisible()) await acknowledge.click();
  }

  await gameNav(page, '纪事').click();
  await expect(page.getByRole('heading', { name: '纪事', exact: true })).toBeVisible();
  await expect(
    page
      .getByRole('main')
      .getByRole('listitem')
      .filter({ hasText: /修为 \+\d+/ })
      .first(),
  ).toBeVisible();
});

test('坐满后破境成功并回到可操作状态', async ({ page }) => {
  await createCharacter(page, { body: 'dao' });

  await page.getByLabel('年', { exact: true }).fill('100');
  await page.getByRole('button', { name: '闭关', exact: true }).click();
  const meditationResult = page.getByRole('dialog', { name: '岁月流逝', exact: true });
  await expect(meditationResult).toBeVisible();
  await meditationResult.getByRole('button', { name: '知道了', exact: true }).click();
  await expect.poll(() => numericValue(statusValue(page, '修为'))).toBe(30);

  await actionCard(page, '破境').click();
  await expect(page.locator('.identity p').first()).toHaveText('胎息 · 承明轮');
  await expect(statusValue(page, '修为')).toHaveText('0 / 30');

  // 首轮破境直接成功；若结果弹窗出现，则显式处理后返回。
  const result = page.getByRole('dialog', { name: /^破境(?: · |未成 · )/ });
  if (await result.isVisible()) {
    await result.getByRole('button', { name: '继续', exact: true }).click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
});

test('主动斗法完成回合并在战后返回主界面', async ({ page }) => {
  await createCharacter(page, { body: 'sword', root: 'heaven' });
  await actionCard(page, '主动斗法').click();

  await expect(page.getByRole('heading', { name: '战况', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^2\s+防御\s/ }).click();
  await expect(page.locator('.combat-header .eyebrow')).toHaveText(/^斗法 · 第 1 回合$/);
  await expect(page.locator('.combat-log li').first()).toBeVisible();

  for (let turn = 0; turn < 12; turn += 1) {
    if (await page.getByRole('heading', { name: '行事', exact: true }).isVisible()) break;
    await page.getByRole('button', { name: /^1\s+普攻\s/ }).click();
  }

  await expect(page.getByRole('heading', { name: '行事', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '游戏页面' })).toBeVisible();
  await expect(page.locator('.combat-shell')).toHaveCount(0);
});

test('百工坊市购买回春丹后灵石减少', async ({ page }) => {
  await createCharacter(page);
  await expect(statusValue(page, '灵石')).toHaveText('200');
  await gameNav(page, '百工').click();

  const market = page.getByRole('region', { name: '玩法面板', exact: true });
  await expect(market).toBeVisible();
  await market.getByRole('button', { name: '丹药', exact: true }).click();
  const purchase = market.getByRole('region', { name: '购入', exact: true });
  const pill = purchase.getByRole('article').filter({
    has: page.getByText('回春丹', { exact: true }),
  });
  await expect(pill.getByRole('button', { name: '购入', exact: true })).toBeEnabled();
  await pill.getByRole('button', { name: '购入', exact: true }).click();

  await expect(statusValue(page, '灵石')).toHaveText('150');
  await expect(pill.getByText('持有 2', { exact: true })).toBeVisible();
});

test('破境准备弹窗可关闭，仙途面板可切换', async ({ page }) => {
  await createCharacter(page);
  await actionCard(page, '破境准备').click();

  const dialog = page.getByRole('dialog', { name: '破境准备', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('progressbar')).toBeVisible();
  await dialog.getByRole('button', { name: /^洞府\s+点击准备$/ }).click();
  await expect(dialog.getByRole('button', { name: /^洞府\s+已选择$/ })).toBeVisible();
  await dialog.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await gameNav(page, '仙途').click();
  const advanced = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(advanced.getByRole('heading', { name: '家族', exact: true })).toBeVisible();
  const shinto = advanced.getByRole('button', { name: '神道', exact: true });
  await shinto.click();
  await expect(shinto).toHaveAttribute('aria-pressed', 'true');
  await expect(advanced.getByRole('heading', { name: '神道', exact: true })).toBeVisible();
});
