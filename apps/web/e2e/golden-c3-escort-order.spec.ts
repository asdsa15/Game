import { expect, test } from '@playwright/test';
import { gameNav, prepareGuest, seedGame } from './support';
import { waitSave } from './daxgai-qa';

/**
 * C3 真实护运委托浏览器验收：接单实扣药材 → 两次决定 → 完满抵达并一次性发酬。
 * 与只读演武卡不同，这里会真实改变灵石、气血、补气草与因果簿。
 */

async function readEscort(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as {
        state?: {
          meta?: Record<string, unknown>;
          domains?: Record<string, Record<string, unknown>>;
        };
      };
      const d = env.state?.domains ?? {};
      const rec = (d.meta?.flags as Record<string, unknown> | undefined)?.escortOrder as
        Record<string, unknown> | undefined;
      const run = rec?.run as Record<string, unknown> | undefined;
      return {
        status: rec?.status as string | undefined,
        outcome: rec?.outcome as string | undefined,
        cargo: run?.cargo as number | undefined,
        wardLayers: run?.wardLayers as number | undefined,
        buqiCao: (d.economy?.bagMat as Record<string, number> | undefined)?.buqiCao,
        hp: d.meta?.hp as number | undefined,
        stones: d.economy?.stones as number | undefined,
      };
    } catch {
      return null;
    }
  });
}

test.beforeEach(async ({ page }) => prepareGuest(page));

test('C3 护运：接单扣药材，护印挡轻袭后替箱承重击，完满抵达只结一次酬', async ({ page }) => {
  await seedGame(page, {
    hp: 100,
    hpMax: 100,
    stones: 100,
    bagMat: { buqiCao: 4 },
    npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
  });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'craft');
  await page.getByTestId('notice-board-toggle').click();

  const panel = page.getByTestId('escort-order-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('escort-status')).toContainText('可接单');
  await panel.getByTestId('escort-accept').click();

  await waitSave(page, (s) => {
    const rec = s.flags.escortOrder as Record<string, unknown> | undefined;
    return rec?.status === 'ongoing';
  });
  const picked = await readEscort(page);
  expect(picked?.buqiCao).toBe(2);
  expect(picked?.stones).toBe(100);
  await expect(panel.getByTestId('escort-status')).toContainText('途中');
  await expect(panel.getByTestId('escort-act-ward')).toBeEnabled();

  await panel.getByTestId('escort-act-ward').click();
  await expect.poll(async () => (await readEscort(page))?.wardLayers ?? -1).toBe(0);
  await expect(panel.getByTestId('escort-act-bodyguard')).toBeEnabled();
  await panel.getByTestId('escort-act-bodyguard').click();

  const settled = await waitSave(page, (s) => {
    const rec = s.flags.escortOrder as Record<string, unknown> | undefined;
    return rec?.status === 'settled';
  });
  expect(settled.stones).toBe(220);
  const after = await readEscort(page);
  expect(after).toMatchObject({ outcome: 'arrived_full', cargo: 2, hp: 70, stones: 220 });
  await expect(panel.getByTestId('escort-status')).toContainText('完满抵达');
  await expect(panel.getByTestId('escort-act-ward')).toHaveCount(0);
});
