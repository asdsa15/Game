import { expect, test } from '@playwright/test';
import { CONTENT } from '@wendao/content';
import { gameNav, prepareAuthenticatedHome, prepareGuest } from './support';

test('@smoke Feat-4 创角授权兑换入口默认收起，核销后展示预览并按授权落盘', async ({ page }) => {
  await prepareGuest(page);
  const xuanDao = (
    CONTENT.GONGFA as { id: string; name: string; role?: string; tier?: string }[]
  ).find((g) => g.role === 'dao' && g.tier === 'xuan')!;
  const rootName = String(
    ((CONTENT.ROOTS as Record<string, { name?: string }>).heaven ?? {}).name ?? '天灵根',
  );
  const bodyName = String(
    (CONTENT.BODIES as { id: string; name: string }[]).find((b) => b.id === 'sword')?.name ??
      '剑胎',
  );

  await page.route('**/redeem/verify', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        nonce: 'e2e-grant-1',
        origin: 'codec',
        grants: { root: 'heaven', body: 'sword', gongfa: xuanDao.id },
        exp: Date.now() + 3600_000,
        tokenHash: 'e2ehash1',
        grantToken: 'WDRC1.e2e.sig',
        verified: true,
      }),
    }),
  );

  await page.goto('/play');
  await expect(page.getByTestId('create-redeem-toggle')).toBeVisible();
  await expect(page.getByTestId('create-redeem-input')).toHaveCount(0);
  await expect(page.getByTestId('create-grant-preview')).toHaveCount(0);

  await page.getByTestId('create-redeem-toggle').click();
  await page.getByTestId('create-redeem-input').fill('WDRC1.e2e.sig');
  await page.getByTestId('create-redeem-submit').click();

  const preview = page.getByTestId('create-grant-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(rootName);
  await expect(preview).toContainText(bodyName);
  await expect(preview).toContainText(xuanDao.name);

  await page.getByTestId('create-name').fill('授道清微');
  await page.getByTestId('create-submit').click();
  await expect(page.getByTestId('nav-main')).toBeVisible();

  await gameNav(page, 'foundation');
  await expect(page.locator('main.center-col')).toContainText(rootName);
  await expect(page.locator('main.center-col')).toContainText(bodyName);
});

test('@smoke Feat-4 群仙谱榜单支持切换群仙正榜与天官赐福榜', async ({ page }) => {
  await prepareAuthenticatedHome(page);
  await page.unroute('**/leaderboard?*');
  await page.route('**/leaderboard?*', (route) => {
    const url = new URL(route.request().url());
    const track = url.searchParams.get('track') ?? 'fair';
    const entries =
      track === 'granted'
        ? [
            {
              rank: 1,
              nickname: '天官道友',
              ending: 'ascend',
              realm: 6,
              age: 220,
              score: 9200,
              creationOrigin: 'admin',
              endedAt: '2026-12-12T00:00:00Z',
            },
          ]
        : [
            {
              rank: 1,
              nickname: '正榜道友',
              ending: 'ascend',
              realm: 5,
              age: 190,
              score: 7600,
              creationOrigin: 'random',
              endedAt: '2026-12-12T00:00:00Z',
            },
          ];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ board: 'score', track, entries }),
    });
  });

  await page.goto('/home');
  await page.getByTestId('home-section-board').click();
  await expect(page.getByTestId('board-track-fair')).toBeVisible();
  await expect(page.getByTestId('board-track-granted')).toBeVisible();
  await expect(page.locator('.board-table')).toContainText('正榜道友');

  await page.getByTestId('board-track-granted').click();
  await expect(page.locator('.board-table')).toContainText('天官道友');
  await expect(page.locator('.board-table')).toContainText('天官');
  await expect(page.locator('.board-table')).not.toContainText('正榜道友');

  await page.getByTestId('board-track-fair').click();
  await expect(page.locator('.board-table')).toContainText('正榜道友');
});
