import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdStartCombat,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const benming = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  form: 'sword',
  el: 'metal',
  name: '照影剑',
  tier: 2,
  xp: 0,
  dmg: 0,
  temper: 0,
  ...overrides,
});

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state).benming as Record<string, unknown>;

describe('W4-1 本命器路与器质', () => {
  it('器路表为 5 形 × 3 路，共 15 条，字段完整', () => {
    const rows = (CONTENT.NATAL_GROWTH as Record<string, unknown>[]).filter(
      (row) => row.kind === 'path',
    );
    expect(rows).toHaveLength(15);
    const forms = new Set(rows.map((row) => row.form));
    expect(forms.size).toBe(5);
    for (const form of forms) {
      const paths = rows.filter((row) => row.form === form);
      expect(paths).toHaveLength(3);
      expect(new Set(paths.map((row) => row.path)).size).toBe(3);
      for (const row of paths) {
        expect(String(row.passive).length).toBeGreaterThan(0);
        expect(String(row.skill ?? '')).not.toBe('');
        expect(String(row.art)).toMatch(/^natal_[a-z]+$/);
        expect(String(row.itemId)).toMatch(/^[a-zA-Z]+$/);
      }
    }
  });

  it('通灵后可择器路，择定不改；未通灵或未知器路被拒', () => {
    const picked = run(fresh({ benming: benming() }), 'do_bmpath', ['blade']);
    expect(view(picked.state).path).toBe('blade');
    expect(() => run(picked.state, 'do_bmpath', ['swift'])).toThrow();
    expect(() => run(fresh({ benming: benming() }), 'do_bmpath', ['nope'])).toThrow();
    expect(() => run(fresh({ benming: benming({ tier: 1 }) }), 'do_bmpath', ['blade'])).toThrow();
  });

  it('器质淬炼消耗材料、提升品级，满 100 或材料不足时被拒', () => {
    const state = fresh({ benming: benming(), bagMat: { tieMu: 9 } });
    const tempered = run(state, 'do_bmtemper');
    expect(view(tempered.state).temper).toBe(12);
    expect(view(tempered.state).quality).toBe('rough');
    expect((toLegacyView(tempered.state).bagMat as Record<string, number>).tieMu).toBe(7);
    const heavy = run(
      fresh({ benming: benming({ temper: 60 }), bagMat: { tieMu: 9 } }),
      'do_bmtemper',
    );
    expect(view(heavy.state).temper).toBe(72);
    expect(view(heavy.state).quality).toBe('fine');
    expect(() =>
      run(fresh({ benming: benming({ temper: 100 }), bagMat: { tieMu: 9 } }), 'do_bmtemper'),
    ).toThrow();
    expect(() => run(fresh({ benming: benming(), bagMat: {} }), 'do_bmtemper')).toThrow();
  });

  it('进阶受器质门槛约束：不足被拒，达标才进', () => {
    const poor = fresh({ benming: benming({ xp: 100, temper: 12 }) });
    expect(() => run(poor, 'do_bmadv')).toThrow();
    const ready = run(fresh({ benming: benming({ tier: 1, xp: 100, temper: 20 }) }), 'do_bmadv');
    expect(view(ready.state).tier).toBe(2);
    const tier3 = fresh({ benming: benming({ tier: 3, xp: 100, temper: 45 }) });
    expect(() => run(tier3, 'do_bmadv')).toThrow();
  });

  it('同器形三路在战斗中打出不同日志', () => {
    const logs = new Map<string, string[]>();
    for (const path of ['blade', 'swift', 'ward']) {
      const state = apply(
        fresh({ benming: benming({ path }), mp: 100 }),
        cmdStartCombat,
        undefined,
        options,
      ).state;
      const near = apply(state, cmdCombatAction, { sub: 'move', arg: 'near' }, options).state;
      const result = apply(near, cmdCombatAction, { sub: 'ext', arg: 'bm_skill' }, options);
      const battle = (near.domains.combat as Record<string, unknown>).combat as Record<
        string,
        unknown
      >;
      const acts = (battle.actions as Record<string, unknown>[]) ?? [];
      const inst = acts.find((a) => a.sub === 'ext' && a.arg === 'bm_skill');
      expect(String(inst?.reason ?? '')).toBe('');
      logs.set(
        path,
        result.events.filter((event) => event.type === 'log').map((event) => String(event.text)),
      );
    }
    const joined = [...logs.values()].map((rows) => rows.join('\n'));
    expect(joined[0]).not.toBe(joined[1]);
    expect(joined[1]).not.toBe(joined[2]);
  });
});

describe('W4-1 P1 器域与器劫（2026-12-09）', () => {
  it('合道后方可渡器劫；感悟不足被拒', () => {
    const tier3 = fresh({ benming: benming({ tier: 3, domainXp: 100 }) });
    expect(() => run(tier3, 'do_bmdomain')).toThrow();
    const lowXp = fresh({ benming: benming({ tier: 4, domainXp: 40 }) });
    expect(() => run(lowXp, 'do_bmdomain')).toThrow();
  });

  it('器劫预兆只报成算与裂纹，不改状态', () => {
    const result = run(fresh({ benming: benming({ tier: 4, temper: 60, scar: 1 }) }), 'do_bmtrial');
    expect(Number(view(result.state).domain ?? 0)).toBe(0);
    expect(
      result.events.some((event) => event.type === 'log' && String(event.text).includes('成算')),
    ).toBe(true);
  });

  it('器域突破要么开层要么留裂纹，材料照扣', () => {
    const state = fresh({
      benming: benming({ tier: 4, domainXp: 100, temper: 100 }),
      bagMat: { tianQueJin: 2 },
    });
    const result = run(state, 'do_bmdomain');
    const after = view(result.state);
    const opened = Number(after.domain) === 1;
    const scarred = Number(after.scar) === 1 && Number(after.dmg) >= 20;
    expect(opened || scarred).toBe(true);
    expect(Number((toLegacyView(result.state).bagMat as Record<string, number>).tianQueJin)).toBe(
      0,
    );
  });

  it('合道后祭炼兼加器域感悟', () => {
    const state = fresh({ benming: benming({ tier: 4, domainXp: 0 }), stones: 100 });
    const result = run(state, 'do_bmrefine');
    expect(Number(view(result.state).domainXp)).toBe(20);
  });
});

describe('器域器劫文案（增量文本第二批）', () => {
  const rows = (): Record<string, unknown>[] => CONTENT.NATAL_GROWTH as Record<string, unknown>[];

  it('器域三层各带 2 条温养文案，器劫三层带四键', () => {
    const domain = rows().filter((row) => row.kind === 'domain');
    expect(domain).toHaveLength(3);
    for (const row of domain) {
      const warm = ((row.texts as Record<string, unknown>)?.warm ?? []) as string[];
      expect(warm).toHaveLength(2);
      for (const text of warm) expect(text.length).toBeGreaterThan(10);
    }
    const trial = rows().filter((row) => row.kind === 'trial');
    expect(trial).toHaveLength(3);
    for (const row of trial) {
      const texts = (row.texts ?? {}) as Record<string, unknown>;
      for (const key of ['warn', 'prompt', 'success', 'fail']) {
        expect(String(texts[key] ?? '').length).toBeGreaterThan(10);
      }
    }
  });

  it('开域后祭炼打出当层温养文案', () => {
    const row = rows().find((item) => item.kind === 'domain' && item.level === 1) as Record<
      string,
      unknown
    >;
    const warm = new Set(((row.texts as Record<string, unknown>).warm as string[]) ?? []);
    const result = run(
      fresh({ benming: benming({ tier: 4, domain: 1 }), stones: 100 }),
      'do_bmrefine',
    );
    const hits = result.events.filter(
      (event) => event.type === 'log' && warm.has(String(event.text)),
    );
    expect(hits.length).toBe(1);
  });

  it('器劫预兆带预兆与临头文案，成算照报', () => {
    const result = run(fresh({ benming: benming({ tier: 4, temper: 60 }) }), 'do_bmtrial');
    const joined = result.events
      .filter((event) => event.type === 'log')
      .map((event) => String(event.text))
      .join('\n');
    expect(joined).toContain('器域上空乌云汇聚');
    expect(joined).toContain('须以道心与本命精元护持器灵');
    expect(joined).toContain('成算');
  });
});
