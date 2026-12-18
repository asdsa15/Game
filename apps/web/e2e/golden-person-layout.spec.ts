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

test('道基按性别与境界取竖像，画像约占正文宽 35–40%', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await seedGame(page, { gender: '女', xRealm: 4 });
  await page.goto('/play');
  await gameNav(page, 'foundation');

  const portrait = page.locator('.person-portrait');
  await expect(portrait).toBeVisible();
  const img = portrait.locator('img');
  await expect(img).toHaveCount(1);
  await expect
    .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  expect(await img.getAttribute('src')).toContain('ava_nv_jindan');
  expect(await img.evaluate((el) => getComputedStyle(el).objectPosition)).toContain('20%');

  const ratio = await page.evaluate(() => {
    const box = document.querySelector('.person-portrait')?.getBoundingClientRect();
    const center = document.querySelector('main.center-col')?.getBoundingClientRect();
    if (!box || !center) return null;
    return { widthRatio: box.width / center.width, aspect: box.width / box.height };
  });
  expect(ratio).not.toBeNull();
  expect(ratio!.widthRatio).toBeGreaterThanOrEqual(0.32);
  expect(ratio!.widthRatio).toBeLessThanOrEqual(0.45);
  expect(ratio!.aspect).toBeGreaterThan(0.6);
  expect(ratio!.aspect).toBeLessThan(0.72);
});

test('神道无立绘时用挂轴与题签回退，不冒充男性散修', async ({ page }) => {
  await seedGame(page, { name: '神道客', cultivation: 'shen', xRealm: 1, pillar: 1 });
  await page.goto('/play');
  await gameNav(page, 'foundation');
  const fallback = page.getByTestId('person-portrait-fallback');
  await expect(fallback).toBeVisible();
  await expect(fallback).toContainText('神道客');
  await expect(fallback).toContainText('神道');
  await expect(
    page.locator('.person-portrait img[src*="front_character_protagonist"]'),
  ).toHaveCount(0);
});

test('体质与灵根都能展开详情，追踪走原命令', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'foundation');
  await page.getByTestId('person-body-toggle').click();
  const drawer = page.getByTestId('body-root-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('体质本命与灵根连招');
  await expect(drawer).toContainText('灵根连招');
  await page.getByTestId('body-track-broken_sword_body').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({
      name: 'world-action',
      args: { name: 'do_body_track', args: ['broken_sword_body'] },
    });

  await page.getByTestId('body-root-drawer').getByRole('button', { name: '收起' }).click();
  await page.getByTestId('person-root-toggle').click();
  await expect(page.getByTestId('body-root-drawer')).toBeVisible();
});

test('道号当前佩戴置顶，点选读来源与加持，佩戴独立操作', async ({ page }) => {
  await seedGame(page, {
    domains: {
      meta: { titles: { owned: ['title_lianqi', 'title_first_breath'], worn: null } },
    },
  });
  await page.goto('/play');
  await gameNav(page, 'titles');

  const panel = page.getByTestId('titles-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('title-current')).toContainText('当前未佩戴道号');
  await page.getByTestId('title-row-title_lianqi').click();
  const detail = page.getByTestId('title-detail');
  await expect(detail).toContainText('御气凌云');
  await expect(detail).toContainText('来源');
  await expect(detail).toContainText('加持');
  await expect(detail).toContainText('成就');

  await page.getByTestId('title-wear').click();
  await expect(page.getByTestId('title-current')).toContainText('御气凌云');
  await expect(detail).toContainText('佩戴中');
  await expect(page.getByTestId('title-wear')).toBeDisabled();

  await page.getByTestId('title-row-title_first_breath').click();
  await expect(detail).toContainText('初入仙途');
  await page.getByTestId('title-wear').click();
  await expect(page.getByTestId('title-current')).toContainText('初入仙途');
});

test('人生：百世书余页、烧一页、空手转世同屏，三类传承并列代价', async ({ page }) => {
  await seedGame(page, { pages: 2 });
  await page.goto('/play');
  await gameNav(page, 'life');
  const panel = page.getByRole('region', { name: '进阶玩法面板', exact: true });
  await expect(panel).toContainText('百世书');
  await expect(panel).toContainText('烧一页');
  await expect(panel).toContainText('尚有 2 页可烧');
  await expect(panel.locator('.ap-card')).toHaveCount(3);
  for (const label of ['宝物传承', '修为传承', '寿元传承']) {
    const card = panel.locator('.ap-card').filter({ hasText: label });
    await expect(card).toContainText('代价');
    await expect(card).toContainText('血债 +10%');
    await expect(card).toContainText('所得');
  }
});

test('元系统按目录切换，功过格可展开收起', async ({ page }) => {
  await seedGame(page, {});
  await page.goto('/play');
  await gameNav(page, 'meta');
  const dir = page.getByRole('navigation', { name: '元系统目录' });
  await expect(dir).toBeVisible();
  for (const id of ['tutorial', 'rewards', 'goals', 'chronicle', 'achievements']) {
    await expect(page.getByTestId(`meta-dir-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId('meta-dir-tutorial')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('meta-dir-achievements').click();
  await expect(page.getByTestId('meta-dir-achievements')).toHaveAttribute('aria-pressed', 'true');
  const art = page.locator('.ap-card img').first();
  await expect(art).toBeVisible();
  const toggle = page.getByRole('button', { name: '展开全部' });
  if (await toggle.isVisible().catch(() => false)) {
    await toggle.click();
    await expect(page.getByRole('button', { name: '收起', exact: true })).toBeVisible();
  }
});
