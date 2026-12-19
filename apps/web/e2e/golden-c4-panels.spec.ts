import { expect, test, type Page } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function lastCommand(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    const commands = parsed.commands ?? [];
    return commands[commands.length - 1];
  });
}

test('伴生未铸时器形、五行、技能与铸成条件同屏', async ({ page }) => {
  await seedGame(page, { xRealm: 2, benming: null });
  await page.goto('/play');
  await gameNav(page, 'companions');
  const panel = page.getByRole('region', { name: '本命与灵兽面板', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.cp-form-grid')).toBeVisible();
  await expect(panel.locator('.cp-form-card')).not.toHaveCount(0);
  await expect(panel.getByLabel('主五行')).toBeVisible();
  expect(await panel.getByLabel('主五行').locator('option').count()).toBeGreaterThan(0);
  await expect(panel.getByTestId('benming-confirm')).toBeVisible();
});

test('伴生已铸以本命法宝为中心，器域与前往兽苑可达', async ({ page }) => {
  await seedGame(page, {
    xRealm: 2,
    benming: {
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 2,
      xp: 20,
      dmg: 12,
      temper: 50,
      domain: 1,
      domainXp: 40,
      scar: 0,
    },
  });
  await page.goto('/play');
  await gameNav(page, 'companions');
  const panel = page.getByRole('region', { name: '本命与灵兽面板', exact: true });
  await expect(panel.locator('.cp-stage-title')).toContainText('照影剑');
  await expect(panel.getByTestId('benming-temper')).toBeVisible();
  await expect(panel.getByTestId('benming-domain-card')).toBeVisible();
  await expect(panel.getByRole('group', { name: '择器路' })).toBeVisible();

  await panel.getByTestId('jump-beastyard').click();
  await page
    .getByRole('navigation', { name: '仙途分类' })
    .getByTestId('panel-chip-warBeasts')
    .click();
  await expect(page.getByTestId('war-beast-panel')).toBeVisible();
});

test('兽苑保留灵虫/合击/主战三页，主战区分灵兽/兽阵/定位/温养并显示饥饿', async ({ page }) => {
  await seedGame(page, {
    turn: 10,
    barn: [{ id: 'leiying', name: '雷鹰', el: 'metal', bond: 50 }],
    warBeast: 0,
    beastFedMonth: 0,
  });
  await page.goto('/play');
  await gameNav(page, 'spirits');
  const chips = page.getByRole('navigation', { name: '仙途分类' });
  await expect(chips.getByRole('button')).toHaveCount(3);
  await chips.getByTestId('panel-chip-warBeasts').click();
  const beast = page.getByTestId('war-beast-panel');
  await expect(beast).toBeVisible();
  await expect(beast).toContainText('快饿了');
  await expect(beast.getByText('饥饿', { exact: true })).toBeVisible();
  const tabs = beast.getByRole('tablist', { name: '灵兽分栏' });
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await tabs.getByRole('tab', { name: /兽阵/ }).click();
  await expect(beast).toContainText('兽阵');
  await tabs.getByRole('tab', { name: /定位/ }).click();
  await expect(beast).toContainText('灵兽定位');
  await tabs.getByRole('tab', { name: /温养/ }).click();
  await expect(beast).toContainText('温养');
  await beast.getByRole('radio', { name: '调教' }).click();
  await beast.getByRole('button', { name: /照料 · 调教/ }).click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_beasttrain', args: [] } });
});

test('道藏保留道痕/图腾/共鸣三页，道痕环与主副修并列', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'expansion');
  const chips = page.getByRole('navigation', { name: '仙途分类' });
  await expect(chips.getByRole('button')).toHaveCount(3);
  await expect(page.locator('.daotrace-ring')).toBeVisible();
  await expect(page.locator('.daotrace-ring')).toContainText('神通乘区');
  await expect(page.locator('.pb-cards')).toContainText('设为主修');
  await expect(page.locator('.pb-cards')).toContainText('设为副修');

  await chips.getByTestId('panel-chip-totems').click();
  await expect(page.locator('.pb-cards')).toBeVisible();
  await chips.getByTestId('panel-chip-codex').click();
  await expect(page.locator('#pb-section-title')).toHaveText('共鸣图鉴');
});

test('神道首屏显示香火/神位/祀脉，庙务神廷神域与正邪分组齐全', async ({ page }) => {
  await seedGame(page, { cultivation: 'shen', xianghuo: 600, followers: 300, pillar: 1 });
  await page.goto('/play');
  await gameNav(page, 'shinto');
  const panel = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(panel.locator('.ap-facts')).toContainText('香火');
  await expect(panel.locator('.ap-facts')).toContainText('信徒');
  await expect(panel.locator('.ap-facts')).toContainText('柱位');
  await expect(panel.locator('.ap-facts')).toContainText('祀脉判定');
  for (const title of ['神位晋阶', '神廷位阶', '买香', '庙产', '供奉法物', '神域', '正祀与邪祀']) {
    await expect(panel.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await expect(panel.getByRole('button', { name: '宣道' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '化香火钱' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '显圣应愿' })).toBeVisible();
});
