import { expect, test } from '@playwright/test';
import { actionCard, createCharacter, gameNav, seedGame, prepareGuest } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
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
