import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('P3b 外出与日常动作', () => {
  it('山野历练与坊市打探各推进一旬', () => {
    const wild = run(fresh(), 'do_xing', ['wild']);
    expect(wild.state.meta.xun).toBe(1);
    const market = run(fresh(), 'do_xing', ['market']);
    expect(market.state.meta.xun).toBe(1);
    expect(market.events.some((event) => event.type === 'log')).toBe(true);
  });

  it('守庙人需要好感四十并稳固人锚', () => {
    const result = run(
      fresh({ npcs: { guqingxuan: { met: true, fav: 40 } }, anchors: { ren: 0 } }),
      'do_trustee',
    );
    expect(toLegacyView(result.state).trustee).toBe(true);
    expect(toLegacyView(result.state).anchors).toMatchObject({ ren: 1 });
    expect(() => run(fresh({ npcs: {} }), 'do_trustee')).toThrow();
  });

  it('传音符消耗符箓、推进一旬并提高好感', () => {
    const result = run(
      fresh({ talismans: { jinchuan: 1 }, npcs: { guqingxuan: { met: true, fav: 10 } } }),
      'do_useart',
      ['jinchuan'],
    );
    expect(toLegacyView(result.state).talismans).toMatchObject({ jinchuan: 0 });
    expect(toLegacyView(result.state).npcs).toMatchObject({ guqingxuan: { fav: 15 } });
    expect(result.state.meta.xun).toBe(1);
  });

  it('家族产业按人口一成增派与减派', () => {
    const clan = { name: '青庐', pop: 100, ind: {} };
    const plus = run(fresh({ clan }), 'do_ind', ['trade', 'plus']);
    expect(toLegacyView(plus.state).clan).toMatchObject({ ind: { trade: 10 } });
    const minus = run(plus.state, 'do_ind', ['trade', 'minus']);
    expect(toLegacyView(minus.state).clan).toMatchObject({ ind: { trade: 0 } });
  });
});
