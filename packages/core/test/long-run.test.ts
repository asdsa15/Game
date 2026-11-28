import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdAdvanceXun, migrateState, toLegacyView } from '../src/index.ts';

describe('P3b 长局稳定性', () => {
  it('连续推进 1000 旬不破坏阶段、日志上限与存档体积预算', () => {
    let state = migrateState(
      {
        ...(fixture.state as Record<string, unknown>),
        lifeMax: 100000,
        age: 16,
        hp: 100000,
        hpMax: 100000,
      },
      { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'long-run' },
    );
    const started = performance.now();
    for (let batch = 0; batch < 83; batch += 1) {
      state = apply(state, cmdAdvanceXun, { n: 12 }, { content: CONTENT, now: () => 0 }).state;
    }
    state = apply(state, cmdAdvanceXun, { n: 4 }, { content: CONTENT, now: () => 0 }).state;
    const elapsed = performance.now() - started;
    const view = toLegacyView(state);
    const logs = view.log as unknown[];
    const chronicle = view.chronicle as unknown[];
    const bytes = JSON.stringify(state).length;
    expect(state.meta.phase).toBe('play');
    expect(state.meta.turn).toBeGreaterThanOrEqual(333);
    expect(logs.length).toBeLessThanOrEqual(200);
    expect(chronicle.length).toBeLessThanOrEqual(4000);
    expect(bytes).toBeLessThan(2_000_000);
    expect(elapsed).toBeLessThan(15_000);
    console.log(
      `长局基线：1000 旬 / ${elapsed.toFixed(0)}ms / ${bytes} B / 日志 ${logs.length} / 年谱 ${chronicle.length}`,
    );
  });
});
