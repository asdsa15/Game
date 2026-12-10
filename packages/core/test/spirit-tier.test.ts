import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { migrateState, type GameState } from '../src/index.ts';
import {
  SPIRIT_TURN_CAP_BY_REALM,
  spiritDrawPool,
  spiritTurnCap,
} from '../src/rules/spirits.ts';

function stateAt(xRealm: number): GameState {
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>) },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
  const cultivate = state.domains.cultivate as Record<string, unknown>;
  cultivate.xRealm = xRealm;
  return state;
}

const ctxAt = (xRealm: number) => ({ s: stateAt(xRealm), c: CONTENT }) as never;

describe('灵虫抽取按境界分档', () => {
  it('档位表：0..4 逐境放开，超出按末档封顶', () => {
    expect([...SPIRIT_TURN_CAP_BY_REALM]).toEqual([2, 3, 4, 5, 6]);
    expect(spiritTurnCap(0)).toBe(2);
    expect(spiritTurnCap(1)).toBe(3);
    expect(spiritTurnCap(2)).toBe(4);
    expect(spiritTurnCap(3)).toBe(5);
    expect(spiritTurnCap(4)).toBe(6);
    expect(spiritTurnCap(9)).toBe(6);
    expect(spiritTurnCap(Number.NaN)).toBe(2);
    expect(spiritTurnCap(-3)).toBe(2);
  });

  it('探索掉落：胎息只遇 1-2 阶，真君才可能遇 6 阶', () => {
    const low = spiritDrawPool(ctxAt(0), 'drop');
    expect(low.length).toBeGreaterThan(0);
    expect(low.every((row) => Number(row.turn) <= 2)).toBe(true);

    const mid = spiritDrawPool(ctxAt(2), 'drop');
    expect(mid.every((row) => Number(row.turn) <= 4)).toBe(true);
    expect(mid.some((row) => Number(row.turn) === 4)).toBe(true);

    const high = spiritDrawPool(ctxAt(4), 'drop');
    expect(high.some((row) => Number(row.turn) === 6)).toBe(true);
    expect(high.length).toBeGreaterThan(low.length);
  });

  it('市集/拍卖/炼制不受境界卡：低境界也能买到高阶虫', () => {
    const shop = spiritDrawPool(ctxAt(0), 'shop');
    expect(shop.some((row) => Number(row.turn) === 6)).toBe(true);
    const auction = spiritDrawPool(ctxAt(0), 'auction');
    expect(auction.some((row) => Number(row.turn) === 6)).toBe(true);
  });
});