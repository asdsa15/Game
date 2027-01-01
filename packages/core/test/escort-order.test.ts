import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  acceptEscortOrder,
  apply,
  cmdWorldAction,
  escortOrderRecordOf,
  escortOrderView,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      hp: 100,
      hpMax: 100,
      stones: 100,
      bagMat: { buqiCao: 4 },
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'escort-order' },
  );
}

const opts = { content: CONTENT, now: () => 0, contentDraw: true };
const runAct = (state: GameState, action: 'ward' | 'bodyguard' | 'wait') =>
  apply(state, cmdWorldAction, { name: 'do_escort_act', args: [action] }, opts).state;
const runAccept = (state: GameState) =>
  apply(state, cmdWorldAction, { name: 'do_escort_accept', args: [] }, opts).state;

describe('C3 · 真实护运委托（成本、决定、一次性结算）', () => {
  it('接单实扣两株补气草，不发灵石，进入途中并给出三项决定', () => {
    const next = runAccept(fresh());
    const view = toLegacyView(next);
    expect((view.bagMat as Record<string, number>).buqiCao).toBe(2);
    expect(Number(view.stones)).toBe(100);
    const card = escortOrderView(view, CONTENT);
    expect(card.status).toBe('ongoing');
    expect(card.canAccept).toBe(false);
    expect(card.acceptReason).toBe('这笔护运还在途中');
    expect(card.choices.map((c) => c.action)).toEqual(['ward', 'bodyguard', 'wait']);
    expect(card.nextThreatLabel).toBe('山道轻袭');
    // 同一笔不能重复接单
    const again = runAccept(next);
    expect((toLegacyView(again).bagMat as Record<string, number>).buqiCao).toBe(2);
  });

  it('护印挡轻袭 + 替箱承重击 → 完满抵达，发 120 石与好感，重复决定不再结算', () => {
    let state = runAccept(fresh());
    state = runAct(state, 'ward');
    expect(escortOrderRecordOf(toLegacyView(state))?.run.cargo).toBe(2);
    expect(escortOrderRecordOf(toLegacyView(state))?.run.wardLayers).toBe(0);
    state = runAct(state, 'bodyguard');
    const view = toLegacyView(state);
    expect(escortOrderRecordOf(view)).toMatchObject({ status: 'settled', outcome: 'arrived_full' });
    expect(Number(view.stones)).toBe(220);
    expect(Number(view.hp)).toBe(70);
    expect((view.npcs as Record<string, { fav: number } | undefined>).yaochenzi?.fav).toBe(16);
    expect(escortOrderView(view, CONTENT).statusLabel).toBe('完满抵达');
    const ledger = (view.worldLedger as { detail: Array<Record<string, unknown>> }).detail;
    expect(ledger.filter((e) => String(e.id).startsWith('ledger:escort:'))).toHaveLength(1);
    // 结案后不能再用决定刷奖励
    const again = runAct(state, 'ward');
    expect(Number(toLegacyView(again).stones)).toBe(220);
  });

  it('连续舍货 → 货失未达，无酬，气血不损', () => {
    let state = runAccept(fresh());
    state = runAct(state, 'wait');
    state = runAct(state, 'wait');
    const view = toLegacyView(state);
    expect(escortOrderRecordOf(view)).toMatchObject({ status: 'settled', outcome: 'cargo_lost' });
    expect(Number(view.stones)).toBe(100);
    expect(Number(view.hp)).toBe(100);
    expect(escortOrderView(view, CONTENT).statusLabel).toBe('货失未达');
  });

  it('低气血替箱承击 → 力竭未达，气血至少留 1，无酬', () => {
    let state = runAccept(fresh({ hp: 20, hpMax: 100 }));
    state = runAct(state, 'bodyguard');
    state = runAct(state, 'bodyguard');
    const view = toLegacyView(state);
    expect(escortOrderRecordOf(view)).toMatchObject({ status: 'settled', outcome: 'dead' });
    expect(Number(view.stones)).toBe(100);
    expect(Number(view.hp)).toBe(1);
  });

  it('接单前材料不足或气血过弱时拒绝，且视图给出原因', () => {
    const noMat = apply(
      fresh({ bagMat: { buqiCao: 1 } }),
      (ctx) => acceptEscortOrder(ctx),
      undefined,
      opts,
    ).state;
    expect(escortOrderView(toLegacyView(noMat), CONTENT).acceptReason).toBe('需补气草 2');
    const weak = apply(fresh({ hp: 1 }), (ctx) => acceptEscortOrder(ctx), undefined, opts).state;
    expect(escortOrderView(toLegacyView(weak), CONTENT).acceptReason).toBe('气血过弱，不宜护运');
    expect(escortOrderRecordOf(toLegacyView(weak))).toBeNull();
  });
});
