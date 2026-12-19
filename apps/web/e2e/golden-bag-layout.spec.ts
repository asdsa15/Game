import { expect, test } from '@playwright/test';
import { CONTENT } from '@wendao/content';
import { createCharacter, gameNav, prepareGuest, seedGame } from './support';

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('少量物品在玉盘点选，详情与动作在盘外；普通丹药无伪使用', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'bag');
  const tray = page.getByTestId('bag-tray');
  await expect(tray).toBeVisible();
  await expect(tray).toHaveAttribute('data-mode', 'tray');
  await page.getByTestId('bag-tray-item-pillHp').click();
  const detail = page.getByTestId('bag-item-detail');
  await expect(detail).toContainText('回春丹');
  await expect(detail).toContainText('丹药杂物');
  await expect(detail.locator('.bag-detail-use')).toHaveCount(0);
});

test('符箓仅金创符/寒火符可在行囊使用', async ({ page }) => {
  await seedGame(page, { talismans: { jinchuan: 1 } });
  await page.goto('/play');
  await gameNav(page, 'bag');
  const listRow = page.getByTestId('bag-item-talisman-jinchuan');
  if (await listRow.isVisible().catch(() => false)) await listRow.click();
  else await page.getByTestId('bag-tray-talisman-jinchuan').click();
  const detail = page.getByTestId('bag-item-detail');
  await expect(detail).toContainText('符箓');
  await expect(detail.locator('.bag-detail-use')).toBeVisible();
});

test('物品多时玉盘改为选中物 + 旁侧可过滤清单', async ({ page }) => {
  const pills = (CONTENT.SHOP as { cat?: string; id?: string }[])
    .filter((row) => row.cat === 'pill' && row.id)
    .map((row) => String(row.id));
  expect(pills.length).toBeGreaterThan(12);
  const bag = Object.fromEntries(pills.slice(0, 16).map((id) => [id, 1]));
  await seedGame(page, { bag });
  await page.goto('/play');
  await gameNav(page, 'bag');
  const tray = page.getByTestId('bag-tray');
  await expect(tray).toHaveAttribute('data-mode', 'list');
  const list = page.getByTestId('bag-item-list');
  await expect(list).toBeVisible();
  expect(await list.locator('.bag-list-row').count()).toBeGreaterThan(10);
  await page.getByLabel('筛选行囊物品').fill('回春丹');
  await expect(list.locator('.bag-list-row')).toHaveCount(1);
  await page.getByTestId('bag-reset').click();
  await expect(page.getByLabel('筛选行囊物品')).toHaveValue('');
  await expect(list.locator('.bag-list-row').first()).toBeVisible();
});

test('账目首行汇总与行囊入口，筛选紧靠表头且不改金额口径', async ({ page }) => {
  await seedGame(page, {
    ledger: {
      income: [
        { label: '坊市售丹', amount: 120 },
        { label: '岁收灵田', amount: 30 },
      ],
      expense: [{ label: '购 回春丹（长名测试：不截断）', amount: 500 }],
    },
  });
  await page.goto('/play');
  await gameNav(page, 'ledger');
  const head = page.locator('.lg-head');
  await expect(head).toContainText('累计收入');
  await expect(head).toContainText('累计支出');
  await expect(head.locator('.lg-bag-link')).toBeVisible();
  const wrap = page.locator('.lg-table-wrap');
  await expect(wrap.locator('.lg-toolbar')).toBeVisible();
  await expect(wrap.locator('tbody tr')).toHaveCount(3);
  const totalsBefore = await head.locator('.lg-kpi dd').allTextContents();
  await wrap.getByRole('tab', { name: /支出/ }).click();
  await expect(wrap.locator('tbody tr')).toHaveCount(1);
  expect(await head.locator('.lg-kpi dd').allTextContents()).toEqual(totalsBefore);
});

test('空账仍可去行囊；四艺只展开当前组并保留玉髓丹提示', async ({ page }) => {
  await createCharacter(page);
  await gameNav(page, 'ledger');
  await expect(page.getByText('账上清白')).toBeVisible();
  await page.locator('.lg-bag-link').click();
  await expect(page.getByTestId('bag-tab')).toBeVisible();

  await gameNav(page, 'craft');
  await page.getByTestId('panel-tab-craft').click();
  await expect(page.locator('.cw-hero-stage')).toBeVisible();
  await expect(page.getByTestId('craft-yusuidan-hint')).toHaveCount(1);
  await page.getByRole('tab', { name: /采集/ }).click();
  await expect(page.locator('.cw-list-card').first()).toBeHidden();
  await expect(page.getByText('当前内容未开放采集地点')).toBeVisible();
  await page.getByRole('tab', { name: /研习/ }).click();
  await expect(page.locator('.cw-book-row').first()).toBeVisible();
  await expect(page.getByTestId('craft-yusuidan-hint')).toHaveCount(1);
});
