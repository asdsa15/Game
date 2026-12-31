import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  deliverSupplyOrder,
  migrateState,
  settleWorldFocus,
  supplyFavorsView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function makeSupplyState(have: number, buqiCao = 4, stones = 100): GameState {
  const base = migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      // 新基线按截止月判失效（进入 5 月即过期），对照局固定在四月上旬。
      year: 1,
      month: 3,
      xun: 1,
      stones,
      bagMat: { buqiCao },
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
      worldFocus: {
        version: 1,
        nextOrder: 2,
        slots: [
          {
            id: 'qingyue_herb_gap:1',
            kind: 'supply_gap',
            region: 'qingyue',
            place: 'yaowang_gate',
            title: '青岳缺药',
            desc: '测试供药',
            need: 6,
            have,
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
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'supply-c2' },
  );
  return base;
}

describe('C2 · 青岳供药取酬与请托照应互斥', () => {
  it('按单取酬：两株补气草换 70 灵石，不生成照应', () => {
    const res = apply(
      makeSupplyState(4, 2, 100),
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'pay'),
      undefined,
      { content: CONTENT },
    );
    const view = toLegacyView(res.state) as Record<string, unknown>;
    expect(Number(view.stones)).toBe(170);
    expect(supplyFavorsView(view)).toEqual([]);
  });

  it('请托照应：满批两株放弃 70 灵石，生成一次 active 照应且绑定真实买家', () => {
    const res = apply(
      makeSupplyState(4, 2, 100),
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    );
    const view = toLegacyView(res.state) as Record<string, unknown>;
    expect(Number(view.stones)).toBe(100);
    const favors = supplyFavorsView(view);
    expect(favors).toHaveLength(1);
    expect(favors[0]?.buyer).toBe('yaochenzi');
    expect(favors[0]?.waivedReward).toBe(70);
    expect(favors[0]?.status).toBe('active');
  });

  it('余量不足两株时拒绝换取整批照应，不扣材料也不改灵石', () => {
    const res = apply(
      makeSupplyState(5, 2, 100),
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    );
    const view = toLegacyView(res.state) as Record<string, unknown>;
    expect(Number(view.stones)).toBe(100);
    expect(Number((view.bagMat as Record<string, unknown>).buqiCao)).toBe(2);
    expect(supplyFavorsView(view)).toEqual([]);
  });

  it('同一缺口只允许请托一次，第二批不得再次换照应', () => {
    const first = apply(
      makeSupplyState(2, 4, 100),
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    ).state;
    const second = apply(
      first,
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    ).state;
    const view = toLegacyView(second) as Record<string, unknown>;
    expect(supplyFavorsView(view)).toHaveLength(1);
  });

  it('挂起照应在缺口满额时转为可用（active）', () => {
    let state = makeSupplyState(2, 2, 100);
    state = apply(
      state,
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    ).state;
    const created = supplyFavorsView(toLegacyView(state))[0]!;
    expect(created.status).toBe('pending');
    state = { ...state, meta: { ...state.meta, year: 1, month: 4, turn: created.expiresTurn } };
    state = apply(state, (ctx) => settleWorldFocus(ctx), undefined, { content: CONTENT }).state;
    expect(supplyFavorsView(toLegacyView(state))[0]?.status).toBe('active');
  });

  it('缺口到期未成：挂起照应一次性补付放弃的报酬，不留下可用权利', () => {
    let state = makeSupplyState(2, 2, 100);
    state = apply(
      state,
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    ).state;
    const created = supplyFavorsView(toLegacyView(state))[0]!;
    // 越过截止月后 NPC 不再补货，缺口以未成收束。
    state = {
      ...state,
      meta: { ...state.meta, year: 1, month: 6, turn: created.expiresTurn },
    };
    state = apply(state, (ctx) => settleWorldFocus(ctx), undefined, { content: CONTENT }).state;
    const view = toLegacyView(state) as Record<string, unknown>;
    expect(Number(view.stones)).toBe(170);
    expect(supplyFavorsView(view)[0]?.status).toBe('refunded');
  });

  it('照应超期自动失效，不补付灵石', () => {
    let state = makeSupplyState(4, 2, 100);
    state = apply(
      state,
      (ctx) => deliverSupplyOrder(ctx, 'qingyue_herb_gap:1', 'favor'),
      undefined,
      { content: CONTENT },
    ).state;
    const created = supplyFavorsView(toLegacyView(state))[0]!;
    expect(created.status).toBe('active');
    state = {
      ...state,
      meta: { ...state.meta, turn: created.expiresTurn + 1 },
    };
    state = apply(state, (ctx) => settleWorldFocus(ctx), undefined, { content: CONTENT }).state;
    const view = toLegacyView(state) as Record<string, unknown>;
    expect(supplyFavorsView(view)[0]?.status).toBe('expired');
    expect(Number(view.stones)).toBe(100);
  });
});
