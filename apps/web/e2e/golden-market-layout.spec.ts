import { expect, test, type Page } from '@playwright/test';
import { CONTENT } from '@wendao/content';
import { createCharacter, gameNav, prepareGuest, seedGame, statusValue } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

async function commandsOf(page: Page): Promise<Array<{ name: string; args?: unknown }>> {
  return page.evaluate(() => {
    const parsed = JSON.parse(localStorage.getItem('wendao.play.v1') ?? '{}');
    return parsed.commands ?? [];
  });
}

test('1366×768 坊市首屏：横景、告示入口、货架与交易详情同屏', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await createCharacter(page);
  await gameNav(page, 'craft');

  const pane = page.locator('.tab-page').first();
  const paneBox = await pane.boundingBox();
  expect(paneBox).not.toBeNull();
  await expect(page.getByTestId('notice-board')).toBeVisible();
  await expect(page.getByTestId('notice-board-toggle')).toContainText('坊市告示');
  await expect(page.getByTestId('market-detail')).toBeVisible();
  const buyButtons = page.locator('[data-testid^="buy-card-"] button');
  expect(await buyButtons.count()).toBeGreaterThanOrEqual(2);
  for (let index = 0; index < 2; index += 1) {
    const box = await buyButtons.nth(index).boundingBox();
    expect(box, `buy button ${index}`).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(paneBox!.y + paneBox!.height + 2);
  }
});

test('行内购买回春丹恰好派发一次，扣款并入袋；不足的复原丹不误买前一件', async ({ page }) => {
  await createCharacter(page);
  expect(await statusValue(page, 'stones').textContent()).toBe('200');
  await gameNav(page, 'craft');

  const beforeCommands = (await commandsOf(page)).length;
  const bundle = Number(
    (CONTENT.SHOP as { name?: string; bundle?: number }[]).find((row) => row.name === '回春丹')
      ?.bundle ?? 1,
  );
  const owned = page.getByTestId('buy-owned-pillHp');
  const ownedBefore = (await owned.count())
    ? Number(((await owned.textContent()) ?? '').replaceAll(/\D/g, ''))
    : 0;
  await page.getByTestId('buy-pillHp').click();
  await expect(statusValue(page, 'stones')).toHaveText('150');
  await expect
    .poll(async () =>
      Number(
        ((await page.getByTestId('buy-owned-pillHp').textContent()) ?? '').replaceAll(/\D/g, ''),
      ),
    )
    .toBe(ownedBefore + bundle);
  const afterCommands = await commandsOf(page);
  expect(afterCommands.length).toBe(beforeCommands + 1);
  expect(afterCommands.at(-1)).toEqual({
    name: 'world-action',
    args: { name: 'do_buy', args: ['pillHp'] },
  });

  await page.getByTestId('buy-card-shengji').click();
  await expect(page.getByTestId('market-detail')).toContainText('复原丹');
  const detailBuy = page.getByTestId('market-detail').locator('.mk-preview-cta');
  await expect(detailBuy).toBeDisabled();
  await expect(detailBuy).toHaveAttribute('title', /灵石不足/);
  await expect(statusValue(page, 'stones')).toHaveText('150');
  expect((await commandsOf(page)).length).toBe(beforeCommands + 1);
});

test('筛选使已选货品消失时提示重选，不默默换成第一件', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'craft');
  await page.getByTestId('buy-card-pillHp').click();
  await expect(page.getByTestId('market-detail')).toContainText('回春丹');
  await page.getByTestId('market-filter-tal').click();
  await expect(page.getByTestId('market-preview-lost')).toBeVisible();
  await expect(page.getByTestId('market-detail').locator('.mk-preview-cta')).toHaveCount(0);

  await page.getByTestId('market-filter-all').click();
  await expect(page.getByTestId('market-detail')).toContainText('回春丹');

  await page.getByLabel('筛选坊市货物').fill('不存在的货品名');
  await expect(page.getByTestId('market-buy-no-match')).toBeVisible();
  await expect(page.getByTestId('market-preview-lost')).toBeVisible();
});

test('拍卖底价与客籍拍品同屏，寄存/已寄存切换且重复进入不重复开场', async ({ page }) => {
  await seedGame(page, { year: 390, bag: { pillHp: 2 }, aucSell: [], aucYear: 0 });
  await page.goto('/play');
  await gameNav(page, 'auction');
  const panel = page.getByTestId('auction-panel');
  await expect(panel).toContainText('底价档');
  await expect(panel).toContainText('客籍拍品');
  await expect(panel.getByTestId('auction-deposit').first()).toBeVisible();
  await panel.getByTestId('auction-deposit').first().click();
  await expect(panel.getByTestId('auction-count')).toHaveText('1/3');
  await panel.getByTestId('auction-tab-consigned').click();
  await expect(panel).toContainText('已寄存');
  await panel.getByTestId('auction-tab-deposit').click();

  await gameNav(page, 'craft');
  await gameNav(page, 'auction');
  await expect(page.getByTestId('auction-panel')).toBeVisible();
  const opens = (await commandsOf(page)).filter(
    (command) =>
      command.name === 'world-action' &&
      (command.args as { name?: string } | undefined)?.name === 'do_aucopen',
  );
  expect(opens).toHaveLength(1);
});

test('四艺玉髓丹提示在同状态只呈现一份，切组仍可见', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'craft');
  await page.getByTestId('panel-tab-craft').click();
  await expect(page.getByTestId('craft-yusuidan-hint')).toHaveCount(1);
  for (const tab of [/研习/, /采集/, /配方/]) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByTestId('craft-yusuidan-hint')).toHaveCount(1);
  }
});
