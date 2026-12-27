import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  deriveGoalOverview,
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

describe('D类 · 供药委托急事候选（deriveGoalOverview）', () => {
  /** 清掉夹具里可能干扰排序的秘境/时限窗口，只观察供药候选。 */
  function quiet(state: GameState): GameState {
    const encounter = (state.domains.encounter as Record<string, unknown> | undefined) ?? {};
    state.domains.encounter = { ...encounter, dungeonWindow: {} };
    return state;
  }

  it('未接单不算急事；已接且进入最后一个月才提醒，告示收束后消失', () => {
    // 新局 1 月 → 2 月供药缺口开启，5 月截止。
    const feb = quiet(advance(fresh(base), 3));
    const slotId = readFocus(toLegacyView(feb)).slots[0]!.id;
    const opened = supplyNoticeBoardView(toLegacyView(feb), CONTENT).notices.find(
      (item) => item.slotId === slotId,
    )!;
    expect(opened).toMatchObject({ status: 'open', order: 'none' });
    expect(feb.meta.month).toBe(2);
    expect(deriveGoalOverview(feb, CONTENT).urgent?.kind).not.toBe('supply');

    // 未接单直到临期（4 月）也不提醒。
    const unacceptedApril = quiet(advance(fresh(base), 9));
    expect(unacceptedApril.meta.month).toBe(4);
    expect(deriveGoalOverview(unacceptedApril, CONTENT).urgent?.kind).not.toBe('supply');

    // 接单：2 月、3 月离截止尚有 3/2 个月，不算临期。
    const accepted = quiet(run(feb, 'do_supply_accept', slotId));
    expect(deriveGoalOverview(accepted, CONTENT).urgent?.kind).not.toBe('supply');
    const march = advance(structuredClone(accepted), 3);
    expect(march.meta.month).toBe(3);
    expect(deriveGoalOverview(march, CONTENT).urgent?.kind).not.toBe('supply');

    // 4 月：进入最后一个月 → 供药急事候选出现，数据全部来自告示板单一真源。
    const april = advance(structuredClone(accepted), 6);
    expect(april.meta.month).toBe(4);
    const notice = supplyNoticeBoardView(toLegacyView(april), CONTENT).notices.find(
      (item) => item.slotId === slotId,
    )!;
    expect(notice).toMatchObject({ status: 'open', order: 'accepted' });
    const overview = deriveGoalOverview(april, CONTENT);
    expect(overview.urgent).toMatchObject({
      id: `supply:${slotId}`,
      kind: 'supply',
      cta: { kind: 'tab', ref: 'craft·craft' },
      expiresTurn: april.meta.turn + 1,
    });
    expect(overview.urgent?.hint).toContain(`${notice.deadlineYear}年${notice.deadlineMonth}月`);
    expect(overview.urgent?.hint).toContain(notice.buyerName);

    // 5 月：NPC 每月补货在截止月把缺口补齐（filled），不再是急事。
    const may = advance(structuredClone(april), 3);
    expect(may.meta.month).toBe(5);
    expect(
      supplyNoticeBoardView(toLegacyView(may), CONTENT).notices.find(
        (item) => item.slotId === slotId,
      ),
    ).toMatchObject({ status: 'filled', order: 'accepted' });
    expect(deriveGoalOverview(may, CONTENT).urgent?.kind).not.toBe('supply');

    // 6 月：告示已收束，不再提醒。
    const june = advance(structuredClone(may), 3);
    expect(june.meta.month).toBe(6);
    expect(deriveGoalOverview(june, CONTENT).urgent?.kind).not.toBe('supply');

    // 截止月内仍欠货（尚未被 NPC 补齐）的边界：提示改为“尽快交货”。
    const deadlineOpen = structuredClone(april);
    deadlineOpen.meta.month = 5;
    deadlineOpen.meta.turn = may.meta.turn;
    const deadlineDay = deriveGoalOverview(deadlineOpen, CONTENT).urgent;
    expect(deadlineDay).toMatchObject({
      kind: 'supply',
      id: `supply:${slotId}`,
      expiresTurn: may.meta.turn,
    });
    expect(deadlineDay?.hint).toContain('尽快');
    expect(deadlineDay?.hint).not.toContain('尚余');
  });

  it('未接单/已交付/filled/过期都不得继续显示为供药急事', () => {
    const feb = quiet(advance(fresh(base), 3));
    const slotId = readFocus(toLegacyView(feb)).slots[0]!.id;
    const april = advance(structuredClone(quiet(run(feb, 'do_supply_accept', slotId))), 6);
    expect(april.meta.month).toBe(4);
    expect(readFocus(toLegacyView(april)).slots[0]?.playerOrder).toMatchObject({
      status: 'accepted',
    });
    expect(deriveGoalOverview(structuredClone(april), CONTENT).urgent?.kind).toBe('supply');

    // 已接但主动撤单（回到未接单）：不提醒。
    const abandoned = run(structuredClone(april), 'do_supply_abandon', slotId);
    expect(readFocus(toLegacyView(abandoned)).slots[0]?.playerOrder).toBeUndefined();
    expect(deriveGoalOverview(abandoned, CONTENT).urgent?.kind).not.toBe('supply');

    // 部分交付（3 月：NPC 补 2 后玩家交 2 → 4/6）：槽位仍 open，但订单已是 delivered。
    const march = advance(structuredClone(quiet(run(feb, 'do_supply_accept', slotId))), 3);
    expect(march.meta.month).toBe(3);
    const partial = quiet(run(structuredClone(march), 'do_supply_deliver', slotId));
    expect(readFocus(toLegacyView(partial)).slots[0]).toMatchObject({
      status: 'open',
      have: 4,
      playerOrder: { status: 'delivered' },
    });
    expect(deriveGoalOverview(partial, CONTENT).urgent?.kind).not.toBe('supply');

    // 即便把该已交付订单带到临期月份，告示仍 open 也不提醒。
    const deliveredLate = structuredClone(partial);
    deliveredLate.meta.month = 4;
    deliveredLate.meta.turn = april.meta.turn;
    expect(
      supplyNoticeBoardView(toLegacyView(deliveredLate), CONTENT).notices.find(
        (item) => item.slotId === slotId,
      ),
    ).toMatchObject({ status: 'open', order: 'delivered' });
    expect(deriveGoalOverview(deliveredLate, CONTENT).urgent?.kind).not.toBe('supply');

    // 4 月满额交付：filled + delivered → 不提醒。
    const filled = quiet(run(structuredClone(april), 'do_supply_deliver', slotId));
    expect(readFocus(toLegacyView(filled)).slots[0]).toMatchObject({
      status: 'filled',
      playerOrder: { status: 'delivered' },
    });
    expect(deriveGoalOverview(filled, CONTENT).urgent?.kind).not.toBe('supply');

    // 逾期：仍欠货的已接单拖到截止月结算 → expired，不提醒。
    const underfilled = structuredClone(april);
    (
      underfilled.domains.event as unknown as {
        worldFocus: { slots: Array<{ have: number }> };
      }
    ).worldFocus.slots[0]!.have = 0;
    const expired = advance(underfilled, 3);
    expect(expired.meta.month).toBe(5);
    expect(readFocus(toLegacyView(expired)).slots[0]).toMatchObject({
      status: 'expired',
      playerOrder: { status: 'accepted' },
    });
    expect(deriveGoalOverview(expired, CONTENT).urgent?.kind).not.toBe('supply');
  });
});
