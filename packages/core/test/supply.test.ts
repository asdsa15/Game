import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  readFocus,
  readLedger,
  supplyNoticeBoardView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      timed: null,
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'supply' },
  );
}

function advance(state: GameState, xun: number): GameState {
  let next = state;
  let left = xun;
  while (left > 0) {
    const step = Math.min(12, left);
    next = apply(next, cmdAdvanceXun, { n: step }, { content: CONTENT, now: () => 0 }).state;
    left -= step;
  }
  return next;
}

function run(state: GameState, name: string, slotId: string): GameState {
  return apply(state, cmdWorldAction, { name, args: [slotId] }, { content: CONTENT, now: () => 0 })
    .state;
}

const base = {
  stones: 100,
  bagMat: { buqiCao: 6 },
  npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
};

describe('D1 / F4 青岳供药：接单 → 交货 → 收束', () => {
  it('告示板只读同一焦点槽位，接单不扣费不推进时间', () => {
    const state = advance(fresh(base), 3); // 1月 → 2月，缺口开启
    const view = toLegacyView(state);
    const board = supplyNoticeBoardView(view, CONTENT);
    expect(board.notices).toHaveLength(1);
    const notice = board.notices[0]!;
    expect(notice).toMatchObject({
      title: '青岳缺药',
      buyer: 'yaochenzi',
      need: 6,
      have: 0,
      status: 'open',
      canAccept: true,
    });
    expect(notice.buyerName).toBe('药尘子');

    const stonesBefore = Number(view.stones);
    const accepted = run(state, 'do_supply_accept', notice.slotId);
    const after = toLegacyView(accepted);
    expect(Number(after.stones)).toBe(stonesBefore);
    expect(accepted.meta.turn).toBe(state.meta.turn);
    expect(readFocus(after).slots[0]?.playerOrder).toMatchObject({
      status: 'accepted',
      contributed: 0,
    });
    expect(supplyNoticeBoardView(after, CONTENT).activeOrder?.slotId).toBe(notice.slotId);

    // 已有在途订单时不可再接第二单
    const result = apply(
      accepted,
      cmdWorldAction,
      { name: 'do_supply_accept', args: [notice.slotId] },
      {
        content: CONTENT,
        now: () => 0,
      },
    );
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '先了结手上那单' }),
    );
  });

  it('交货消耗真实材料与灵石收益，写因果簿；满额后告示熄灭且 NPC 不重复补货', () => {
    let state = advance(fresh(base), 3);
    const slotId = readFocus(toLegacyView(state)).slots[0]!.id;
    state = run(state, 'do_supply_accept', slotId);
    const stonesBefore = Number(toLegacyView(state).stones);

    state = run(state, 'do_supply_deliver', slotId);
    let view = toLegacyView(state);
    expect(view.bagMat).toMatchObject({ buqiCao: 4 });
    expect(view.stones).toBe(stonesBefore + 70);
    expect(readFocus(view).slots[0]).toMatchObject({ have: 2, status: 'open' });
    const entry = readLedger(view).detail.find(
      (row) => row.id === `ledger:supply_deliver:${slotId}:2`,
    );
    expect(entry).toMatchObject({ kind: 'supply_deliver', actorIds: ['self', 'yaochenzi'] });

    state = run(state, 'do_supply_deliver', slotId);
    state = run(state, 'do_supply_deliver', slotId);
    view = toLegacyView(state);
    expect(view.bagMat).toMatchObject({ buqiCao: 0 });
    // 交货途中月结会有日常收支，逐笔核对供药收益而非绝对灵石。
    expect(Number(view.stones)).toBeGreaterThan(stonesBefore + 150);
    const supplyIncome = readLedger(view)
      .detail.filter(
        (row) => row.kind === 'supply_deliver' || row.kind === 'supply_filled_by_player',
      )
      .reduce(
        (sum, row) => sum + Number((row.data as { reward?: number } | undefined)?.reward ?? 0),
        0,
      );
    expect(supplyIncome).toBe(210);
    const slot = readFocus(view).slots[0]!;
    expect(slot).toMatchObject({ have: 6, status: 'filled', filler: 'self' });
    expect(slot.playerOrder).toMatchObject({ status: 'delivered', contributed: 6 });
    expect(readLedger(view).detail.some((row) => row.kind === 'supply_filled_by_player')).toBe(
      true,
    );
    expect(supplyNoticeBoardView(view, CONTENT).notices[0]?.status).toBe('filled');

    // 后续月份 NPC 不再重复补货
    const later = toLegacyView(advance(state, 9));
    expect(readFocus(later).slots[0]).toMatchObject({ have: 6, status: 'filled' });
  });

  it('撤单只撤承诺不退款；材料不足时明确拒绝且不改状态', () => {
    let state = advance(fresh(base), 3);
    const slotId = readFocus(toLegacyView(state)).slots[0]!.id;
    state = run(state, 'do_supply_accept', slotId);
    state = run(state, 'do_supply_abandon', slotId);
    expect(readFocus(toLegacyView(state)).slots[0]?.playerOrder).toBeUndefined();

    const poor = fresh({ ...base, bagMat: { buqiCao: 0 } });
    let poorState = advance(poor, 3);
    const poorSlot = readFocus(toLegacyView(poorState)).slots[0]!.id;
    poorState = run(poorState, 'do_supply_accept', poorSlot);
    const result = apply(
      poorState,
      cmdWorldAction,
      { name: 'do_supply_deliver', args: [poorSlot] },
      {
        content: CONTENT,
        now: () => 0,
      },
    );
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '补气草不足（需 2）' }),
    );
    expect(readFocus(toLegacyView(result.state)).slots[0]).toMatchObject({
      have: 0,
      status: 'open',
    });
  });

  it('黄金对照不生成焦点槽位，接单被明确拒绝且不写状态', () => {
    const state = fresh(base);
    const golden = apply(
      state,
      cmdAdvanceXun,
      { n: 12 },
      {
        content: CONTENT,
        now: () => 0,
        contentDraw: false,
      },
    ).state;
    const view = toLegacyView(golden);
    expect(view.worldFocus).toBeUndefined();
    expect(supplyNoticeBoardView(view, CONTENT).notices).toEqual([]);
    const result = apply(
      golden,
      cmdWorldAction,
      { name: 'do_supply_accept', args: ['missing'] },
      {
        content: CONTENT,
        now: () => 0,
        contentDraw: false,
      },
    );
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '这张告示已经收束' }),
    );
  });
});
