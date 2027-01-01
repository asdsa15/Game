import { expect, test, type Page } from '@playwright/test';
import { gameNav, openBreakPreparation, prepareGuest, seedGame } from './support';
import { readSave, waitSave } from './daxgai-qa';

/**
 * C2 照应兑现链路的真实浏览器验收（PR #8 落地后的界面补测）。
 *
 * 约定：
 * - 交互一律 `data-testid`；只在 `@copy` 用例里做文本断言。
 * - 存档用 `seedGame` 固定到「练气九层圆满 + 一笔 active 照应 + rngState=5」：
 *   `seed 5` 是核心里扫出来的确定性失败种子（筑基大境破境必败，失败基础损血 15；
 *   请托照应后为 7；未请托直接失败时照应仍在，可事后求援回 7 血）。
 * - 事实核对以 localStorage 里 `flags.supplyFavors` / `flags.supplyFavorLastFail` 为准。
 */

const SLOT = 'qingyue_herb_gap:1';
const FAIL_SEED = 5;

function activeFavor() {
  return {
    slotId: SLOT,
    buyer: 'yaochenzi',
    waivedReward: 70,
    createdTurn: 2,
    expiresTurn: 9999,
    status: 'active',
  };
}

function favorSeed(extra: Record<string, unknown> = {}) {
  const { flags, ...rest } = extra;
  return {
    xRealm: 1,
    xStage: 8,
    xiuwei: 150,
    cultivation: 'xian',
    holdEvent: false,
    trib: null,
    breakRitual: null,
    hp: 100,
    hpMax: 100,
    karma: 0,
    rngState: FAIL_SEED,
    npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
    flags: {
      supplyFavors: [activeFavor()],
      ...((flags as Record<string, unknown> | undefined) ?? {}),
    },
    ...rest,
  };
}

interface BreakFacts {
  prep: Record<string, unknown> | null;
  breakScars: unknown[];
  breakPop: Record<string, unknown> | null;
}

async function readBreakFacts(page: Page): Promise<BreakFacts | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('wendao.play.v1');
    if (!raw) return null;
    try {
      const env = JSON.parse(raw) as {
        state?: { domains?: { cultivate?: Record<string, unknown> } };
      };
      const c = env.state?.domains?.cultivate ?? {};
      const prep = (c.prep ?? null) as Record<string, unknown> | null;
      const pop = (c.breakPop ?? null) as Record<string, unknown> | null;
      return {
        prep,
        breakScars: Array.isArray(c.breakScars) ? (c.breakScars as unknown[]) : [],
        breakPop: pop && typeof pop === 'object' ? pop : null,
      };
    } catch {
      return null;
    }
  });
}

async function openBreak(page: Page) {
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'actions');
  return openBreakPreparation(page);
}

/** 走完一次练气九层 → 筑基的大境三关（立基 → 渡劫 → 判定），返回「破境未成」结果弹窗。 */
async function driveFailedBreak(
  page: Page,
  preparation: Awaited<ReturnType<typeof openBreakPreparation>>,
) {
  await preparation.getByTestId('break-confirm').click();
  const foundation = page.getByTestId('break-phase-foundation');
  await expect(foundation).toBeVisible();
  await foundation.getByTestId('break-phase-advance').click();
  const prompt = page.getByTestId('game-prompt');
  await expect(prompt.getByTestId('trib-confirm')).toBeVisible();
  await prompt.getByTestId('trib-confirm').click();
  const result = page.getByRole('dialog', { name: /^破境未成 · / });
  await expect(result).toBeVisible();
  return result;
}

test.beforeEach(async ({ page }) => {
  await prepareGuest(page);
});

test('@smoke C2 照应：破境面板「照应」区可请托占护法位，取消不消耗照应', async ({ page }) => {
  await seedGame(page, favorSeed());
  const preparation = await openBreak(page);

  const panel = preparation.getByTestId('break-favor-panel');
  await expect(panel).toBeVisible();
  const status = preparation.getByTestId(`favor-status-${SLOT}`);
  await expect(status).toContainText('药尘子');
  await expect(status).toContainText('可用');

  const prepare = preparation.getByTestId(`favor-prepare-${SLOT}`);
  await expect(prepare).toBeEnabled();
  await prepare.click();
  await expect.poll(async () => (await readBreakFacts(page))?.prep?.favor ?? null).toBe(SLOT);
  const picked = await readBreakFacts(page);
  expect(picked?.prep?.guard ?? null).toBeNull();
  // 只是选定，不扣照应、不落失败记录。
  const sPicked = await readSave(page);
  expect((sPicked?.flags.supplyFavors as Array<Record<string, unknown>>)[0]?.status).toBe('active');
  expect(sPicked?.flags.supplyFavorLastFail).toBeUndefined();
  await expect(prepare).toHaveClass(/\bon\b/);

  // 再点一次取消请托：照应仍为 available，未消耗。
  await prepare.click();
  await expect.poll(async () => (await readBreakFacts(page))?.prep?.favor ?? null).toBeNull();
  const sCancel = await readSave(page);
  expect((sCancel?.flags.supplyFavors as Array<Record<string, unknown>>)[0]?.status).toBe('active');
});

test('@smoke C2 照应：请托后入关失败，照应锁定扣除且本次损血减半', async ({ page }) => {
  await seedGame(page, favorSeed());
  const preparation = await openBreak(page);
  const prepare = preparation.getByTestId(`favor-prepare-${SLOT}`);
  await prepare.click();
  await expect.poll(async () => (await readBreakFacts(page))?.prep?.favor ?? null).toBe(SLOT);

  const result = await driveFailedBreak(page, preparation);
  await expect(result).toContainText('破境未成');

  const sFail = await waitSave(page, (s) => {
    const favors = s.flags.supplyFavors as Array<Record<string, unknown>> | undefined;
    return favors?.[0]?.status === 'used';
  });
  const favors = sFail.flags.supplyFavors as Array<Record<string, unknown>>;
  expect(favors[0]).toMatchObject({ status: 'used', usedKind: 'before' });
  // 未请托时基础损血 15；请托照应后减半为 7（向下取整）。
  const lastFail = sFail.flags.supplyFavorLastFail as Record<string, unknown>;
  expect(lastFail).toMatchObject({ hpLost: 7, hpRescued: false });
  const facts = await readBreakFacts(page);
  expect(facts?.breakPop).toMatchObject({ fail: true, damage: 7 });

  // 继续后照应已用：再开面板只剩「已用」，请托与求援都不可再用。
  await result.getByTestId('prompt-continue').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const again = await openBreakPreparation(page);
  const status = again.getByTestId(`favor-status-${SLOT}`);
  await expect(status).toContainText('已用');
  await expect(again.getByTestId(`favor-prepare-${SLOT}`)).toBeDisabled();
  await expect(again.getByTestId(`favor-rescue-${SLOT}`)).toHaveCount(0);
});

test('@smoke C2 照应：未请托而失败，照应仍在，可花一旬事后求援回血', async ({ page }) => {
  await seedGame(page, favorSeed());
  const preparation = await openBreak(page);
  const result = await driveFailedBreak(page, preparation);

  const sFail = await waitSave(page, (s) => {
    const favors = s.flags.supplyFavors as Array<Record<string, unknown>> | undefined;
    return !!s.flags.supplyFavorLastFail && favors?.[0]?.status === 'active';
  });
  const lastFail = sFail.flags.supplyFavorLastFail as Record<string, unknown>;
  expect(lastFail).toMatchObject({ hpLost: 15, scarsAdded: 0, hpRescued: false });
  expect(sFail.hp).toBe(1);

  await result.getByTestId('prompt-continue').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const again = await openBreakPreparation(page);
  const rescue = again.getByTestId(`favor-rescue-${SLOT}`);
  await expect(rescue).toBeVisible();
  await expect(rescue).toBeEnabled();
  const xunBefore = await readSave(page);
  await rescue.click();

  const sRescued = await waitSave(page, (s) => {
    const favors = s.flags.supplyFavors as Array<Record<string, unknown>> | undefined;
    return favors?.[0]?.usedKind === 'rescue';
  });
  const favors = sRescued.flags.supplyFavors as Array<Record<string, unknown>>;
  expect(favors[0]).toMatchObject({ status: 'used', usedKind: 'rescue' });
  const failAfter = sRescued.flags.supplyFavorLastFail as Record<string, unknown>;
  expect(failAfter).toMatchObject({ hpLost: 15, hpRescued: true });
  // 实损 15 的一半向下取整 = 7；气血 1 → 8。
  expect(sRescued.hp).toBe(8);
  // 花一旬：旬位 +1。
  expect(sRescued.meta.xun).not.toBe(xunBefore?.meta.xun);
  expect(sRescued.meta.xun).toBe(Number(xunBefore?.meta.xun ?? -1) + 1);
});

test('@smoke C2 照应：失败新添道伤时，求援清去一道并转已用', async ({ page }) => {
  await seedGame(
    page,
    favorSeed({
      xRealm: 2,
      xStage: 3,
      xiuwei: 300,
      breakScars: [{ id: 'destiny', realm: 2 }],
      flags: {
        supplyFavorLastFail: {
          turn: 0,
          hpLost: 20,
          scarsAdded: 1,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    }),
  );
  const preparation = await openBreak(page);
  const rescue = preparation.getByTestId(`favor-rescue-${SLOT}`);
  await expect(rescue).toBeVisible();
  await expect(rescue).toBeEnabled();
  expect((await readBreakFacts(page))?.breakScars).toHaveLength(1);
  await rescue.click();

  const sRescued = await waitSave(page, (s) => {
    const favors = s.flags.supplyFavors as Array<Record<string, unknown>> | undefined;
    return favors?.[0]?.usedKind === 'rescue';
  });
  const favors = sRescued.flags.supplyFavors as Array<Record<string, unknown>>;
  expect(favors[0]).toMatchObject({ status: 'used', usedKind: 'rescue' });
  const failAfter = sRescued.flags.supplyFavorLastFail as Record<string, unknown>;
  expect(failAfter).toMatchObject({ scarsCleared: 1, hpRescued: false });
  await expect.poll(async () => (await readBreakFacts(page))?.breakScars.length).toBe(0);
  const status = preparation.getByTestId(`favor-status-${SLOT}`);
  await expect(status).toContainText('已用');
  await expect(preparation.getByTestId(`favor-rescue-${SLOT}`)).toHaveCount(0);
});

test('C2 照应：没有照应时破境面板不显示照应区', async ({ page }) => {
  await seedGame(page, favorSeed({ flags: { supplyFavors: [] } }));
  const preparation = await openBreak(page);
  await expect(preparation.getByTestId('break-confirm').first()).toBeVisible();
  await expect(preparation.getByTestId('break-favor-panel')).toHaveCount(0);
});

test('C2 供药截止：接单后连续修行被停点守卫挡住，不静默错过交货期', async ({ page }) => {
  await seedGame(page, {
    year: 1,
    month: 3,
    xun: 0,
    turn: 6,
    xiuwei: 0,
    timed: null,
    bagMat: { buqiCao: 2 },
    npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
    worldFocus: {
      version: 1,
      nextOrder: 2,
      slots: [
        {
          id: SLOT,
          kind: 'supply_gap',
          region: 'qingyue',
          place: 'yaowang_gate',
          title: '青岳缺药',
          desc: '测试',
          need: 6,
          have: 4,
          deadlineYear: 1,
          deadlineMonth: 5,
          status: 'open',
          buyer: 'yaochenzi',
          order: 1,
          createdTurn: 2,
          playerOrder: { status: 'accepted', acceptedTurn: 2, contributed: 0 },
        },
      ],
    },
  });
  await page.goto('/play');
  await expect(page.getByTestId('nav-main')).toBeVisible();
  await gameNav(page, 'actions');
  const card = page.getByTestId('cultivate-card');
  await expect(card.getByTestId('cultivate-urgent')).toContainText('青岳缺药');
  await expect(card.getByTestId('cultivate-span-xun')).toHaveAttribute('aria-disabled', 'false');
  await expect(card.getByTestId('cultivate-span-month')).toHaveAttribute('aria-disabled', 'false');
  await expect(card.getByTestId('cultivate-span-full')).toHaveAttribute('aria-disabled', 'true');
  await expect(card.getByTestId('cultivate-span-meditate')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});
