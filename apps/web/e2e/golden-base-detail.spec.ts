import { expect, test } from '@playwright/test';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

/**
 * A2 据点详情重排：首屏先见「此处可做」，待办汇总不只第一条；北原/归墟联动可操作。
 */
test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('1366×768 首屏动作紧跟短介，待办多时给总数与可展开目录', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createCharacter(page);
  await gameNav(page, 'build');

  const map = page.getByTestId('base-node-map');
  const actions = map.getByTestId('base-node-actions');
  const desc = map.locator('.bm-detail-desc');
  await expect(actions).toBeVisible();
  const [actionsBox, descBox, centerBox] = await Promise.all([
    actions.boundingBox(),
    desc.boundingBox(),
    page.locator('main.center-col').boundingBox(),
  ]);
  expect(actionsBox).not.toBeNull();
  expect(descBox).not.toBeNull();
  expect(centerBox).not.toBeNull();
  expect(actionsBox!.y).toBeGreaterThanOrEqual(descBox!.y + descBox!.height - 2);
  expect(actionsBox!.y + actionsBox!.height).toBeLessThanOrEqual(
    centerBox!.y + centerBox!.height + 2,
  );

  const meta = map.locator('.bm-detail-meta');
  await expect(meta).toContainText('危险度');
  await expect(meta).toContainText('建议');

  const todos = map.getByTestId('base-todo-list');
  await expect(todos).toBeVisible();
  await expect(todos.locator('summary')).toContainText('待办');
  await todos.locator('summary').click();
  expect(await todos.locator('li').count()).toBeGreaterThanOrEqual(2);

  await map.getByTestId('base-node-tianji_market').click();
  await expect(map.locator('.bm-detail-head h4')).toHaveText('天机坊市');
  await expect(map.getByTestId('base-node-actions')).toBeVisible();
  await expect(page.getByTestId('map-travel')).toHaveCount(0);
});

test('北原断剑在据点联动卡可接剑并显示完成态', async ({ page }) => {
  await seedGame(page, {
    place: 'beiyuan',
    domains: {
      event: {
        worldFocus: {
          version: 1,
          nextOrder: 2,
          slots: [
            {
              id: 'beiyuan_sword_legacy:388',
              kind: 'sword_legacy',
              region: 'beiyuan',
              place: 'jianzhong_gate',
              title: '北原断剑',
              desc: '北原剑冢一柄断剑破土而出，守剑人守在剑丘旁。',
              need: 1,
              have: 0,
              deadlineYear: 388,
              deadlineMonth: 10,
              status: 'open',
              order: 1,
              createdTurn: 1,
              holder: 'jianzhongshou',
            },
          ],
        },
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'build');
  const card = page.getByTestId('region-linkage-sword_legacy');
  await expect(card).toBeVisible();
  await page.getByTestId('region-linkage-sword_legacy-self').click();
  await expect(card).toContainText('断剑残锋已被你收起');
  await expect(page.getByTestId('region-linkage-sword_legacy-self')).toHaveCount(0);
});

test('归墟水患可在据点联动卡逐次垒堤直到平息', async ({ page }) => {
  await seedGame(page, {
    place: 'xisha',
    stones: 200,
    domains: {
      event: {
        worldFocus: {
          version: 1,
          nextOrder: 2,
          slots: [
            {
              id: 'xisha_flood:388',
              kind: 'flood',
              region: 'xisha',
              place: 'guixu_gate',
              title: '归墟水患',
              desc: '归墟水眼倒灌，沙路被淹，需垒三道沙堤。',
              need: 3,
              have: 0,
              deadlineYear: 388,
              deadlineMonth: 10,
              status: 'open',
              order: 1,
              createdTurn: 1,
              holder: 'guixubaidu',
            },
          ],
        },
      },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'build');
  const card = page.getByTestId('region-linkage-flood');
  await expect(card).toContainText('沙堤 0 / 3');
  const route = page.getByTestId('region-linkage-flood-immortal');
  await route.click();
  await expect(card).toContainText('沙堤 1 / 3');
  await route.click();
  await route.click();
  await expect(card).toContainText('沙路重新露出');
  await expect(page.getByTestId('region-linkage-flood-immortal')).toHaveCount(0);
});
