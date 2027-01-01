import { expect, test, type Page } from '@playwright/test';
import { gameNav, openBreakPreparation, prepareGuest, seedGame } from './support';
import { waitSave } from './daxgai-qa';

/**
 * C4 新试炼切入真实破境浏览器验收：开启试炼 → 照应锁定抵消一次失稳 → 按风险逐步决定 → 真实晋升筑基。
 */
const SLOT = 'qingyue_herb_gap:1';

interface TrialRecord {
  status?: string;
  state?: {
    risks: Array<'steady' | 'peril'>;
    step: number;
    progress: number;
    prepCount: number;
    mitigationLeft: number;
  };
}

async function readTrial(page: Page): Promise<{ flags: Record<string, unknown>; xRealm: number }> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return { flags: {}, xRealm: 0 };
    try {
      const env = JSON.parse(raw) as {
        state?: {
          domains?: Record<string, Record<string, unknown>>;
        };
      };
      const d = env.state?.domains ?? {};
      return {
        flags: (d.meta?.flags ?? {}) as Record<string, unknown>,
        xRealm: Number(d.cultivate?.xRealm ?? 0),
      };
    } catch {
      return { flags: {}, xRealm: 0 };
    }
  });
}

test.beforeEach(async ({ page }) => prepareGuest(page));

test('C4 试炼破境：照应抵消一次失稳，三关内真实晋升筑基', async ({ page }) => {
  await seedGame(page, {
    xRealm: 1,
    xStage: 8,
    xiuwei: 150,
    hp: 100,
    hpMax: 100,
    karma: 0,
    holdEvent: false,
    trib: null,
    breakRitual: null,
    prep: { place: 'cave', pill: null, guard: null, favor: SLOT },
    npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
    flags: {
      supplyFavors: [
        {
          slotId: SLOT,
          buyer: 'yaochenzi',
          waivedReward: 70,
          createdTurn: 2,
          expiresTurn: 9999,
          status: 'active',
        },
      ],
    },
  });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'actions');
  const preparation = await openBreakPreparation(page);

  const panel = preparation.getByTestId('break-trial-panel');
  await expect(panel).toBeVisible();
  await panel.getByTestId('break-trial-start').click();
  await waitSave(page, (s) => !!s.flags.breakTrial);
  const started = await readTrial(page);
  const favors = started.flags.supplyFavors as Array<Record<string, unknown>>;
  expect(favors[0]).toMatchObject({ status: 'used', usedKind: 'before' });
  await expect(panel.getByTestId('break-trial-status')).toContainText('试炼 · 第 1/3 关');

  for (let i = 0; i < 3; i += 1) {
    const cur = await readTrial(page);
    const rec = cur.flags.breakTrial as TrialRecord | undefined;
    if (!rec?.state) break;
    const state = rec.state;
    const risk = state.risks[state.step] ?? 'steady';
    const action =
      state.mitigationLeft > 0 && risk === 'peril'
        ? 'push'
        : state.prepCount > 0
          ? 'steady'
          : 'push';
    const stepBefore = state.step;
    await panel.getByTestId(`break-trial-${action}`).click();
    await expect
      .poll(async () => {
        const after = await readTrial(page);
        const next = after.flags.breakTrial as TrialRecord | undefined;
        return !next?.state || next.state.step !== stepBefore;
      })
      .toBe(true);
  }

  const done = await waitSave(page, (s) => !s.flags.breakTrial && Number(s.xRealm) === 2);
  expect(done.xRealm).toBe(2);
  await expect(panel.getByTestId('break-trial-start')).toHaveCount(0);
});
