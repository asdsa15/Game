import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('关卡五州与累计星数置顶，节点点开原详情可首战/再战', async ({ page }) => {
  await seedGame(page, {
    place: 'qingyue',
    flags: {
      'trial:star:trial_qy_yejing': 1,
      'trial:star:trial_qy_luoyan': 2,
    },
  });
  await page.goto('/play');
  await gameNav(page, 'levels');
  const regions = page.getByRole('navigation', { name: '选择州' });
  await expect(regions.getByRole('button')).toHaveCount(5);
  await expect(page.getByTestId('trial-total-stars')).toContainText('诸州合计');
  await expect(page.getByTestId('trial-total-stars')).toContainText('3');

  await regions.getByRole('button', { name: '南疆·赤炎' }).click();
  await expect(regions.getByRole('button', { name: '南疆·赤炎' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await regions.getByRole('button', { name: '东洲·青岳' }).click();
  const node = page.locator('.tp-node:not([disabled])').first();
  await node.click();
  const detail = page.locator('[data-testid^="trial-detail-"]');
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('trial-enter')).toBeVisible();
  await detail.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detail).toHaveCount(0);

  await page.getByTestId('trial-milestone-toggle').click();
  await expect(page.locator('.tp-milestone-row')).toBeVisible();
});

test('秘境未入场时按州境筛选并区分常/险境，进入后原位换成关内状态', async ({ page }) => {
  await seedGame(page, { place: 'qingyue', xRealm: 0, stones: 1000 });
  await page.goto('/play');
  await gameNav(page, 'dungeon');
  await expect(page.getByRole('heading', { name: '秘境副本', exact: true })).toBeVisible();
  const cards = page.locator('.dungeon-card');
  const total = await cards.count();
  expect(total).toBeGreaterThan(0);
  await page.getByRole('button', { name: '筛选秘境州境' }).click();
  await page.getByRole('option', { name: /当前所在州/ }).click();
  expect(await cards.count()).toBeLessThanOrEqual(total);
  const card = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: '药王谷·百毒药圃', exact: true }) });
  await expect(card.getByRole('button', { name: '进入常境', exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: '进入险境', exact: true })).toBeDisabled();
  await card.getByRole('button', { name: '进入常境', exact: true }).click();
  await expect(page.getByRole('heading', { name: '药庐残垣', exact: true })).toBeVisible();
  await expect(page.locator('.dungeon-grid')).toHaveCount(0);
  await expect(page.getByTestId('dungeon-choice-enter')).toBeVisible();
  await expect(page.getByRole('button', { name: /入口退出/ })).toBeVisible();
});

test('遗迹图录与遗物保留，未入遗址时可循残图寻访', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'ruin');
  const panel = page.getByRole('region', { name: '上古遗迹面板', exact: true });
  await expect(panel).toContainText('上古遗迹');
  await expect(panel.getByRole('button', { name: /循残图访古/ })).toBeVisible();
  await panel.getByRole('tab', { name: /遗物/ }).click();
  await expect(panel.locator('.ru-relic-grid')).toBeVisible();
});

test('时限事件把截止/对象/代价排在插画之前，保留全部主要选项', async ({ page }) => {
  await seedGame(page, {
    timed: { id: 'birthday', name: '故人生辰', exp: 0 },
    npcs: { guqingxuan: { met: true, alive: true, fav: 40, name: '顾清玄' } },
  });
  await page.goto('/play');
  await gameNav(page, 'timed');
  const card = page.getByTestId('timed-story-card');
  await expect(card).toBeVisible();
  const summary = card.getByTestId('story-card-summary');
  await expect(summary).toContainText('截止：');
  await expect(summary).toContainText('对象：');
  await expect(summary).toContainText('代价：');
  const summaryBox = await summary.boundingBox();
  const frameBox = await card.locator('.story-card__frame').boundingBox();
  expect(summaryBox).not.toBeNull();
  expect(frameBox).not.toBeNull();
  expect(summaryBox!.y).toBeLessThan(frameBox!.y);
  await expect(card.locator('.story-card__option').first()).toBeVisible();
});
