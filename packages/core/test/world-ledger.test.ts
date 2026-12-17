import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  foldLedger,
  ledgerSize,
  ledgerYearLines,
  migrateState,
  readFocus,
  readLedger,
  toLegacyView,
  worldFocusView,
  worldLedgerView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'ledger' },
  );
}

function advance(state: GameState, n: number, contentDraw = true): GameState {
  return apply(state, cmdAdvanceXun, { n }, { content: CONTENT, now: () => 0, contentDraw }).state;
}

describe('C1 焦点层：无玩家参与也能收束', () => {
  it('青岳缺药每年二月开、五月前由 NPC 补足，并写入因果簿', () => {
    let state = fresh({ year: 388, month: 1, turn: 0, xun: 0, timed: null, timedDone: {} });
    // 1月 → 2月：开缺口
    state = advance(state, 3);
    const view2 = toLegacyView(state);
    const focus2 = readFocus(view2);
    const gap = focus2.slots.find((slot) => slot.id === 'qingyue_herb_gap:388');
    expect(gap).toBeDefined();
    expect(gap).toMatchObject({ kind: 'supply_gap', status: 'open', need: 6, have: 0 });
    expect(gap?.buyer).toBe('yaochenzi');
    expect(gap?.supplier).toBeTruthy();
    expect(worldFocusView(view2).markers).toEqual([
      expect.objectContaining({ region: 'qingyue', kind: 'supply_gap', status: 'open' }),
    ]);

    // 3月 +2、4月 +2、5月 +2 → 补足
    state = advance(state, 9);
    const view5 = toLegacyView(state);
    const filled = readFocus(view5).slots.find((slot) => slot.id === 'qingyue_herb_gap:388');
    expect(filled).toMatchObject({ status: 'filled', have: 6 });
    const ledger = readLedger(view5);
    const entry = ledger.detail.find((row) => row.id === 'ledger:qingyue_herb_gap:388:filled');
    expect(entry).toMatchObject({
      kind: 'supply_filled',
      region: 'qingyue',
      place: 'yaowang_gate',
    });
    expect(entry?.summary).toContain('药价回落');
    // 已解决的委托不再挂在舆图印标上
    expect(worldFocusView(view5).markers.some((m) => m.kind === 'supply_gap')).toBe(false);
  });

  it('宗门大比五月列备战名单、六月自行结算并记入因果簿', () => {
    let state = fresh({ year: 388, month: 1, turn: 0, xun: 0, timed: null, timedDone: {} });
    state = advance(state, 12); // 到 5 月
    const roster = readFocus(toLegacyView(state)).slots.find(
      (slot) => slot.id === 'qingyue_sect_meet:388',
    );
    expect(roster).toMatchObject({ kind: 'sect_meet', status: 'open' });
    expect(roster?.roster?.length).toBeGreaterThanOrEqual(2);

    state = advance(state, 3); // 到 6 月
    const resolved = readFocus(toLegacyView(state)).slots.find(
      (slot) => slot.id === 'qingyue_sect_meet:388',
    );
    expect(resolved?.status).toBe('resolved');
    expect(resolved?.champion).toBeTruthy();
    const entry = readLedger(toLegacyView(state)).detail.find(
      (row) => row.id === 'ledger:qingyue_sect_meet:388:resolved',
    );
    expect(entry?.summary).toContain('夺魁');
    expect(entry?.summary).toContain('6 人参赛');
  });

  it('黄金对照（contentDraw:false）不写焦点层与因果簿', () => {
    let state = fresh({ year: 388, month: 1, turn: 0, xun: 0, timed: null, timedDone: {} });
    state = advance(state, 15, false);
    const view = toLegacyView(state);
    expect(view.worldFocus).toBeUndefined();
    expect(view.worldLedger).toBeUndefined();
  });
});

describe('M2 因果簿有界：明细窗口 + 年度折叠', () => {
  const entry = (id: string, year: number, summary: string) => ({
    id,
    year,
    month: 3,
    turn: year * 12,
    kind: 'note',
    region: 'qingyue',
    summary,
  });

  it('超窗明细折叠为年度摘要，幂等且确定性', () => {
    const ledger = {
      version: 1,
      detail: [entry('a', 388, '一'), entry('b', 392, '二'), entry('c', 391, '三')],
      summaries: {},
    };
    const first = foldLedger(ledger, 392);
    expect(first.folded).toBe(1);
    expect(first.ledger.detail.map((row) => row.id)).toEqual(['b', 'c']);
    expect(first.ledger.summaries['388']?.lines).toEqual(['一']);
    const second = foldLedger(first.ledger, 392);
    expect(second.folded).toBe(0);
    expect(second.ledger).toEqual(first.ledger);
  });

  it('旧档缺 worldLedger / worldFocus 时读空默认，不报错', () => {
    const view = { seed: 'old' };
    expect(readLedger(view)).toEqual({ version: 1, detail: [], summaries: {} });
    expect(readFocus(view)).toEqual({ version: 1, slots: [], nextOrder: 1 });
    expect(worldLedgerView(view)).toMatchObject({ detail: [], summaries: [], years: [] });
  });

  it('240 turn 长档：明细有界、折叠生效、人口不空、体积收敛', () => {
    let state = fresh({
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      timed: null,
      timedDone: {},
      lifeMax: 100000,
      age: 16,
      hp: 100000,
      hpMax: 100000,
      npcs: {
        guqingxuan: { met: true, alive: true, fav: 50, name: '顾清玄' },
        yunqi: { met: true, alive: true, fav: 40, name: '云栖' },
      },
    });
    const samples: { turns: number; bytes: number; detail: number; summaryLines: number }[] = [];
    for (let step = 0; step < 20; step += 1) {
      state = advance(state, 36); // 36 旬 = 12 月 = 1 年
      const view = toLegacyView(state);
      const size = ledgerSize(view);
      samples.push({
        turns: state.meta.turn,
        bytes: JSON.stringify(state).length,
        detail: size.detail,
        summaryLines: size.summaryLines,
      });
    }
    const last = samples[samples.length - 1]!;
    const view = toLegacyView(state);
    const ledger = readLedger(view);
    // 明细窗口 ≤ 3 年：每年至多「缺药 + 大比」两条地区事件（+少量剧情），远小于上限。
    expect(last.detail).toBeLessThanOrEqual(40);
    // 折叠后的年度摘要永久保留，且 20 年后仍能在年谱里读到第一年的事。
    expect(last.summaryLines).toBeGreaterThan(0);
    expect(ledgerYearLines(view, 388).join('')).toContain('青岳缺药');
    // 增长收敛：最后一年的存档体积不超过首年的 2 倍（摘要行数线性但很小）。
    expect(last.bytes).toBeLessThan(samples[0]!.bytes * 2 + 20000);
    // 背景层人口不空城。
    expect(
      Object.values(view.npcs as Record<string, { alive?: boolean }>).filter(
        (npc) => npc.alive !== false,
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });
});
