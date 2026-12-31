import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-mid.json' with { type: 'json' };
import {
  apply,
  cmdBreakXian,
  cmdPrepareBreak,
  cmdWorldAction,
  migrateState,
  settleWorldFocus,
  supplyFavorCards,
  supplyFavorFailOf,
  supplyFavorsView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const SLOT = 'qingyue_herb_gap:1';
const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const runWorld = (state: GameState, name: string, args: unknown[] = []) =>
  apply(state, cmdWorldAction, { name, args }, opts);

function activeFavor(expiresTurn = 40): Record<string, unknown> {
  return {
    slotId: SLOT,
    buyer: 'yaochenzi',
    waivedReward: 70,
    createdTurn: 2,
    expiresTurn,
    status: 'active',
  };
}

function favorWorld(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      turn: 5,
      year: 1,
      month: 3,
      xun: 0,
      xRealm: 1,
      xStage: 8,
      xiuwei: 999,
      root: 'true_',
      rootEls: ['water'],
      gongfa: ['juqi'],
      daogong: 'juqi',
      body: 'plain',
      trib: null,
      breakRitual: null,
      prep: null,
      breakScars: [],
      hp: 200,
      hpMax: 320,
      karma: 0,
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
      flags: { supplyFavors: [activeFavor()] },
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'favor-use' },
  );
}

function prepareFavor(state: GameState, value: string): GameState {
  return apply(state, cmdPrepareBreak, { kind: 'favor', value }, opts).state;
}

/** 走完一次仙道大境破境（立基 → 渡劫 → 定境），返回结算后的状态。 */
function runXianBreak(state: GameState, rngState: number): GameState {
  let s = { ...state, meta: { ...state.meta, rngState } };
  s = apply(s, cmdBreakXian, undefined, opts).state;
  s = runWorld(s, 'do_breakphase', []).state;
  s = runWorld(s, 'do_breakphase', ['confirm']).state;
  return s;
}

describe('C2 · 照应兑现：事前请托', () => {
  it('请托占用护法位；改请护法会退回照应，再请托又退回护法', () => {
    let state = prepareFavor(favorWorld(), SLOT);
    expect(prepOf(state)).toMatchObject({ favor: SLOT, guard: null });

    state = apply(state, cmdPrepareBreak, { kind: 'guard', value: 'guard' }, opts).state;
    expect(prepOf(state).favor).toBeUndefined();
    expect(prepOf(state).guard).toBe('guard');

    state = prepareFavor(state, SLOT);
    expect(prepOf(state)).toMatchObject({ favor: SLOT, guard: null });
  });

  it('非仙道大境不能请托；神道不请仙道照应', () => {
    const small = prepareFavor(favorWorld({ xStage: 4 }), SLOT);
    expect(prepOf(small).favor).toBeUndefined();
    const shen = prepareFavor(favorWorld({ cultivation: 'shen' }), SLOT);
    expect(prepOf(shen).favor).toBeUndefined();
  });

  it('过期或买家已坐化的照应不能请托', () => {
    const expired = prepareFavor(favorWorld({ flags: { supplyFavors: [activeFavor(4)] } }), SLOT);
    expect(prepOf(expired).favor).toBeUndefined();
    const gone = prepareFavor(
      favorWorld({
        npcs: { yaochenzi: { id: 'yaochenzi', met: true, alive: false } },
      }),
      SLOT,
    );
    expect(prepOf(gone).favor).toBeUndefined();
  });

  it('入关失败：照应锁定扣除，本次基础气血损失减半，并记下失败供事后求援', () => {
    const control = favorWorld({ flags: {} });
    let seed = -1;
    for (let i = 1; i <= 400; i += 1) {
      const out = runXianBreak(control, i);
      if (popOf(out)?.fail === true) {
        seed = i;
        break;
      }
    }
    expect(seed).toBeGreaterThan(0);

    const plain = runXianBreak(control, seed);
    const base = popOf(plain)!;
    expect(base.fail).toBe(true);
    const fullDamage = Number(base.damage);
    expect(fullDamage).toBeGreaterThan(1);

    const withFavor = runXianBreak(prepareFavor(favorWorld(), SLOT), seed);
    const halved = popOf(withFavor)!;
    expect(halved.fail).toBe(true);
    expect(Number(halved.damage)).toBe(Math.floor(fullDamage / 2));

    const view = toLegacyView(withFavor);
    const favor = supplyFavorsView(view)[0];
    expect(favor?.status).toBe('used');
    expect(favor?.usedKind).toBe('before');
    expect(favor?.usedTurn).toBe(5);
    expect(supplyFavorFailOf(view)).toMatchObject({
      hpLost: Math.floor(fullDamage / 2),
      scarsCleared: 0,
      hpRescued: false,
    });
  });

  it('入关前照应已失效：不消耗照应，也不减半损血', () => {
    const good = favorWorld();
    const held = prepareFavor(good, SLOT);
    // 准备之后、入关之前过了期限（照应记录仍在账上，但已不可用）。
    const stale: GameState = {
      ...held,
      meta: { ...held.meta, turn: 41 },
    };
    let seed = -1;
    for (let i = 1; i <= 400; i += 1) {
      const out = runXianBreak(
        { ...favorWorld({ flags: {} }), meta: { ...good.meta, rngState: i } },
        i,
      );
      if (popOf(out)?.fail === true) {
        seed = i;
        break;
      }
    }
    expect(seed).toBeGreaterThan(0);
    const out = runXianBreak(stale, seed);
    expect(popOf(out)?.fail).toBe(true);
    expect(supplyFavorsView(toLegacyView(out))[0]?.status).toBe('active');
  });
});

describe('C2 · 照应兑现：事后求援', () => {
  it('失败新添了道伤：花一旬清去一道，照应转已用', () => {
    const state = favorWorld({
      breakScars: [{ id: 'destiny', realm: 2 }],
      flags: {
        supplyFavors: [activeFavor()],
        supplyFavorLastFail: {
          turn: 4,
          hpLost: 60,
          scarsAdded: 1,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    const res = runWorld(state, 'do_supply_favor_rescue', [SLOT]);
    const view = toLegacyView(res.state);
    expect(view.breakScars).toEqual([]);
    expect(supplyFavorsView(view)[0]?.status).toBe('used');
    expect(supplyFavorsView(view)[0]?.usedKind).toBe('rescue');
    expect(supplyFavorFailOf(view)?.scarsCleared).toBe(1);
    // 花一旬：旬位推进一格。
    expect(res.state.meta.xun).toBe(1);
  });

  it('失败未添伤：回复本次实损气血的一半，不超现有缺口', () => {
    const state = favorWorld({
      hp: 200,
      hpMax: 320,
      flags: {
        supplyFavors: [activeFavor()],
        supplyFavorLastFail: {
          turn: 4,
          hpLost: 60,
          scarsAdded: 0,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    const res = runWorld(state, 'do_supply_favor_rescue', [SLOT]);
    const view = toLegacyView(res.state);
    expect(Number(view.hp)).toBe(230);
    expect(supplyFavorFailOf(view)?.hpRescued).toBe(true);
    expect(supplyFavorsView(view)[0]?.status).toBe('used');

    const nearFull = favorWorld({
      hp: 310,
      hpMax: 320,
      flags: {
        supplyFavors: [activeFavor()],
        supplyFavorLastFail: {
          turn: 4,
          hpLost: 60,
          scarsAdded: 0,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    const capped = runWorld(nearFull, 'do_supply_favor_rescue', [SLOT]);
    expect(Number(toLegacyView(capped.state).hp)).toBe(320);
  });

  it('气血已满或照应已用：不消耗照应', () => {
    const full = favorWorld({
      hp: 320,
      hpMax: 320,
      flags: {
        supplyFavors: [activeFavor()],
        supplyFavorLastFail: {
          turn: 4,
          hpLost: 60,
          scarsAdded: 0,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    const res = runWorld(full, 'do_supply_favor_rescue', [SLOT]);
    expect(supplyFavorsView(toLegacyView(res.state))[0]?.status).toBe('active');

    const already = favorWorld({
      breakScars: [{ id: 'destiny', realm: 2 }],
      flags: {
        supplyFavors: [{ ...activeFavor(), status: 'used', usedKind: 'rescue', usedTurn: 4 }],
        supplyFavorLastFail: {
          turn: 4,
          hpLost: 60,
          scarsAdded: 1,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    const again = runWorld(already, 'do_supply_favor_rescue', [SLOT]);
    expect((toLegacyView(again.state).breakScars as unknown[]).length).toBe(1);
  });

  it('照应视图给出可否请托 / 求援与原因', () => {
    const card = supplyFavorCards(toLegacyView(favorWorld()), CONTENT)[0]!;
    expect(card.canPrepare).toBe(true);
    expect(card.canRescue).toBe(false);
    expect(card.rescueReason).toBe('近期没有破境失败');
    expect(card.remainingXun).toBe(35);
  });
});

describe('C2 · 无人可赴：买家坐化一次补结', () => {
  it('active 照应遇买家坐化：按放弃的报酬一次补结，不留下可用权利', () => {
    let state = favorWorld({
      stones: 100,
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, alive: false } },
    });
    state = apply(state, (ctx) => settleWorldFocus(ctx), undefined, { content: CONTENT }).state;
    const view = toLegacyView(state);
    expect(supplyFavorsView(view)[0]?.status).toBe('refunded');
    expect(Number(view.stones)).toBe(170);
  });
});

function prepOf(state: GameState): Record<string, unknown> {
  return (toLegacyView(state).prep ?? {}) as Record<string, unknown>;
}

function popOf(state: GameState): Record<string, unknown> | null {
  const pop = toLegacyView(state).breakPop;
  return pop && typeof pop === 'object' ? (pop as Record<string, unknown>) : null;
}
