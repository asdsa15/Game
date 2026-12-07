import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'vow' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('显圣应愿（VOWS）', () => {
  it('抽愿发三选一 prompt，应下后记愿债与香火', () => {
    const state = fresh({
      cultivation: 'shen',
      vowPending: null,
      vowDebt: 0,
      resentment: 0,
      followers: 100,
    });
    const drawn = run(state, 'do_vow');
    const prompt = drawn.events.find((event) => event.type === 'prompt');
    expect(prompt).toMatchObject({ promptId: 'vow-choice' });
    const payload =
      prompt?.type === 'prompt' ? (prompt.payload as Record<string, unknown>) : undefined;
    expect(Array.isArray(payload?.options)).toBe(true);
    expect((payload?.options as unknown[]).length).toBe(3);

    const answered = run(drawn.state, 'do_vowpick', ['answer']);
    const view = toLegacyView(answered.state);
    expect(view.vowDebt).toBe(1);
    expect(view.vowPending).toBeNull();
    expect(Number(view.followers)).toBeGreaterThan(100);
  });

  it('不应会加怨念，还愿以香火抵债', () => {
    const state = fresh({
      cultivation: 'shen',
      vowPending: null,
      vowDebt: 0,
      resentment: 0,
      xianghuo: 100,
    });
    const first = run(state, 'do_vow');
    const refused = run(first.state, 'do_vowpick', ['refuse']);
    expect(toLegacyView(refused.state).resentment).toBeGreaterThan(0);

    const second = run(refused.state, 'do_vow');
    const answered = run(second.state, 'do_vowpick', ['answer']);
    expect(toLegacyView(answered.state).vowDebt).toBe(1);
    const paid = run(answered.state, 'do_vowpay');
    expect(toLegacyView(paid.state).vowDebt).toBe(0);
    expect(toLegacyView(paid.state).xianghuo).toBe(80);
  });
});
