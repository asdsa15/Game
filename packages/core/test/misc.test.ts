import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdUseTalisman,
  cmdWorldAction,
  hashState,
  makeRng,
  migrateState,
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

  it('祈雨符消耗唯一库存，仅让下一次显圣免香火', () => {
    const prepared = run(
      fresh({ cultivation: 'shen', xianghuo: 0, talismans: { hanhuo: 1 } }),
      'do_useart',
      ['hanhuo'],
    );
    expect(toLegacyView(prepared.state).talismans).toMatchObject({ hanhuo: 0 });
    expect(toLegacyView(prepared.state).preBuff).toMatchObject({ freeXiansheng: true });

    const free = run(prepared.state, 'do_xs', ['mid']);
    expect(toLegacyView(free.state).xianghuo).toBe(0);
    expect(toLegacyView(free.state).preBuff).toMatchObject({ freeXiansheng: false });
    expect(free.state.meta.xun).toBe(1);
    expect(
      free.events.some((event) => event.type === 'log' && event.text.includes('此次显圣不耗香火')),
    ).toBe(true);

    const beforeHash = hashState(free.state);
    const blocked = run(free.state, 'do_xs', ['small']);
    expect(hashState(blocked.state)).toBe(beforeHash);
    expect(blocked.state.meta.xun).toBe(1);
    expect(blocked.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '香火不足' }),
    );
  });

  it('显圣按规格消耗香火与旬数，并结算信众、虔诚和功德', () => {
    const state = fresh({
      cultivation: 'shen',
      xianghuo: 147,
      followers: 0,
      piety: 1,
      renGong: 0,
      miaoUp: { ling: 1 },
      dArt: { staff: 1, mirror: 1, seal: 0 },
    });
    state.meta.rngState = 0;
    const result = run(state, 'do_xs', ['mid']);
    expect(toLegacyView(result.state).xianghuo).toBe(0);
    expect(result.state.meta.xun).toBe(1);
    expect(toLegacyView(result.state).followers).toBeGreaterThan(0);
    expect(toLegacyView(result.state).piety).toBeCloseTo(1.1);
    expect(toLegacyView(result.state).renGong).toBe(220);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'log', text: expect.stringContaining('显圣灵验') }),
    );
  });

  it('显圣失败降低虔诚并给予少量功德，非法规格无副作用', () => {
    let seed = 0;
    while (makeRng(seed).next() < 0.95) seed += 1;
    const state = fresh({
      cultivation: 'shen',
      xianghuo: 1000,
      piety: 0.6,
      renGong: 0,
    });
    state.meta.rngState = seed;
    const result = run(state, 'do_xs', ['big']);
    expect(toLegacyView(result.state).xianghuo).toBe(0);
    expect(toLegacyView(result.state).piety).toBeCloseTo(0.5);
    expect(toLegacyView(result.state).renGong).toBe(60);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'log', text: '神迹未显，虔诚 -0.2' }),
    );

    const before = hashState(state);
    const invalid = run(state, 'do_xs', ['invalid']);
    expect(hashState(invalid.state)).toBe(before);
    expect(invalid.events).toContainEqual(
      expect.objectContaining({ type: 'notice', text: '显圣规格无效' }),
    );
  });

  it('战斗模块的平时符入口也写入同一次显圣免香火标记', () => {
    const state = fresh({ cultivation: 'shen', xianghuo: 50, talismans: { hanhuo: 1 } });
    const prepared = apply(
      state,
      cmdUseTalisman,
      { id: 'hanhuo' },
      {
        content: CONTENT,
        now: () => 0,
      },
    );
    expect(toLegacyView(prepared.state).talismans).toMatchObject({ hanhuo: 0 });

    const manifested = run(prepared.state, 'do_xs', ['small']);
    expect(toLegacyView(manifested.state).xianghuo).toBe(50);
    expect(toLegacyView(manifested.state).preBuff).toMatchObject({ freeXiansheng: false });
  });

  it('家族产业按人口一成增派与减派', () => {
    const clan = { name: '青庐', pop: 100, ind: {} };
    const plus = run(fresh({ clan }), 'do_ind', ['trade', 'plus']);
    expect(toLegacyView(plus.state).clan).toMatchObject({ ind: { trade: 10 } });
    const minus = run(plus.state, 'do_ind', ['trade', 'minus']);
    expect(toLegacyView(minus.state).clan).toMatchObject({ ind: { trade: 0 } });
  });

  it('家族项目动工扣费，月结推进并落成', () => {
    const clan = {
      name: '青庐',
      pop: 100,
      luck: 60,
      ind: {},
      elder: 'shou',
      projects: {},
    };
    const started = run(fresh({ clan, stones: 2000 }), 'do_clanproject', ['store']);
    expect(toLegacyView(started.state).clan).toMatchObject({
      projects: { store: { left: 3, done: false } },
    });
    expect(toLegacyView(started.state).stones).toBe(1300);
    const done = apply(
      started.state,
      cmdAdvanceXun,
      { n: 9 },
      { content: CONTENT, now: () => 0 },
    ).state;
    expect(toLegacyView(done).clan).toMatchObject({
      projects: { store: { left: 0, done: true } },
    });
  });

  it('三项家族项目出立项词、过半进度与竣工成文，未定稿项沿用原式', () => {
    const clan = { name: '青庐', pop: 100, luck: 60, ind: {}, elder: 'shou', projects: {} };
    const texts = (id: string) =>
      ((CONTENT.CLAN_GROWTH as Record<string, unknown>[]).find((row) => row.id === id)?.texts ??
        {}) as { start?: string; progress?: string; done?: string };

    for (const id of ['school', 'leyline', 'shrine']) {
      expect(String(texts(id).start ?? '').length).toBeGreaterThan(8);
      expect(String(texts(id).progress ?? '').length).toBeGreaterThan(8);
      expect(String(texts(id).done ?? '').length).toBeGreaterThan(8);
    }
    expect(texts('store')).toEqual({});

    const logs = run(fresh({ clan, stones: 2000 }), 'do_clanproject', ['school'])
      .events.filter((event) => event.type === 'log')
      .map((event) => String(event.text));
    expect(logs).toContain(String(texts('school').start ?? ''));
  });
});
