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

test('1366×768 行事页主线故事优先，收起后首屏可见行功与破境，点修行台展开闭关区', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createCharacter(page);
  await gameNav(page, 'actions');

  // B1：有主线时先把故事引导放在首屏，不再让修炼卡抢首屏。
  await expect(page.getByTestId('journey-card')).toBeVisible();
  await page.getByTestId('journey-fold').click();
  await expect(page.getByTestId('journey-collapsed')).toBeVisible();

  const pane = page.locator('.tab-page').first();
  const paneBox = await pane.boundingBox();
  expect(paneBox).not.toBeNull();
  for (const id of ['cultivate-go', 'open-break']) {
    const button = page.getByTestId(id);
    await expect(button).toBeVisible();
    const box = await button.boundingBox();
    expect(box, id).not.toBeNull();
    expect(box!.y, id).toBeGreaterThanOrEqual(paneBox!.y - 2);
    expect(box!.y + box!.height, id).toBeLessThanOrEqual(paneBox!.y + paneBox!.height + 2);
  }
  for (const span of ['xun', 'month', 'full']) {
    await expect(page.getByTestId(`cultivate-span-${span}`)).toBeVisible();
  }

  await expect(page.getByTestId('cultivate-seclude-panel')).toHaveCount(0);
  await page.getByTestId('sanctuary-cultivate').click();
  await expect(page.getByTestId('cultivate-seclude-panel')).toBeVisible();
  await expect(page.getByTestId('cultivate-meditate')).toBeVisible();
  await expect(page.getByTestId('cultivate-seclude-toggle')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
});

test('外出与演武分组切换，野外仍派发 do_xing wild', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'actions');
  await expect(page.getByTestId('action-start-combat')).toBeVisible();
  await expect(page.getByTestId('action-wild')).toHaveCount(0);
  await page.getByTestId('action-group-outside').click();
  await expect(page.getByTestId('action-wild')).toBeVisible();
  await expect(page.getByTestId('action-market')).toBeVisible();
  await expect(page.getByTestId('action-rest')).toBeVisible();
  await expect(page.getByTestId('action-meet')).toBeVisible();
  await expect(page.getByTestId('action-trustee')).toHaveCount(0);
  await page.getByTestId('action-wild').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_xing', args: ['wild'] } });
});

test('坊市打探仍派发 do_xing market', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'actions');
  await page.getByTestId('action-group-outside').click();
  await page.getByTestId('action-market').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_xing', args: ['market'] } });
});

test('静养一月与外出访友保留原命令参数', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'actions');
  await page.getByTestId('action-group-outside').click();
  await page.getByTestId('action-rest').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_rest', args: [1] } });
});

test('外出访友派发 do_meetnp', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'actions');
  await page.getByTestId('action-group-outside').click();
  await page.getByTestId('action-meet').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_meetnp' } });
});

test('洞府行事舞台按视口切横竖专图', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createCharacter(page);
  await gameNav(page, 'actions');

  const art = page.locator('.sanctuary-bg img');
  const wideSrc = await art.getAttribute('src');
  expect(wideSrc).toContain('front_scene_dongfu_stage');
  expect(wideSrc).not.toContain('front_scene_dongfu_stage_vert');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => art.getAttribute('src')).toContain('front_scene_dongfu_stage_vert');

  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(() => art.getAttribute('src')).toContain('front_scene_dongfu_stage');
  expect(await art.getAttribute('src')).not.toContain('front_scene_dongfu_stage_vert');
});

test('神道可见请故人守庙并派发 do_trustee；仙道不显示', async ({ page }) => {
  await seedGame(page, {
    cultivation: 'shen',
    npcs: { luzhiwei: { met: true, fav: 60, name: '陆知微' } },
  });
  await page.goto('/play');
  await gameNav(page, 'actions');
  await page.getByTestId('action-group-outside').click();
  await expect(page.getByTestId('action-trustee')).toBeVisible();
  await page.getByTestId('action-trustee').click();
  await expect
    .poll(() => lastCommand(page))
    .toEqual({ name: 'world-action', args: { name: 'do_trustee', args: [] } });
});
