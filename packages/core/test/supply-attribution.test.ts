import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  qingyueNpcs,
  readFocus,
  readLedger,
  readLetterBox,
  supplyNoticeBoardView,
  toLegacyView,
  SUPPLY_REWARD_PER_UNIT,
  type GameState,
} from '../src/index.ts';

const GAP_ID = 'qingyue_herb_gap:388';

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
    {
      contentVersion: CONTENT_VERSION,
      savedAt: 0,
      from: 'legacy/bare',
      seed: 'supply-attribution',
    },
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

function act(
  state: GameState,
  name: string,
  args: unknown[] = [],
): { state: GameState; events: Array<Record<string, unknown>> } {
  const result = apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
  return { state: result.state, events: result.events as Array<Record<string, unknown>> };
}

const base = {
  stones: 100,
  bagMat: { buqiCao: 6 },
  npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
};

/** 到 2 月，青岳药缺口刚出现（6 份、未补）。 */
function openMonth(): GameState {
  return advance(fresh(base), 3);
}

/** 用 2 月的真实槽位改出“NPC 月补 2 份也赶不上截止”的 10 份缺口。 */
function customGapState(
  month: number,
  xun: number,
  need: number,
  patch: Record<string, unknown> = {},
): GameState {
  const natural = openMonth();
  const focus = readFocus(toLegacyView(natural));
  const slot = focus.slots.find((item) => item.id === GAP_ID)!;
  const custom = { ...focus, slots: [{ ...slot, need, have: 0, ...patch }] };
  const turn = (month - 1) * 3 + xun;
  return fresh({
    ...base,
    year: 388,
    month,
    turn,
    xun,
    worldFocus: custom,
  });
}

function thanksLetters(state: GameState) {
  return readLetterBox(state.domains.event as Record<string, unknown>).letters.filter(
    (letter) => letter.kind === 'thanks',
  );
}

describe('供药归属：玩家交多少记多少，NPC 补多少记 NPC', () => {
  it('玩家未参与、NPC 自行补齐：不计玩家贡献、不挂当前接单、不发感谢信', () => {
    const state = advance(fresh(base), 12); // 到 5 月
    const view = toLegacyView(state);
    const board = supplyNoticeBoardView(view, CONTENT);
    const notice = board.notices.find((item) => item.slotId === GAP_ID)!;
    expect(notice).toMatchObject({
      status: 'filled',
      active: false,
      order: 'none',
      contributed: 0,
      canAccept: false,
      canDeliver: false,
    });
    expect(notice.deliverReason).toContain('收束');
    expect(board.activeOrder).toBeNull();
    // 规则层直接拒绝交货（即使有人伪造了旧格式的已接单记录）。
    const forged = act(state, 'do_supply_deliver', [GAP_ID]);
    expect(forged.state).toEqual(state);
    expect(forged.events.find((event) => event.type === 'notice')?.text).toContain('收束');

    const entry = readLedger(view).detail.find((row) => row.id === `ledger:${GAP_ID}:filled`)!;
    expect(entry.kind).toBe('supply_filled');
    expect(entry.summary).not.toContain('你交了');
    expect(entry.summary).not.toContain('你把');
    expect(entry.summary).toContain('药价回落');
    expect(entry.data).toMatchObject({ playerContributed: 0, npcContributed: 6, have: 6 });
    expect(entry.actorIds).not.toContain('self');
    expect(thanksLetters(state)).toEqual([]);
  });

  it('玩家部分参与 + NPC 补齐：账本写清 2/4 分担，感谢信只谢真实交的 2 份；再交被拒且幂等', () => {
    let state = openMonth();
    state = act(state, 'do_supply_accept', [GAP_ID]).state;
    const out = act(state, 'do_supply_deliver', [GAP_ID]);
    state = out.state;
    const deliverEntry = readLedger(toLegacyView(state)).detail.find((row) =>
      row.id.startsWith('ledger:supply_deliver:'),
    )!;
    expect(deliverEntry).toMatchObject({ kind: 'supply_deliver' });
    expect(deliverEntry.data).toMatchObject({ playerContributed: 2, npcContributed: 0 });

    let notice = supplyNoticeBoardView(toLegacyView(state), CONTENT).notices.find(
      (item) => item.slotId === GAP_ID,
    )!;
    expect(notice).toMatchObject({
      status: 'open',
      active: true,
      order: 'delivered',
      contributed: 2,
      canDeliver: true,
    });
    expect(supplyNoticeBoardView(toLegacyView(state), CONTENT).activeOrder?.slotId).toBe(GAP_ID);

    state = advance(state, 6); // 3 月 +2、4 月 +2，NPC 补齐到 6
    notice = supplyNoticeBoardView(toLegacyView(state), CONTENT).notices.find(
      (item) => item.slotId === GAP_ID,
    )!;
    expect(notice).toMatchObject({
      status: 'filled',
      active: false,
      order: 'delivered',
      contributed: 2,
      canDeliver: false,
      canAccept: false,
    });
    expect(notice.deliverReason).toContain('收束');
    const board = supplyNoticeBoardView(toLegacyView(state), CONTENT);
    expect(board.activeOrder).toBeNull();

    const entry = readLedger(toLegacyView(state)).detail.find(
      (row) => row.id === `ledger:${GAP_ID}:filled`,
    )!;
    expect(entry.kind).toBe('supply_filled');
    expect(entry.summary).toContain('你交了2份');
    expect(entry.summary).toContain('补齐4份');
    expect(entry.summary).not.toContain('你把');
    expect(entry.data).toMatchObject({ playerContributed: 2, npcContributed: 4, have: 6 });
    expect(entry.actorIds).toContain('self');

    // filled 后再交：明确拒绝，状态逐字节不变，可重复调用。
    const before = JSON.stringify(state);
    const stonesBefore = Number(toLegacyView(state).stones);
    const bagBefore = (toLegacyView(state).bagMat as Record<string, number>).buqiCao;
    const rejected = act(state, 'do_supply_deliver', [GAP_ID]);
    expect(rejected.events.find((event) => event.type === 'notice')?.text).toContain('收束');
    expect(JSON.stringify(rejected.state)).toBe(before);
    expect(Number(toLegacyView(rejected.state).stones)).toBe(stonesBefore);
    expect((toLegacyView(rejected.state).bagMat as Record<string, number>).buqiCao).toBe(bagBefore);
    const rejectedAgain = act(rejected.state, 'do_supply_deliver', [GAP_ID]);
    expect(JSON.stringify(rejectedAgain.state)).toBe(before);
    expect(
      readLedger(toLegacyView(rejectedAgain.state)).detail.filter(
        (row) => row.id === `ledger:${GAP_ID}:filled`,
      ),
    ).toHaveLength(1);

    // 感谢信：4 月入在途，5 月可读；只提玩家真实交的 2 份。
    state = advance(state, 3);
    const thanks = thanksLetters(state);
    expect(thanks).toHaveLength(1);
    expect(thanks[0]).toMatchObject({ from: 'yaochenzi', fromName: '药尘子', status: 'unread' });
    expect(thanks[0]?.text).toContain('你送来的2份');
    expect(thanks[0]?.text).not.toContain('6份');
  });

  it('玩家亲自补满：记 supply_filled_by_player 与 6/0 贡献，即时发真实感谢信且只发一封', () => {
    let state = openMonth();
    state = act(state, 'do_supply_accept', [GAP_ID]).state;
    let out: { state: GameState; events: Array<Record<string, unknown>> } = {
      state,
      events: [],
    };
    for (let index = 0; index < 3; index += 1) out = act(out.state, 'do_supply_deliver', [GAP_ID]);
    state = out.state;
    const view = toLegacyView(state);
    const entry = readLedger(view).detail.find(
      (row) => row.id === `ledger:supply_deliver:${GAP_ID}:6`,
    )!;
    expect(entry.kind).toBe('supply_filled_by_player');
    expect(entry.summary).toContain('你把6份');
    expect(entry.summary).not.toContain('补齐');
    expect(entry.data).toMatchObject({
      contributed: 6,
      playerContributed: 6,
      npcContributed: 0,
      need: 6,
      have: 6,
      batch: 2,
      reward: 2 * SUPPLY_REWARD_PER_UNIT,
    });
    const board = supplyNoticeBoardView(view, CONTENT);
    const notice = board.notices.find((item) => item.slotId === GAP_ID)!;
    expect(notice).toMatchObject({
      status: 'filled',
      active: false,
      order: 'delivered',
      contributed: 6,
      canDeliver: false,
    });
    expect(board.activeOrder).toBeNull();
    // 第三次交货跨月到 3 月并完成月结，感谢信应已即时入箱并到期为 unread。
    const thanks = thanksLetters(state);
    expect(thanks).toHaveLength(1);
    expect(thanks[0]).toMatchObject({ from: 'yaochenzi', status: 'unread' });
    expect(thanks[0]?.text).toContain('你送来的6份');
    expect(thanks[0]?.text).toContain('药已入炉');

    const before = JSON.stringify(state);
    const rejected = act(state, 'do_supply_deliver', [GAP_ID]);
    expect(JSON.stringify(rejected.state)).toBe(before);
    const again = act(rejected.state, 'do_supply_deliver', [GAP_ID]);
    expect(JSON.stringify(again.state)).toBe(before);
    state = advance(state, 6);
    expect(thanksLetters(state)).toHaveLength(1);
  });

  it('NPC 已补后玩家再交：supply_deliver 与 supply_filled_by_player 都记清双方份数', () => {
    // 1) 10 份缺口，3 月 NPC 已补 2 份；玩家再交一批仍是 supply_deliver，摘要不冒领 NPC 的 2 份。
    let state = customGapState(2, 0, 10);
    state = act(state, 'do_supply_accept', [GAP_ID]).state;
    state = advance(state, 3); // 3 月，have 2
    const openView = toLegacyView(state);
    expect(
      supplyNoticeBoardView(openView, CONTENT).notices.find((item) => item.slotId === GAP_ID),
    ).toMatchObject({ status: 'open', active: true, order: 'accepted', have: 2 });
    state = act(state, 'do_supply_deliver', [GAP_ID]).state;
    const partial = readLedger(toLegacyView(state)).detail.find(
      (row) => row.id === `ledger:supply_deliver:${GAP_ID}:2`,
    )!;
    expect(partial.kind).toBe('supply_deliver');
    expect(partial.summary).toContain('你累计交2份');
    expect(partial.summary).toContain('葛老根此前补了2份');
    expect(partial.summary).not.toContain('你交了4份');
    expect(partial.data).toMatchObject({
      playerContributed: 2,
      npcContributed: 2,
      contributed: 2,
      have: 4,
      need: 10,
    });

    // 2) 6 份缺口，4 月 NPC 已补 4 份；玩家交最后 2 份，只谢这 2 份。
    let finishing = openMonth();
    finishing = act(finishing, 'do_supply_accept', [GAP_ID]).state;
    finishing = advance(finishing, 6); // 4 月，have 4
    expect(
      supplyNoticeBoardView(toLegacyView(finishing), CONTENT).notices.find(
        (item) => item.slotId === GAP_ID,
      ),
    ).toMatchObject({ status: 'open', active: true, order: 'accepted', have: 4 });
    finishing = act(finishing, 'do_supply_deliver', [GAP_ID]).state;
    const entry = readLedger(toLegacyView(finishing)).detail.find(
      (row) => row.id === `ledger:supply_deliver:${GAP_ID}:2`,
    )!;
    expect(entry.kind).toBe('supply_filled_by_player');
    expect(entry.summary).toContain('你交了2份');
    expect(entry.summary).toContain('葛老根此前补了4份');
    expect(entry.summary).not.toContain('你把6份');
    expect(entry.data).toMatchObject({
      playerContributed: 2,
      npcContributed: 4,
      contributed: 2,
      have: 6,
      need: 6,
    });
    let thanks = thanksLetters(finishing);
    expect(thanks).toHaveLength(1);
    expect(thanks[0]).toMatchObject({ from: 'yaochenzi', status: 'transit' });
    expect(thanks[0]?.text).toContain('你送来的2份');
    expect(thanks[0]?.text).not.toContain('6份');
    finishing = advance(finishing, 2); // 到 5 月月初，信件随月结转为已送达
    thanks = thanksLetters(finishing);
    expect(thanks).toHaveLength(1);
    expect(thanks[0]).toMatchObject({ from: 'yaochenzi', status: 'unread' });
    expect(thanks[0]?.text).toContain('你送来的2份');
  });

  it('玩家只交一批后到期：保留真实交付与报酬，缺口记玩家 2 + NPC 6，槽位收束后拒交且无感谢信', () => {
    let state = customGapState(2, 0, 10);
    state = act(state, 'do_supply_accept', [GAP_ID]).state;
    const stonesBeforeDeliver = Number(toLegacyView(state).stones);
    const delivered = act(state, 'do_supply_deliver', [GAP_ID]);
    state = delivered.state;
    const stonesAfterDeliver = Number(toLegacyView(state).stones);
    const bagAfterDeliver = (toLegacyView(state).bagMat as Record<string, number>).buqiCao;
    expect(stonesAfterDeliver - stonesBeforeDeliver).toBe(2 * SUPPLY_REWARD_PER_UNIT);

    state = advance(state, 8); // 到 5 月：截止月，累计 2 + 6 = 8 < 10，到期收束
    const view = toLegacyView(state);
    const gap = readFocus(view).slots.find((slot) => slot.id === GAP_ID)!;
    expect(gap).toMatchObject({ status: 'expired', have: 8, need: 10 });
    // 真实历史：个人交货记录与已得报酬保留。
    expect(gap.playerOrder).toMatchObject({ status: 'delivered', contributed: 2 });
    // 同一起点、同一总旬数但不交货的对照：差值应恰为玩家已得的 2 份报酬与已交的 2 份材料。
    const control = advance(customGapState(2, 0, 10), 9);
    const controlView = toLegacyView(control);
    expect(Number(view.stones) - Number(controlView.stones)).toBe(2 * SUPPLY_REWARD_PER_UNIT);
    expect(
      Number((controlView.bagMat as Record<string, number>).buqiCao) -
        Number((view.bagMat as Record<string, number>).buqiCao),
    ).toBe(2);
    expect(bagAfterDeliver).toBe(4);

    const board = supplyNoticeBoardView(view, CONTENT);
    const notice = board.notices.find((item) => item.slotId === GAP_ID)!;
    expect(notice).toMatchObject({
      status: 'expired',
      active: false,
      order: 'delivered',
      contributed: 2,
      canAccept: false,
      canDeliver: false,
    });
    expect(notice.deliverReason).toContain('收束');
    expect(board.activeOrder).toBeNull();

    const expired = readLedger(view).detail.find((row) => row.id === `ledger:${GAP_ID}:expired`)!;
    expect(expired.kind).toBe('supply_expired');
    expect(expired.summary).toContain('你交了2份');
    expect(expired.summary).toContain('补了6份');
    expect(expired.summary).toContain('缺口仍差2份');
    expect(expired.data).toMatchObject({
      playerContributed: 2,
      npcContributed: 6,
      have: 8,
      need: 10,
    });
    expect(readLedger(view).detail.some((row) => row.id.startsWith('ledger:supply_deliver:'))).toBe(
      true,
    );

    const before = JSON.stringify(state);
    const rejected = act(state, 'do_supply_deliver', [GAP_ID]);
    expect(rejected.events.find((event) => event.type === 'notice')?.text).toContain('收束');
    expect(JSON.stringify(rejected.state)).toBe(before);
    expect(act(rejected.state, 'do_supply_deliver', [GAP_ID]).state).toEqual(rejected.state);
    expect(thanksLetters(state)).toEqual([]);
  });

  it('截止前一月末旬仍有效，进入截止月即收束；逾期未收束的旧槽位在规则层同样拒接拒交', () => {
    // 1) 截止月为 5 月：4 月末旬仍可交货，推进到 5 月才收束。
    let state = customGapState(2, 0, 10);
    state = act(state, 'do_supply_accept', [GAP_ID]).state;
    state = advance(state, 8); // 4 月末旬
    let view = toLegacyView(state);
    expect(view.month).toBe(4);
    expect(view.xun).toBe(2);
    let board = supplyNoticeBoardView(view, CONTENT);
    const notice = board.notices.find((item) => item.slotId === GAP_ID)!;
    expect(notice).toMatchObject({
      status: 'open',
      active: true,
      order: 'accepted',
      canDeliver: true,
      canAccept: false,
    });
    expect(board.activeOrder?.slotId).toBe(GAP_ID);
    const lastChance = act(state, 'do_supply_deliver', [GAP_ID]);
    expect(lastChance.events.some((event) => event.type === 'log')).toBe(true);
    state = lastChance.state;
    view = toLegacyView(state);
    expect(view.month).toBe(5);
    expect(readFocus(view).slots.find((slot) => slot.id === GAP_ID)?.status).toBe('expired');
    board = supplyNoticeBoardView(view, CONTENT);
    expect(board.activeOrder).toBeNull();
    expect(board.notices.find((item) => item.slotId === GAP_ID)?.canDeliver).toBe(false);

    // 2) 旧存档遗留：status 仍为 open、但年月已到 deadlineMonth —— 读侧不可当当前单，规则层直接拒。
    const stale = customGapState(5, 0, 6, {
      status: 'open',
      deadlineMonth: 5,
      playerOrder: { status: 'accepted', acceptedTurn: 1, contributed: 0 },
    });
    const staleView = toLegacyView(stale);
    const staleBoard = supplyNoticeBoardView(staleView, CONTENT);
    const staleNotice = staleBoard.notices.find((item) => item.slotId === GAP_ID)!;
    expect(staleNotice).toMatchObject({
      status: 'open',
      active: false,
      canAccept: false,
      canDeliver: false,
    });
    expect(staleNotice.acceptReason).toContain('逾期');
    expect(staleNotice.deliverReason).toContain('逾期');
    expect(staleBoard.activeOrder).toBeNull();
    const staleBefore = JSON.stringify(stale);
    const rejectedDeliver = act(stale, 'do_supply_deliver', [GAP_ID]);
    expect(rejectedDeliver.events.find((event) => event.type === 'notice')?.text).toContain('逾期');
    expect(JSON.stringify(rejectedDeliver.state)).toBe(staleBefore);
    const freshOrder = customGapState(5, 0, 6, { status: 'open', deadlineMonth: 5 });
    const rejectedAccept = act(freshOrder, 'do_supply_accept', [GAP_ID]);
    expect(rejectedAccept.events.find((event) => event.type === 'notice')?.text).toContain('逾期');
    expect(JSON.stringify(rejectedAccept.state)).toBe(JSON.stringify(freshOrder));
  });

  it('旧格式事件兼容：缺贡献字段的 supply_filled 不补发感谢信，旧玩家补满记录仅凭真实 contributed 发信', () => {
    const ledger = {
      version: 1,
      summaries: {},
      detail: [
        {
          id: 'ledger:old:filled',
          year: 388,
          month: 3,
          turn: 2,
          kind: 'supply_filled',
          region: 'qingyue',
          actorIds: ['yaochenzi', 'supplier'],
          summary: '旧事：药价回落。',
          data: { slotId: 'old:filled', need: 6, have: 6, contributed: 6 },
        },
        {
          id: 'ledger:old:player',
          year: 388,
          month: 3,
          turn: 2,
          kind: 'supply_filled_by_player',
          region: 'qingyue',
          actorIds: ['self', 'yaochenzi'],
          summary: '旧事：玩家交货。',
          data: { slotId: 'old:player', batch: 2, reward: 70, contributed: 2 },
        },
        {
          id: 'ledger:old:no-contrib',
          year: 388,
          month: 3,
          turn: 2,
          kind: 'supply_filled_by_player',
          region: 'qingyue',
          actorIds: ['self', 'yaochenzi'],
          summary: '旧事：无贡献字段。',
          data: { slotId: 'old:no-contrib' },
        },
      ],
    };
    let state = fresh({
      ...base,
      year: 388,
      month: 2,
      turn: 1,
      xun: 0,
      worldLedger: ledger,
    });
    state = advance(state, 3); // 3 月，触发月结对 turn=2 的旧事件
    const thanks = thanksLetters(state);
    expect(thanks.some((letter) => letter.id === 'letter:ledger:old:filled')).toBe(false);
    const oldPlayer = thanks.find((letter) => letter.id === 'letter:ledger:old:player');
    expect(oldPlayer).toBeDefined();
    expect(oldPlayer?.from).toBe('yaochenzi');
    expect(oldPlayer?.text).toContain('你送来的2份');
    expect(thanks.find((letter) => letter.id === 'letter:ledger:old:no-contrib')).toBeUndefined();
    expect(thanks).toHaveLength(1);
  });

  it('sect_meet 邀请不受影响：大比结算仍给夺魁者发邀约信', () => {
    const npcs = Object.fromEntries(
      qingyueNpcs(CONTENT).map((id) => [id, { met: true, alive: true, fav: 40, name: id }]),
    );
    const state = advance(fresh({ ...base, npcs, bagMat: {} }), 15); // 到 6 月
    const view = toLegacyView(state);
    const meet = readFocus(view).slots.find((slot) => slot.kind === 'sect_meet')!;
    expect(meet.status).toBe('resolved');
    expect(meet.champion).toBeTruthy();
    expect(meet.roster?.length ?? 0).toBeGreaterThanOrEqual(2);
    const entry = readLedger(view).detail.find(
      (row) => row.id === `ledger:qingyue_sect_meet:388:resolved`,
    )!;
    expect(entry.kind).toBe('sect_meet');
    const invite = readLetterBox(state.domains.event as Record<string, unknown>).letters.find(
      (letter) => letter.id === `letter:${entry.id}`,
    );
    expect(invite).toMatchObject({ kind: 'invite', from: meet.champion });
    expect(invite?.text).toContain('大比既了');
    // 同一趟里 NPC 自补的供药不产生感谢信。
    expect(thanksLetters(state)).toEqual([]);
  });
});
