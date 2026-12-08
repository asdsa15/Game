import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdAdvanceXun, migrateState, toLegacyView, type GameState } from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'shenxing' },
  );
}

describe('神性档位（SHENXING_TIERS）', () => {
  it('月初按信众与虔诚派生档位，仙道归零', () => {
    const high = fresh({ cultivation: 'shen', followers: 900, piety: 1.6, shenxing: 0 });
    const next = apply(high, cmdAdvanceXun, { n: 3 }, { content: CONTENT, now: () => 0 }).state;
    expect(toLegacyView(next).shenxing).toBe(3);

    const low = fresh({ cultivation: 'shen', followers: 120, piety: 1.05, shenxing: 0 });
    const lowNext = apply(low, cmdAdvanceXun, { n: 3 }, { content: CONTENT, now: () => 0 }).state;
    expect(toLegacyView(lowNext).shenxing).toBe(1);

    const xian = fresh({ cultivation: 'xian', followers: 900, piety: 1.6, shenxing: 3 });
    const xianNext = apply(xian, cmdAdvanceXun, { n: 3 }, { content: CONTENT, now: () => 0 }).state;
    expect(toLegacyView(xianNext).shenxing).toBe(0);
  });
});
