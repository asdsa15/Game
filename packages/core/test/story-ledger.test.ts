import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  STORY_RULES_VERSION,
  STORY_UNKNOWN_CHOICE_TEXT,
  apply,
  canAskSupply,
  cmdAdvanceXun,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  emptyStoryLedger,
  gameView,
  hashState,
  isLoadableState,
  markStoryCommitmentUsed,
  migrateState,
  parseGameState,
  readFocus,
  readStoryLedger,
  recordStoryChoice,
  requiresCashSettlement,
  settleStoryCashOnlyForSupply,
  storyFollowUpRuleOf,
  storyFollowUps,
  storyLedgerRefusal,
  storyLedgerView,
  storyRulesInfo,
  toLegacyView,
  writeStoryLedger,
  type GameState,
  type StoryCommitment,
  type StoryLedger,
} from '../src/index.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';

/**
 * C1 测试：规则版本 / 选择账本 / 承诺后果 / 只读查询。
 *
 * 内容侧 followUps 先由本文件的 `STORY_CONTENT` 叠加提供（真实 NPC/地点 id、
 * 文本模板占位符）；内容表落地后 `STORY_CONTENT` 直接换成 CONTENT 即可，
 * 规则与断言不变。
 */
type FollowUpSpec = Record<string, unknown>;
const FOLLOW_UPS: Record<string, FollowUpSpec> = {
  qingyue_yaolu: {
    deliver: {
      kind: 'ask_supply',
      npcId: 'yaochenzi',
      placeId: 'yaowang_gate',
      months: 6,
      text: '{chapter}：{until}前可到{place}找{buyer}，先问供需。',
    },
    keep: {
      kind: 'cash_only',
      npcId: 'yaochenzi',
      placeId: 'yaowang_gate',
      orderKind: 'supply_gap',
      months: 6,
      text: '{chapter}：{until}前可到{place}找{buyer}，下一笔同类供药订单须先现结。',
    },
  },
};

function contentWithFollowUps(): typeof CONTENT {
  const chains = (CONTENT.EVENT_CHAINS as { id: string }[]).map((row) =>
    row.id in FOLLOW_UPS ? { ...row, followUps: FOLLOW_UPS[row.id] } : row,
  );
  return { ...CONTENT, EVENT_CHAINS: chains } as unknown as typeof CONTENT;
}

const STORY_CONTENT = contentWithFollowUps();
const options = () => ({ content: STORY_CONTENT, now: () => 0 });

type Dict = Record<string, unknown>;
const dict = (value: unknown): Dict =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : {};

function freshLegacy(overrides: Dict = {}): GameState {
  return migrateState(
    { ...(fixture.state as Dict), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'story' },
  );
}

/** 整局新开：createGame 打 v2 标记 → 选人创角 → 开始。 */
function freshV2(seed = 'story-seed'): GameState {
  let state = createGame({ seed, contentVersion: CONTENT_VERSION, now: 0 });
  state = apply(state, cmdCreate, { mode: 'random', preview: true }, options()).state;
  state = apply(state, cmdCreate, { mode: 'random', choiceIndex: 1 }, options()).state;
  return apply(state, cmdStart, undefined, options()).state;
}

/** 把状态摆到《青岳药路》收束一幕。 */
function atQingyueChoice(
  state: GameState,
  tweak: { stones?: number; merit?: number; karma?: number } = {},
): GameState {
  const next = structuredClone(state);
  const view = gameView(next);
  view.flags = { ...dict(view.flags), eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 } };
  if (tweak.stones !== undefined) view.stones = tweak.stones;
  if (tweak.merit !== undefined) view.merit = tweak.merit;
  if (tweak.karma !== undefined) view.karma = tweak.karma;
  return parseGameState(next);
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options());
}

function chooseQingyue(state: GameState, choiceId: 'deliver' | 'keep') {
  return run(state, 'do_chain', ['choose', choiceId]);
}

function advance(state: GameState, xun: number): GameState {
  let next = state;
  let left = xun;
  while (left > 0) {
    const step = Math.min(12, left);
    next = apply(next, cmdAdvanceXun, { n: step }, options()).state;
    left -= step;
  }
  return next;
}

/** economy-heavy 夹具 + v2 标记（仅测试内嫁接，用来验证 v2 规则与既有供药系统接合）。 */
function economyV2(overrides: Dict = {}, seed = 'story-supply'): GameState {
  const state = migrateState(
    {
      ...(fixture.state as Dict),
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      timed: null,
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed },
  );
  const meta = state.domains.meta as Dict;
  meta.storyRules = { version: STORY_RULES_VERSION };
  return parseGameState(state);
}

function flagOf(state: GameState, key: string): unknown {
  return dict(gameView(state).flags)[key];
}

function ledgerRaw(state: GameState): unknown {
  return dict(state.domains.meta).storyLedger;
}

function fakeCtx(state: GameState): CmdCtx {
  return {
    s: state,
    c: STORY_CONTENT as unknown as Readonly<Record<string, unknown>>,
    rng: { next: () => 0.5 } as unknown as CmdCtx['rng'],
    emit: () => {},
    now: () => 0,
  };
}

/** 测试读取账本用：要求账本可读（absent 视为空账本）；不可读直接抛，防止测试悄悄吞掉 P1 问题。 */
function ledgerOf(state: GameState): StoryLedger {
  const read = readStoryLedger(state);
  if (!read.ok) throw new Error(`账本不可读：${read.status} ${read.issue}`);
  return read.ledger;
}

function monthText(at: { year: number; month: number }): string {
  return `${at.year}年${at.month}月`;
}

function nextMonthOf(until: { year: number; month: number }): { year: number; month: number } {
  return until.month === 12
    ? { year: until.year + 1, month: 1 }
    : { year: until.year, month: until.month + 1 };
}

describe('C1 · 规则版本：新局 v2，旧档 legacy', () => {
  it('createGame 即打 v2 标记，创角与开始后仍保留', () => {
    const created = createGame({ seed: 'story-ver', contentVersion: CONTENT_VERSION, now: 0 });
    expect(storyRulesInfo(created)).toEqual({ version: STORY_RULES_VERSION, mode: 'v2' });
    expect(dict(created.domains.meta).storyRules).toEqual({ version: 2 });

    const started = freshV2('story-ver');
    expect(storyRulesInfo(started)).toEqual({ version: 2, mode: 'v2' });
    expect(ledgerRaw(started)).toBeUndefined();
    expect(isLoadableState(started)).toBe(true);
  });

  it('旧档（无标记）一律 legacy：不写标记、不产生账本与承诺栏目', () => {
    const legacy = freshLegacy();
    expect(storyRulesInfo(legacy)).toEqual({ version: 1, mode: 'legacy' });
    expect(dict(legacy.domains.meta).storyRules).toBeUndefined();
    expect(isLoadableState(legacy)).toBe(true);
    const view = storyLedgerView(legacy, STORY_CONTENT);
    expect(view.rules).toEqual({ version: 1, mode: 'legacy' });
    expect(view.choices).toEqual([]);
    expect(view.commitments).toEqual([]);
    expect(canAskSupply(legacy)).toBe(false);
    expect(requiresCashSettlement(legacy)).toBe(false);
    expect(storyFollowUps(legacy, STORY_CONTENT)).toEqual([]);
  });

  it('旧档仅有 eventChainDone 时只返回“已了结，选择与净变不明”，不按余额/功德反猜', () => {
    const legacy = freshLegacy({
      stones: 9876,
      merit: 77,
      karma: 5,
      flags: { eventChainDone: ['qingyue_yaolu', 'qingfu'] },
    });
    const view = storyLedgerView(legacy, STORY_CONTENT);
    expect(view.rules.mode).toBe('legacy');
    expect(view.commitments).toEqual([]);
    expect(view.choices).toEqual([
      {
        chapterId: 'qingyue_yaolu',
        chapterTitle: '青岳药路',
        resolved: false,
        choiceId: null,
        choiceLabel: null,
        at: null,
        deltas: null,
        legacyUnknown: true,
        summary: STORY_UNKNOWN_CHOICE_TEXT,
      },
      {
        chapterId: 'qingfu',
        chapterTitle: '青蚨引',
        resolved: false,
        choiceId: null,
        choiceLabel: null,
        at: null,
        deltas: null,
        legacyUnknown: true,
        summary: STORY_UNKNOWN_CHOICE_TEXT,
      },
    ]);
    expect(view.choices[0]!.summary).toBe('已了结，选择与净变不明');
    expect(storyFollowUps(legacy, STORY_CONTENT)).toEqual([]);
    expect(ledgerRaw(legacy)).toBeUndefined();
  });

  it('旧档进行收束仍按旧规则给奖励，但不写账本、不产生承诺', () => {
    const legacy = atQingyueChoice(freshLegacy({ merit: 0, stones: 50, karma: 0 }));
    expect(storyRulesInfo(legacy).mode).toBe('legacy');
    const done = chooseQingyue(legacy, 'deliver').state;
    expect(Number(gameView(done).merit)).toBe(10);
    expect(Number(gameView(done).stones)).toBe(50);
    expect(Number(gameView(done).karma)).toBe(0);
    expect(flagOf(done, 'eventChainDone')).toEqual(['qingyue_yaolu']);
    expect(ledgerRaw(done)).toBeUndefined();
    expect(ledgerOf(done).choices).toEqual([]);
    expect(canAskSupply(done, 'yaochenzi')).toBe(false);
    expect(requiresCashSettlement(done)).toBe(false);
    expect(requiresCashSettlement(done, 'supply_gap')).toBe(false);
    expect(storyFollowUps(done, STORY_CONTENT)).toEqual([]);
    const view = storyLedgerView(done, STORY_CONTENT);
    expect(view.choices).toHaveLength(1);
    expect(view.choices[0]).toMatchObject({
      chapterId: 'qingyue_yaolu',
      resolved: false,
      choiceId: null,
      deltas: null,
      summary: STORY_UNKNOWN_CHOICE_TEXT,
      legacyUnknown: true,
    });
  });

  it('旧档真实供药成交也不写 C1 账本（不追溯补齐规则）', () => {
    let state = freshLegacy({
      stones: 100,
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      timed: null,
      timedDone: {},
      bagMat: { buqiCao: 6 },
      npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
    });
    state = advance(state, 3);
    const slotId = readFocus(toLegacyView(state)).slots[0]!.id;
    state = run(state, 'do_supply_accept', [slotId]).state;
    const stonesBefore = Number(gameView(state).stones);
    state = run(state, 'do_supply_deliver', [slotId]).state;
    expect(ledgerRaw(state)).toBeUndefined();
    expect(Number(gameView(state).stones)).toBe(stonesBefore + 70);
  });
});

describe('C1 · 选择账本：只写一次、记实际净增量、可重放', () => {
  it('deliver：记下真实时间与实际净增（功德 +10），并产生 ask_supply 守约承诺', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const at = {
      turn: start.meta.turn,
      year: start.meta.year,
      month: start.meta.month,
      xun: start.meta.xun,
    };
    const result = chooseQingyue(start, 'deliver');
    const after = result.state;

    expect(Number(gameView(after).stones)).toBe(50);
    expect(Number(gameView(after).merit)).toBe(10);
    expect(Number(gameView(after).karma)).toBe(0);
    expect(flagOf(after, 'eventChainDone')).toEqual(['qingyue_yaolu']);
    expect(flagOf(after, 'eventChain')).toBeUndefined();

    const ledger = ledgerOf(after);
    expect(ledger.version).toBe(1);
    expect(ledger.choices).toEqual([
      {
        id: 'choice:qingyue_yaolu',
        chapterId: 'qingyue_yaolu',
        chapterTitle: '青岳药路',
        choiceId: 'deliver',
        choiceLabel: '照数交付',
        at,
        deltas: { stones: 0, merit: 10, karma: 0, insightXp: 0 },
      },
    ]);
    expect(ledger.commitments).toHaveLength(1);
    const commitment = ledger.commitments[0]!;
    expect(commitment).toMatchObject({
      id: 'commitment:qingyue_yaolu',
      chapterId: 'qingyue_yaolu',
      choiceId: 'deliver',
      kind: 'ask_supply',
      npcId: 'yaochenzi',
      npcName: '药尘子',
      placeId: 'yaowang_gate',
      placeName: '药王谷口',
      orderKind: null,
      status: 'active',
      closedAt: null,
      closedBy: null,
    });
    expect(commitment.until).toEqual({ year: at.year, month: at.month + 5 });

    // 承诺后果可查询
    expect(canAskSupply(after)).toBe(true);
    expect(canAskSupply(after, 'yaochenzi')).toBe(true);
    expect(canAskSupply(after, 'liusanniang')).toBe(false);
    expect(requiresCashSettlement(after)).toBe(false);

    const view = storyLedgerView(after, STORY_CONTENT);
    expect(view.rules.mode).toBe('v2');
    expect(view.choices).toEqual([
      expect.objectContaining({
        chapterId: 'qingyue_yaolu',
        resolved: true,
        choiceId: 'deliver',
        choiceLabel: '照数交付',
        at,
        deltas: { stones: 0, merit: 10, karma: 0, insightXp: 0 },
        legacyUnknown: false,
      }),
    ]);
    const cView = view.commitments[0]!;
    expect(cView).toMatchObject({
      kind: 'ask_supply',
      status: 'active',
      npcId: 'yaochenzi',
      npcName: '药尘子',
      npcRole: '药王谷口守谷药师',
      placeId: 'yaowang_gate',
      placeName: '药王谷口',
      untilLabel: monthText(commitment.until),
      promptOpen: true,
      canAskSupply: true,
      requiresCashSettlement: false,
    });
    expect(cView.prompt).toBe(
      `青岳药路：${monthText(commitment.until)}前可到药王谷口找药尘子，先问供需。`,
    );
    expect(cView.prompt).not.toMatch(/[{}]/);

    const followUps = storyFollowUps(after, STORY_CONTENT);
    expect(followUps).toHaveLength(1);
    expect(followUps[0]).toMatchObject({
      commitmentId: 'commitment:qingyue_yaolu',
      kind: 'ask_supply',
      chapterId: 'qingyue_yaolu',
      chapterTitle: '青岳药路',
      npcId: 'yaochenzi',
      npcName: '药尘子',
      npcRole: '药王谷口守谷药师',
      placeId: 'yaowang_gate',
      placeName: '药王谷口',
      until: commitment.until,
      text: `青岳药路：${monthText(commitment.until)}前可到药王谷口找药尘子，先问供需。`,
      canAskSupply: true,
      requiresCashSettlement: false,
    });
  });

  it('keep：记下真实净增（灵石 +120、业力 +8），产生 cash_only 现结承诺', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const at = {
      turn: start.meta.turn,
      year: start.meta.year,
      month: start.meta.month,
      xun: start.meta.xun,
    };
    const after = chooseQingyue(start, 'keep').state;

    expect(Number(gameView(after).stones)).toBe(170);
    expect(Number(gameView(after).merit)).toBe(0);
    expect(Number(gameView(after).karma)).toBe(8);

    const ledger = ledgerOf(after);
    expect(ledger.choices).toEqual([
      expect.objectContaining({
        chapterId: 'qingyue_yaolu',
        choiceId: 'keep',
        choiceLabel: '私留一半',
        at,
        deltas: { stones: 120, merit: 0, karma: 8, insightXp: 0 },
      }),
    ]);
    expect(ledger.commitments).toHaveLength(1);
    expect(ledger.commitments[0]).toMatchObject({
      id: 'commitment:qingyue_yaolu',
      kind: 'cash_only',
      orderKind: 'supply_gap',
      npcId: 'yaochenzi',
      npcName: '药尘子',
      placeId: 'yaowang_gate',
      placeName: '药王谷口',
      status: 'active',
    });
    expect(ledger.commitments[0]!.until).toEqual({ year: at.year, month: at.month + 5 });

    expect(canAskSupply(after)).toBe(false);
    expect(canAskSupply(after, 'yaochenzi')).toBe(false);
    expect(requiresCashSettlement(after)).toBe(true);
    expect(requiresCashSettlement(after, 'supply_gap')).toBe(true);
    expect(requiresCashSettlement(after, 'other_kind')).toBe(false);

    const followUps = storyFollowUps(after, STORY_CONTENT);
    expect(followUps).toHaveLength(1);
    expect(followUps[0]).toMatchObject({
      commitmentId: 'commitment:qingyue_yaolu',
      kind: 'cash_only',
      npcId: 'yaochenzi',
      npcName: '药尘子',
      placeId: 'yaowang_gate',
      placeName: '药王谷口',
      canAskSupply: false,
      requiresCashSettlement: true,
      text: `青岳药路：${monthText({ year: at.year, month: at.month + 5 })}前可到药王谷口找药尘子，下一笔同类供药订单须先现结。`,
    });
  });

  it('同一收束命令重复执行抛错且不重复发奖（第一重：done 状态）', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const once = chooseQingyue(start, 'keep').state;
    const stones = Number(gameView(once).stones);
    const karma = Number(gameView(once).karma);
    const ledgerBefore = structuredClone(ledgerOf(once));

    expect(() => chooseQingyue(once, 'keep')).toThrow(/没有未了的因果/);
    expect(Number(gameView(once).stones)).toBe(stones);
    expect(Number(gameView(once).karma)).toBe(karma);
    expect(ledgerOf(once)).toEqual(ledgerBefore);
  });

  it('把已了结的链重新嫁接回来（无 done 标记）也被账本幂等锁挡住，不二次结算', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const once = chooseQingyue(start, 'deliver').state;
    const merit = Number(gameView(once).merit);
    const ledgerBefore = structuredClone(ledgerOf(once));

    // 伪装成“还在收束一幕、且 done 里没有它”：只剩账本锁可挡
    const forged = structuredClone(once);
    const view = gameView(forged);
    view.flags = { eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 }, eventChainDone: [] };
    const forgedState = parseGameState(forged);
    expect(() => chooseQingyue(forgedState, 'deliver')).toThrow(/已经收束，不能重复结算/);
    expect(Number(gameView(forgedState).merit)).toBe(merit);
    expect(ledgerOf(forgedState)).toEqual(ledgerBefore);

    // 即使 done 还在，也先被 done 状态挡住
    const forgedDone = structuredClone(once);
    const view2 = gameView(forgedDone);
    view2.flags = {
      eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 },
      eventChainDone: ['qingyue_yaolu'],
    };
    expect(() => chooseQingyue(parseGameState(forgedDone), 'deliver')).toThrow(/已经了结/);
  });

  it('规则层幂等锁本身：同章节第二次 recordStoryChoice 直接 no-op；legacy 不落账', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const first = structuredClone(start);
    const written = recordStoryChoice(fakeCtx(first), {
      chapterId: 'qingyue_yaolu',
      chapterTitle: '青岳药路',
      choiceId: 'keep',
      choiceLabel: '私留一半',
      deltas: { stones: 120, merit: 0, karma: 8, insightXp: 0 },
      followUp: null,
    });
    expect(written?.choices).toHaveLength(1);
    expect(ledgerOf(first).choices[0]!.choiceId).toBe('keep');
    const snapshot = structuredClone(first);

    // 同章节再来一次（哪怕换选项、换增量）：不改账、不追加、不返回新账本
    const again = recordStoryChoice(fakeCtx(first), {
      chapterId: 'qingyue_yaolu',
      chapterTitle: '青岳药路',
      choiceId: 'deliver',
      choiceLabel: '照数交付',
      deltas: { stones: 999, merit: 999, karma: 0, insightXp: 0 },
      followUp: {
        kind: 'ask_supply',
        npcId: 'yaochenzi',
        placeId: 'yaowang_gate',
        orderKind: null,
        months: 6,
        text: 'x',
      },
    });
    expect(again).toBeNull();
    expect(first).toEqual(snapshot);
    expect(ledgerOf(first).choices).toHaveLength(1);
    expect(ledgerOf(first).commitments).toEqual([]);

    // legacy：即使强行调用也不落账
    const legacy = atQingyueChoice(freshLegacy());
    expect(
      recordStoryChoice(fakeCtx(legacy), {
        chapterId: 'qingyue_yaolu',
        chapterTitle: '青岳药路',
        choiceId: 'keep',
        choiceLabel: '私留一半',
        deltas: { stones: 120, merit: 0, karma: 8, insightXp: 0 },
        followUp: null,
      }),
    ).toBeNull();
    expect(ledgerRaw(legacy)).toBeUndefined();
  });

  it('同一快照重放：结果确定且不重复领奖；从同 seed+同命令重放整局状态一致', () => {
    const snapshot = atQingyueChoice(freshV2('story-replay'), { stones: 50, merit: 0, karma: 0 });
    const clone = structuredClone(snapshot);
    const a = chooseQingyue(snapshot, 'keep').state;
    const b = chooseQingyue(clone, 'keep').state;
    expect(hashState(a)).toBe(hashState(b));
    expect(a).toEqual(b);
    expect(Number(gameView(a).stones)).toBe(170);
    expect(ledgerOf(a).choices).toHaveLength(1);

    // 再从旧快照重放一次，仍然只领一次
    const c = chooseQingyue(clone, 'keep').state;
    expect(hashState(c)).toBe(hashState(a));
    expect(Number(gameView(c).stones)).toBe(170);

    // 整局脚本重放：同 seed + 同命令 → 同状态哈希
    const script = (): GameState => {
      let state = atQingyueChoice(freshV2('story-replay'), { stones: 50, merit: 0, karma: 0 });
      state = chooseQingyue(state, 'keep').state;
      state = advance(state, 3);
      return state;
    };
    expect(hashState(script())).toBe(hashState(script()));

    // 续档（序列化→再读）后结果仍确定，再收另一章只追加一次
    const continued = parseGameState(structuredClone(a));
    const next = atQingyueChoice(continued);
    next.meta.turn = 2;
    const withQingfu = (() => {
      const forged = structuredClone(next);
      const view = gameView(forged);
      view.flags = {
        eventChainDone: ['qingyue_yaolu'],
        eventChain: { id: 'qingfu', step: 4, startedAt: 0 },
      };
      return parseGameState(forged);
    })();
    const twice = run(withQingfu, 'do_chain', ['choose', 'return']).state;
    expect(ledgerOf(twice).choices.map((entry) => entry.chapterId)).toEqual([
      'qingyue_yaolu',
      'qingfu',
    ]);
  });
});

describe('C1 · 只读查询与状态校验', () => {
  it('账本/视图/后续对象查询不修改状态，返回值可随意改也不影响状态', () => {
    const state = chooseQingyue(atQingyueChoice(freshV2(), { stones: 50 }), 'deliver').state;
    const beforeHash = hashState(state);
    const beforeClone = structuredClone(state);

    const view = storyLedgerView(state, STORY_CONTENT);
    const followUps = storyFollowUps(state, STORY_CONTENT);
    expect(canAskSupply(state, 'yaochenzi')).toBe(true);
    expect(requiresCashSettlement(state)).toBe(false);
    expect(ledgerOf(state).choices).toHaveLength(1);

    expect(hashState(state)).toBe(beforeHash);
    expect(state).toEqual(beforeClone);

    // 调用方改返回值不应该影响账本
    view.choices[0]!.choiceId = 'tampered';
    view.choices[0]!.deltas!.merit = 9999;
    view.commitments[0]!.npcName = 'tampered';
    view.commitments[0]!.status = 'settled';
    followUps[0]!.text = 'tampered';
    expect(hashState(state)).toBe(beforeHash);

    const again = storyLedgerView(state, STORY_CONTENT);
    expect(again.choices[0]!.choiceId).toBe('deliver');
    expect(again.choices[0]!.deltas!.merit).toBe(10);
    expect(again.commitments[0]!.npcName).toBe('药尘子');
    expect(again.commitments[0]!.status).toBe('active');
    expect(storyFollowUps(state, STORY_CONTENT)[0]!.text).toContain('药尘子');
  });

  it('状态校验/迁移接受新字段；畸形标记或畸形账本被拒', () => {
    const v2 = chooseQingyue(atQingyueChoice(freshV2()), 'deliver').state;
    expect(() => parseGameState(structuredClone(v2))).not.toThrow();
    expect(isLoadableState(v2)).toBe(true);

    // migrateState 保留标记与账本
    const migrated = migrateState(structuredClone(v2), {
      contentVersion: CONTENT_VERSION,
      savedAt: 0,
      from: 'v5',
      seed: 'story-seed',
    });
    expect(storyRulesInfo(migrated)).toEqual({ version: 2, mode: 'v2' });
    expect(ledgerOf(migrated)).toEqual(ledgerOf(v2));

    // 畸形标记
    const badMarker = structuredClone(v2);
    (badMarker.domains.meta as Dict).storyRules = { version: 0 };
    expect(isLoadableState(badMarker)).toBe(false);
    expect(() => parseGameState(badMarker)).toThrow(/storyRules/);
    const badMarker2 = structuredClone(v2);
    (badMarker2.domains.meta as Dict).storyRules = 'v2';
    expect(isLoadableState(badMarker2)).toBe(false);

    // 畸形账本（缺字段 / 版本非正整数）
    const badLedger = structuredClone(v2);
    const raw = structuredClone(dict((badLedger.domains.meta as Dict).storyLedger));
    delete (raw.choices as Dict[])[0]!.at;
    (badLedger.domains.meta as Dict).storyLedger = raw;
    expect(isLoadableState(badLedger)).toBe(false);
    expect(() => parseGameState(badLedger)).toThrow(/storyLedger/);
    const badLedger2 = structuredClone(v2);
    (badLedger2.domains.meta as Dict).storyLedger = { version: 0 };
    expect(isLoadableState(badLedger2)).toBe(false);

    // 未来版本：更高整数版本号允许加载，但内核不把它当作 v2 解读
    const future = structuredClone(v2);
    (future.domains.meta as Dict).storyRules = { version: 3 };
    expect(isLoadableState(future)).toBe(true);
    expect(storyRulesInfo(future)).toEqual({ version: 3, mode: 'unsupported' });
    expect(canAskSupply(future)).toBe(false);
    expect(requiresCashSettlement(future)).toBe(false);
    expect(storyLedgerView(future, STORY_CONTENT).commitments).toEqual([]);
    // 账本版本高于本内核：允许加载（前向兼容），但读取必须显式标不可读、不冒充空账本
    const futureLedger = structuredClone(v2);
    (futureLedger.domains.meta as Dict).storyLedger = { version: 99, payload: true };
    expect(isLoadableState(futureLedger)).toBe(true);
    const futureRead = readStoryLedger(futureLedger);
    expect(futureRead).toMatchObject({ ok: false, status: 'unsupported' });
    expect(futureRead.ok ? '' : futureRead.issue).toContain('99');
    const futureView = storyLedgerView(futureLedger, STORY_CONTENT);
    expect(futureView).toMatchObject({ ledgerStatus: 'unsupported', commitments: [] });
    expect(futureView.ledgerIssue).toContain('99');
  });

  it('storyFollowUpRuleOf：只认内容表里完整的结构化规则，不完整/未知返回 null', () => {
    const row = (STORY_CONTENT.EVENT_CHAINS as { id: string }[]).find(
      (item) => item.id === 'qingyue_yaolu',
    );
    expect(storyFollowUpRuleOf(row, 'deliver')).toMatchObject({
      kind: 'ask_supply',
      npcId: 'yaochenzi',
      placeId: 'yaowang_gate',
      months: 6,
    });
    expect(storyFollowUpRuleOf(row, 'keep')).toMatchObject({
      kind: 'cash_only',
      orderKind: 'supply_gap',
      months: 6,
    });
    expect(storyFollowUpRuleOf(row, 'no_such_choice')).toBeNull();
    expect(storyFollowUpRuleOf({ id: 'x' }, 'deliver')).toBeNull();
    expect(
      storyFollowUpRuleOf(
        { followUps: { a: { kind: 'ask_supply', npcId: '', placeId: 'x' } } },
        'a',
      ),
    ).toBeNull();
    expect(
      storyFollowUpRuleOf(
        { followUps: { a: { kind: 'unknown_kind', npcId: 'n', placeId: 'x' } } },
        'a',
      ),
    ).toBeNull();
    // 未配置 followUps 的章节选择只记事实、不造承诺
    const qingfu = (STORY_CONTENT.EVENT_CHAINS as { id: string }[]).find(
      (item) => item.id === 'qingfu',
    );
    expect(storyFollowUpRuleOf(qingfu, 'return')).toBeNull();
  });
});

describe('C1 · 承诺恢复：真实现货交易后才解除 cash_only', () => {
  const supplyBase = {
    stones: 100,
    bagMat: { buqiCao: 6 },
    npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
  };

  it('keep 之后：提示窗口过期不再提醒，但现结条件仍在；一次真实供药交货后恢复', () => {
    let state = economyV2({
      ...supplyBase,
      flags: { eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 } },
    });
    state = chooseQingyue(state, 'keep').state;
    expect(requiresCashSettlement(state)).toBe(true);
    expect(storyFollowUps(state, STORY_CONTENT)).toHaveLength(1);

    // 期限过后：提示消失，但现结条件不消失
    const until = ledgerOf(state).commitments[0]!.until;
    const past = structuredClone(state);
    const after = nextMonthOf(until);
    past.meta.year = after.year;
    past.meta.month = after.month;
    const pastState = parseGameState(past);
    // 仍处于期限内（当月）时提示还在；越过期限后 prompt 为空、still 须现结
    const stillIn = structuredClone(state);
    stillIn.meta.year = until.year;
    stillIn.meta.month = until.month;
    const stillInState = parseGameState(stillIn);
    expect(storyFollowUps(stillInState, STORY_CONTENT)).toHaveLength(1);

    const expiredView = storyLedgerView(pastState, STORY_CONTENT);
    expect(expiredView.commitments[0]).toMatchObject({
      kind: 'cash_only',
      status: 'active',
      promptOpen: false,
      prompt: null,
      requiresCashSettlement: true,
    });
    expect(storyFollowUps(pastState, STORY_CONTENT)).toEqual([]);
    expect(requiresCashSettlement(pastState, 'supply_gap')).toBe(true);
    // 查询不改状态
    expect(ledgerOf(pastState).choices).toHaveLength(1);
    expect(ledgerOf(pastState).commitments[0]!.status).toBe('active');

    // 真实现货交易：推进到二月，供药缺口打开 → 接单 → 交货
    state = advance(state, 3);
    const slot = readFocus(toLegacyView(state)).slots[0]!;
    expect(slot.kind).toBe('supply_gap');
    expect(slot.status).toBe('open');
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(true);
    state = run(state, 'do_supply_accept', [slot.id]).state;
    const stonesBefore = Number(gameView(state).stones);
    state = run(state, 'do_supply_deliver', [slot.id]).state;

    // 真实现货已入账：灵石 +70
    const afterView = toLegacyView(state);
    expect(Number(afterView.stones)).toBe(stonesBefore + 70);
    const ledgerAfter = ledgerOf(state);
    expect(ledgerAfter.commitments[0]).toMatchObject({
      kind: 'cash_only',
      status: 'settled',
      closedBy: { kind: 'supply_deliver', slotId: slot.id, batch: 2, reward: 70 },
    });
    expect(ledgerAfter.commitments[0]!.closedAt).not.toBeNull();
    expect(requiresCashSettlement(state)).toBe(false);
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(false);
    expect(ledgerAfter.choices).toHaveLength(1);
    expect(storyFollowUps(state, STORY_CONTENT)).toEqual([]);
    expect(storyLedgerView(state, STORY_CONTENT).commitments[0]).toMatchObject({
      status: 'settled',
      prompt: null,
      requiresCashSettlement: false,
    });
    // 承诺关闭是持久化的：再读一次状态（序列化克隆）仍为 settled
    expect(ledgerOf(parseGameState(structuredClone(state))).commitments[0]!.status).toBe('settled');
  });

  it('deliver 之后：ask_supply 到期即失效；可问供给买家身故则不可用；used 迁移是纯函数', () => {
    const start = atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 });
    const asked = chooseQingyue(start, 'deliver').state;
    const ledger = ledgerOf(asked);
    const commitment = ledger.commitments[0]!;
    expect(commitment.kind).toBe('ask_supply');
    expect(commitment.until).toEqual({ year: start.meta.year, month: start.meta.month + 5 });

    // 到期：可问供给失效，承诺展示为 expired（不写回存储态）
    const expired = structuredClone(asked);
    const after = nextMonthOf(commitment.until);
    expired.meta.year = after.year;
    expired.meta.month = after.month;
    const expiredState = parseGameState(expired);
    expect(storyRulesInfo(expiredState).mode).toBe('v2');
    expect(canAskSupply(expiredState, 'yaochenzi')).toBe(false);
    expect(ledgerOf(expiredState).commitments[0]!.status).toBe('active');
    const expiredView = storyLedgerView(expiredState, STORY_CONTENT);
    expect(expiredView.commitments[0]).toMatchObject({
      status: 'expired',
      promptOpen: false,
      prompt: null,
      canAskSupply: false,
    });
    expect(storyFollowUps(expiredState, STORY_CONTENT)).toEqual([]);

    // 买家已知身故：不可再问供需
    const dead = structuredClone(asked);
    gameView(dead).npcs = {
      yaochenzi: { met: true, alive: false, fav: 40, name: '药尘子', life: { state: 'fallen' } },
    };
    const deadState = parseGameState(dead);
    expect(canAskSupply(deadState, 'yaochenzi')).toBe(false);
    expect(storyFollowUps(deadState, STORY_CONTENT)).toEqual([]);

    // 纯状态迁移：问过之后标 used（C2 命令可直接调用），原账本不变
    const at = { turn: 3, year: commitment.until.year, month: commitment.until.month, xun: 0 };
    const usedLedger = markStoryCommitmentUsed(ledger, commitment.id, at);
    expect(ledgerOf(asked).commitments[0]!.status).toBe('active');
    expect(usedLedger.commitments[0]).toMatchObject({
      status: 'used',
      closedAt: at,
      closedBy: { kind: 'ask_supply' },
    });
    // 不可重复标 used / 不存在的 id 原样返回
    expect(markStoryCommitmentUsed(usedLedger, commitment.id, at)).toBe(usedLedger);
    expect(markStoryCommitmentUsed(ledger, 'commitment:none', at)).toBe(ledger);

    const usedState = structuredClone(asked);
    (usedState.domains.meta as Dict).storyLedger = usedLedger;
    expect(canAskSupply(parseGameState(usedState), 'yaochenzi')).toBe(false);
  });
});

describe('C1 · P1：账本损坏/未知版本不猜、不覆盖原块', () => {
  function corruptedV2(): { good: GameState; bad: GameState; raw: Dict } {
    const good = chooseQingyue(
      atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 }),
      'deliver',
    ).state;
    const bad = structuredClone(good);
    const raw = structuredClone(dict((bad.domains.meta as Dict).storyLedger));
    delete (raw.choices as Dict[])[0]!.at;
    (bad.domains.meta as Dict).storyLedger = raw;
    return { good, bad, raw };
  }

  it('损坏账本：读取显式失败（不冒充空账本），查询标 corrupt，写回/追加/清结全部被拒，原块逐字节保留', () => {
    const { bad, raw } = corruptedV2();
    const rawBefore = structuredClone(raw);
    const hashBefore = hashState(bad);

    const read = readStoryLedger(bad);
    expect(read.ok).toBe(false);
    expect(read).toMatchObject({ ok: false, status: 'corrupt' });
    expect(read.ok ? '' : read.issue).toMatch(/storyLedger/);

    // 只读查询：显式报出 corrupt + issue；不把不可读当成“没有历史”；不提供任何特权/承诺
    const view = storyLedgerView(bad, STORY_CONTENT);
    expect(view.ledgerStatus).toBe('corrupt');
    expect(view.ledgerIssue).toBeTruthy();
    expect(view.commitments).toEqual([]);
    expect(canAskSupply(bad)).toBe(false);
    expect(requiresCashSettlement(bad)).toBe(false);
    expect(storyFollowUps(bad, STORY_CONTENT)).toEqual([]);
    // 查询本身不改状态
    expect(hashState(bad)).toBe(hashBefore);

    // 覆盖写被拒：writeStoryLedger 返回 false，原块不变
    expect(writeStoryLedger(bad, emptyStoryLedger())).toBe(false);
    expect(dict(bad.domains.meta).storyLedger).toEqual(rawBefore);
    // 追加写被拒：recordStoryChoice 返回 null，原块不变
    expect(
      recordStoryChoice(fakeCtx(bad), {
        chapterId: 'qingfu',
        chapterTitle: '青蚨引',
        choiceId: 'return',
        choiceLabel: '归还',
        deltas: { stones: 0, merit: 0, karma: 0, insightXp: 0 },
        followUp: null,
      }),
    ).toBeNull();
    expect(dict(bad.domains.meta).storyLedger).toEqual(rawBefore);
    // 实货清结钩子也不动原块
    expect(
      settleStoryCashOnlyForSupply(fakeCtx(bad), {
        orderKind: 'supply_gap',
        slotId: 'slot-x',
        batch: 2,
        reward: 70,
      }),
    ).toEqual([]);
    expect(dict(bad.domains.meta).storyLedger).toEqual(rawBefore);
    expect(storyLedgerRefusal(bad)).toMatch(/选择账本不可读（corrupt/);
    expect(hashState(bad)).toBe(hashBefore);

    // 非对象原块同样显式 corrupt
    const notObject = structuredClone(freshV2());
    (notObject.domains.meta as Dict).storyLedger = 'oops';
    expect(readStoryLedger(notObject)).toMatchObject({ ok: false, status: 'corrupt' });
  });

  it('损坏账本下收束命令直接拒绝：不结算、不发奖、不改 flags/余额/原块', () => {
    const { good } = corruptedV2();
    // 在已有 keep 事实的 v2 状态上，把承诺状态改坏并重新摆到收束一幕
    const bad = structuredClone(good);
    const raw = structuredClone(dict((bad.domains.meta as Dict).storyLedger));
    (raw.commitments as Dict[])[0]!.status = 'maybe';
    (bad.domains.meta as Dict).storyLedger = raw;
    const view = gameView(bad);
    view.flags = { eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 } };
    const before = structuredClone(bad);

    expect(storyLedgerRefusal(bad)).toMatch(/选择账本不可读/);
    expect(() => chooseQingyue(bad, 'deliver')).toThrow(/选择账本不可读/);
    expect(bad).toEqual(before);
    expect(Number(gameView(bad).stones)).toBe(50);
    // `good` 是 deliver 结算后的状态：功德 10 是先前合法结算的结果，拒绝时不得再变
    expect(Number(gameView(bad).merit)).toBe(10);
    expect(dict(gameView(bad).flags).eventChainDone).toBeUndefined();
    expect(dict(bad.domains.meta).storyLedger).toEqual(raw);
  });

  it('账本版本高于本内核（v99）：可加载但读取标 unsupported，拒绝写回/清结/收束，原块保留', () => {
    const good = chooseQingyue(
      atQingyueChoice(freshV2(), { stones: 50, merit: 0, karma: 0 }),
      'keep',
    ).state;
    const future = structuredClone(good);
    const raw = { version: 99, payload: { choices: [{ anything: 1 }], commitments: [] } };
    (future.domains.meta as Dict).storyLedger = raw;
    const rawBefore = structuredClone(raw);
    expect(isLoadableState(future)).toBe(true); // 前向兼容：允许加载

    const read = readStoryLedger(future);
    expect(read).toMatchObject({ ok: false, status: 'unsupported' });
    expect(read.ok ? '' : read.issue).toContain('99');
    const view = storyLedgerView(future, STORY_CONTENT);
    expect(view.ledgerStatus).toBe('unsupported');
    expect(view.ledgerIssue).toContain('99');
    expect(view.commitments).toEqual([]);
    expect(canAskSupply(future)).toBe(false);
    expect(requiresCashSettlement(future)).toBe(false);
    expect(storyFollowUps(future, STORY_CONTENT)).toEqual([]);

    expect(writeStoryLedger(future, emptyStoryLedger())).toBe(false);
    expect(
      recordStoryChoice(fakeCtx(future), {
        chapterId: 'qingfu',
        chapterTitle: '青蚨引',
        choiceId: 'return',
        choiceLabel: '归还',
        deltas: { stones: 0, merit: 0, karma: 0, insightXp: 0 },
        followUp: null,
      }),
    ).toBeNull();
    expect(
      settleStoryCashOnlyForSupply(fakeCtx(future), {
        orderKind: 'supply_gap',
        slotId: 'slot-x',
        batch: 2,
        reward: 70,
      }),
    ).toEqual([]);
    expect(storyLedgerRefusal(future)).toMatch(/unsupported/);
    expect(dict(future.domains.meta).storyLedger).toEqual(rawBefore);

    // 命令入口：校验通过的状态在收束时仍被拒，状态完全不变
    const viewFuture = gameView(future);
    viewFuture.flags = { eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 } };
    const parsed = parseGameState(future);
    const before = structuredClone(parsed);
    expect(() => chooseQingyue(parsed, 'deliver')).toThrow(/选择账本不可读/);
    expect(parsed).toEqual(before);
    expect(dict(parsed.domains.meta).storyLedger).toEqual(rawBefore);
  });

  it('健康路径与边界：无账本→写入成功→recorded；不合法账本拒收；非 v2 局不触碰原块', () => {
    const state = freshV2('story-healthy');
    expect(readStoryLedger(state)).toMatchObject({ ok: true, status: 'absent' });
    expect(readStoryLedger(state).ok && ledgerOf(state).choices).toEqual([]);
    expect(writeStoryLedger(state, emptyStoryLedger())).toBe(true);
    expect(readStoryLedger(state)).toMatchObject({ ok: true, status: 'recorded' });
    expect(storyLedgerView(state, STORY_CONTENT)).toMatchObject({
      ledgerStatus: 'recorded',
      ledgerIssue: null,
    });
    // 传入不合法的账本（version 非 1）被拒收
    const broken = {
      version: 1,
      choices: [{ id: 'x' }],
      commitments: [],
    } as unknown as StoryLedger;
    expect(writeStoryLedger(state, broken)).toBe(false);
    expect(readStoryLedger(state)).toMatchObject({ ok: true, status: 'recorded' });
    expect(ledgerOf(state)).toEqual(emptyStoryLedger());

    // legacy 局即使被塞进损坏原块：不解读、不触碰，也不产生账本
    const legacy = freshLegacy({ flags: { eventChainDone: ['qingyue_yaolu'] } });
    const raw = { version: 1, choices: 'broken' };
    (legacy.domains.meta as Dict).storyLedger = raw;
    expect(readStoryLedger(legacy)).toMatchObject({ ok: false, status: 'corrupt' });
    expect(storyLedgerRefusal(legacy)).toBeNull();
    expect(
      recordStoryChoice(fakeCtx(legacy), {
        chapterId: 'qingfu',
        chapterTitle: '青蚨引',
        choiceId: 'return',
        choiceLabel: '归还',
        deltas: { stones: 0, merit: 0, karma: 0, insightXp: 0 },
        followUp: null,
      }),
    ).toBeNull();
    expect(writeStoryLedger(legacy, emptyStoryLedger())).toBe(false);
    expect(dict(legacy.domains.meta).storyLedger).toEqual(raw);
    const legacyView = storyLedgerView(legacy, STORY_CONTENT);
    expect(legacyView.ledgerStatus).toBe('legacy');
    expect(legacyView.ledgerIssue).toBeNull();
    expect(legacyView.commitments).toEqual([]);
    expect(legacyView.choices.map((c) => c.summary)).toEqual([STORY_UNKNOWN_CHOICE_TEXT]);
  });
});

describe('C1 · P2：多条同类 cash_only 互不冲销（一次真实现货只清一条）', () => {
  const supplyBase = {
    stones: 100,
    bagMat: { buqiCao: 6 },
    npcs: { yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' } },
  };

  function withTwoCashOnly(): GameState {
    let state = economyV2({
      ...supplyBase,
      flags: { eventChain: { id: 'qingyue_yaolu', step: 4, startedAt: 0 } },
    });
    state = chooseQingyue(state, 'keep').state;
    const ledger = ledgerOf(state);
    const first = ledger.commitments[0]!;
    const second: StoryCommitment = {
      ...structuredClone(first),
      id: 'commitment:qingfu',
      chapterId: 'qingfu',
      chapterTitle: '青蚨引',
      choiceId: 'keep',
      choiceLabel: '私留一半',
    };
    expect(writeStoryLedger(state, { ...ledger, commitments: [first, second] })).toBe(true);
    return state;
  }

  it('一次真实供药交货只清结最早一条；第二条仍 active、仍须现结；第二次真实现货才清第二条', () => {
    let state = withTwoCashOnly();
    expect(ledgerOf(state).commitments.map((c) => [c.id, c.status])).toEqual([
      ['commitment:qingyue_yaolu', 'active'],
      ['commitment:qingfu', 'active'],
    ]);
    expect(storyFollowUps(state, STORY_CONTENT)).toHaveLength(2);
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(true);

    state = advance(state, 3);
    const slot = readFocus(toLegacyView(state)).slots[0]!;
    state = run(state, 'do_supply_accept', [slot.id]).state;

    // 第一笔真实现货（第一批 2 件）
    state = run(state, 'do_supply_deliver', [slot.id]).state;
    let ledger = ledgerOf(state);
    expect(ledger.commitments[0]).toMatchObject({
      id: 'commitment:qingyue_yaolu',
      status: 'settled',
      closedBy: { kind: 'supply_deliver', slotId: slot.id, batch: 2, reward: 70 },
    });
    expect(ledger.commitments[1]).toMatchObject({
      id: 'commitment:qingfu',
      status: 'active',
      closedBy: null,
    });
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(true);
    expect(storyFollowUps(state, STORY_CONTENT).map((f) => f.commitmentId)).toEqual([
      'commitment:qingfu',
    ]);

    // 第二笔真实现货（同一槽位第二批）：才清结第二条
    state = run(state, 'do_supply_deliver', [slot.id]).state;
    ledger = ledgerOf(state);
    expect(ledger.commitments[1]).toMatchObject({
      id: 'commitment:qingfu',
      status: 'settled',
      // 每次交货各入账一件（reward=70），第二次交货的 batch 仍是本批 2 件
      closedBy: { kind: 'supply_deliver', slotId: slot.id, batch: 2, reward: 70 },
    });
    expect(ledger.commitments[0]).toMatchObject({
      id: 'commitment:qingyue_yaolu',
      status: 'settled',
      closedBy: { batch: 2, reward: 70 },
    });
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(false);
    expect(storyFollowUps(state, STORY_CONTENT)).toEqual([]);
  });

  it('显式 commitmentId 只清指定那条；非现金或类别不匹配不清结', () => {
    let state = withTwoCashOnly();
    state = advance(state, 3);
    const slot = readFocus(toLegacyView(state)).slots[0]!;
    state = run(state, 'do_supply_accept', [slot.id]).state;
    const ctx = fakeCtx(state);

    // 非现金（reward=0）不算真实现货
    expect(
      settleStoryCashOnlyForSupply(ctx, {
        orderKind: 'supply_gap',
        slotId: slot.id,
        batch: 2,
        reward: 0,
        commitmentId: 'commitment:qingfu',
      }),
    ).toEqual([]);
    // 类别不匹配
    expect(
      settleStoryCashOnlyForSupply(ctx, {
        orderKind: 'other_kind',
        slotId: slot.id,
        batch: 2,
        reward: 70,
        commitmentId: 'commitment:qingfu',
      }),
    ).toEqual([]);
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(true);
    expect(ledgerOf(state).commitments.every((c) => c.status === 'active')).toBe(true);

    // 指定第二条：只清第二条，第一条仍 active、仍须现结
    expect(
      settleStoryCashOnlyForSupply(ctx, {
        orderKind: 'supply_gap',
        slotId: slot.id,
        batch: 2,
        reward: 70,
        commitmentId: 'commitment:qingfu',
      }),
    ).toEqual(['commitment:qingfu']);
    const ledger = ledgerOf(state);
    expect(ledger.commitments[0]).toMatchObject({
      id: 'commitment:qingyue_yaolu',
      status: 'active',
      closedBy: null,
    });
    expect(ledger.commitments[1]).toMatchObject({
      id: 'commitment:qingfu',
      status: 'settled',
      closedBy: { batch: 2, reward: 70 },
    });
    expect(requiresCashSettlement(state, 'supply_gap')).toBe(true);
  });
});
