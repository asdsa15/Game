import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  fateMul,
  migrateState,
  ruinInfo,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('P3b 上古遗迹域', () => {
  it('循残图发现遗址并登记方位', () => {
    const result = run(fresh({ ruinsKnown: {}, place: 'qingyue', xRealm: 0 }), 'do_ruinsearch');
    expect(toLegacyView(result.state).ruinsKnown).toMatchObject({ yaowang_gu: true });
    expect(ruinInfo(toLegacyView(result.state)).sites[0]?.known).toBe(true);
  });

  it('入口进入与推进各占一旬，路线可读档续接', () => {
    const started = run(
      fresh({ ruinsKnown: { yaowang_gu: true }, place: 'qingyue', xRealm: 0 }),
      'do_ruingo',
      ['yaowang_gu'],
    );
    expect(ruinInfo(toLegacyView(started.state)).current).toMatchObject({ index: 0 });
    expect(started.state.meta.xun).toBe(1);
    const stepped = run(started.state, 'do_ruinstep');
    expect(ruinInfo(toLegacyView(stepped.state)).current?.index).toBe(1);
    expect(ruinInfo(toLegacyView(stepped.state)).current?.seq[1]).toBe('trap');
  });

  it('本命护身必过机关并增加器损', () => {
    const state = fresh({
      ruin: { site: 'yaowang_gu', seq: ['entry', 'trap', 'relic'], i: 1 },
      benming: { form: 'bell', tier: 2, dmg: 0 },
    });
    const result = run(state, 'do_ruinopt', ['trap', 'benming']);
    expect(toLegacyView(result.state).benming).toMatchObject({ dmg: 8 });
    expect(ruinInfo(toLegacyView(result.state)).current?.index).toBe(2);
  });

  it('终点三选一给予遗物并标记探尽', () => {
    const state = fresh({
      ruin: { site: 'yaowang_gu', seq: ['relic'], i: 0, tail: false },
      relics: [],
      tally: {},
    });
    const result = run(state, 'do_ruintake', ['relic']);
    expect(toLegacyView(result.state).relics).toEqual(['yaowang_lu']);
    expect(toLegacyView(result.state).ruinsCleared).toMatchObject({ yaowang_gu: true });
    expect(toLegacyView(result.state).ruin).toBeNull();
    expect(fateMul(toLegacyView(result.state), 'pill')).toBeCloseTo(1.06);
  });

  it('入口退出免费，深入后退出再耗一旬', () => {
    const atEntry = fresh({ ruin: { site: 'yaowang_gu', seq: ['entry', 'trap'], i: 0 } });
    const free = run(atEntry, 'do_ruinleave');
    expect(free.state.meta.xun).toBe(0);
    const inside = fresh({ ruin: { site: 'yaowang_gu', seq: ['entry', 'trap'], i: 1 } });
    const paid = run(inside, 'do_ruinleave');
    expect(paid.state.meta.xun).toBe(1);
  });
});
