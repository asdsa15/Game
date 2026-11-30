import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  auctionInfoView,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), year: 390, ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('P3b 拍卖会', () => {
  it('仅拍卖年开放，同场只结算一次', () => {
    expect(auctionInfoView(toLegacyView(fresh()), 390, CONTENT).open).toBe(true);
    expect(auctionInfoView(toLegacyView(fresh()), 391, CONTENT).open).toBe(false);
    const done = run(fresh({ aucSell: [] }), 'do_aucgo');
    expect(toLegacyView(done.state).aucYear).toBe(390);
    expect(() => run(done.state, 'do_aucgo')).toThrow();
  });

  it('按品相寄存且最多三件，可撤下', () => {
    const pill = (CONTENT.PILL_EXT as Record<string, unknown>[]).find(
      (row) => Number(row.price) >= 100,
    )!;
    const state = fresh({ bag: { [String(pill.id)]: 2 }, aucSell: [] });
    const added = run(state, 'do_aucadd', ['dan', pill.id, 'zhong']);
    expect(toLegacyView(added.state).aucSell).toHaveLength(1);
    const removed = run(added.state, 'do_aucdel', [0]);
    expect(toLegacyView(removed.state).aucSell).toEqual([]);
  });

  it('密封竞价命中后扣款并兑现客籍拍品', () => {
    const state = fresh({ aucLot: 'lot_jade', stones: 10000, stats: { qualify: 8 } });
    state.meta.rngState = 0;
    const result = run(state, 'do_aucbid', [900]);
    expect(toLegacyView(result.state).stones).toBe(9100);
    expect(toLegacyView(result.state).stats).toMatchObject({ qualify: 9 });
    expect(toLegacyView(result.state).aucLotWon).toBe('残玉一匣');
  });

  it('拍品结算后记录为空，重复 bid 不会再次领奖', () => {
    const state = fresh({ aucLot: 'lot_jade', stones: 10000, stats: { qualify: 8 } });
    state.meta.rngState = 0;
    const first = run(state, 'do_aucbid', [900]);
    expect(toLegacyView(first.state).aucLot).toBeNull();
    const before = structuredClone(first.state);
    expect(() => run(first.state, 'do_aucbid', [900])).toThrow('本场已经散场');
    expect(first.state).toEqual(before);
    expect(toLegacyView(first.state).stats).toMatchObject({ qualify: 9 });
    expect(toLegacyView(first.state).stones).toBe(9100);
  });

  it('空或未知 lot 直接拒绝，不回退到首件拍品', () => {
    for (const aucLot of [null, 'missing-lot']) {
      const state = fresh({ aucLot, stones: 10000, stats: { qualify: 8 } });
      const before = structuredClone(state);
      expect(() => run(state, 'do_aucbid', [900])).toThrow('本场拍品已结算');
      expect(state).toEqual(before);
    }
  });

  it('拍得残图会登记一处遗迹方位', () => {
    const state = fresh({ aucLot: 'lot_map', stones: 10000, ruinsKnown: {} });
    state.meta.rngState = 0;
    const result = run(state, 'do_aucbid', [2000]);
    expect(toLegacyView(result.state).aucLotWon, JSON.stringify(result.events)).toBe('半卷残图');
    expect(Object.keys(toLegacyView(result.state).ruinsKnown as object)).toHaveLength(1);
  });
});
