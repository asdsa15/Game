import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  eventDrawStatsView,
  migrateState,
  readOnlyClues,
  RECENT_EVENT_WINDOW,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'draw' },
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

describe('C3 事件抽取去重与原因统计', () => {
  it('最近 10 条环形队列有界、同窗不重复，且统计字段完整', () => {
    let state = fresh({ year: 388, month: 1, turn: 0, xun: 0, timed: null, timedDone: {} });
    state = advance(state, 60 * 3); // 60 个月
    const view = toLegacyView(state);
    const { recentEventIds, stats } = eventDrawStatsView(view);
    expect(recentEventIds.length).toBeLessThanOrEqual(RECENT_EVENT_WINDOW);
    expect(new Set(recentEventIds).size).toBe(recentEventIds.length);
    expect(stats.draws + stats.chanceMiss).toBeGreaterThan(0);
    expect(stats.noPool).toBe(0);
    expect(stats.seen.length).toBeLessThanOrEqual(80);
    expect(stats.seen.length).toBeGreaterThan(0);
    expect(typeof stats.repeatBlocked).toBe('number');
  });

  it('黄金对照（contentDraw:false）不写去重环与统计', () => {
    const state = fresh({ year: 388, month: 1, turn: 0, xun: 0, timed: null, timedDone: {} });
    const next = apply(
      state,
      cmdAdvanceXun,
      { n: 12 },
      {
        content: CONTENT,
        now: () => 0,
        contentDraw: false,
      },
    ).state;
    const view = toLegacyView(next);
    expect(view.recentEventIds).toBeUndefined();
    expect(view.eventDrawStats).toBeUndefined();
  });
});

describe('C2 全域只读线索（纯展示）', () => {
  it('灵兽 / 体质 / 道伤 / 道统 / 拍行 / 季节各按真实状态浮现', () => {
    const state = fresh({
      year: 390,
      month: 9,
      cultivation: 'shen',
      barn: [{ id: 'yanque', name: '焰雀', bond: 30 }],
      warBeast: 0,
      body: 'sword',
      breakScars: [{ turn: 10 }, { turn: 20 }],
      flags: { xiesiAct1: true },
    });
    const clues = readOnlyClues(toLegacyView(state), CONTENT);
    const sources = clues.map((clue) => clue.source);
    expect(sources).toContain('beast');
    expect(sources).toContain('body');
    expect(sources).toContain('scar');
    expect(sources).toContain('orthodoxy');
    expect(sources).toContain('season');
    expect(clues.find((clue) => clue.source === 'beast')?.text).toContain('焰雀');
    expect(clues.find((clue) => clue.source === 'scar')?.text).toContain('2 处');
  });

  it('没有任何灵兽/道伤/神道时不出对应线索，也不虚构', () => {
    const state = fresh({
      year: 389,
      month: 3,
      cultivation: 'xian',
      barn: [],
      breakScars: [],
      flags: {},
    });
    const sources = readOnlyClues(toLegacyView(state), CONTENT).map((clue) => clue.source);
    expect(sources).not.toContain('beast');
    expect(sources).not.toContain('scar');
    expect(sources).not.toContain('orthodoxy');
    expect(sources).toContain('season');
  });
});
