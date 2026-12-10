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

const BEAST_IDS = ['huyao', 'jiaolong', 'shixiong', 'yanque', 'xuangui', 'leiying'];

function fresh(
  barn: Record<string, unknown>[],
  overrides: Record<string, unknown> = {},
): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      ...overrides,
      barn,
      warBeast: 0,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const barnOf = (state: GameState): Record<string, unknown>[] =>
  toLegacyView(state).barn as Record<string, unknown>[];

const beast = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  name: id,
  bond: 0,
  ...extra,
});

describe('W4-4 灵兽进化', () => {
  it('表结构：18 行 = 6 类定位 + 6 兽 × 2/3 阶', () => {
    const rows = CONTENT.BEAST_GROWTH as Record<string, unknown>[];
    const cls = rows.filter((row) => row.kind !== 'evol');
    const evol = rows.filter((row) => row.kind === 'evol');
    expect(cls).toHaveLength(6);
    expect(evol).toHaveLength(12);
    for (const id of BEAST_IDS) {
      const mine = evol.filter((row) => row.beastId === id).map((row) => Number(row.stage));
      expect(mine.sort()).toEqual([2, 3]);
    }
    for (const row of evol)
      expect(String(row.art)).toBe(`front_beast_evol_${String(row.beastId)}_${String(row.stage)}`);
  });

  it('进化需亲密与灵石，旧档无 evol 字段按初形处理', () => {
    expect(() => run(fresh([beast('huyao', { bond: 30 })]), 'do_beastevo')).toThrow(/亲密不足/);
    expect(() => run(fresh([beast('huyao', { bond: 60 })], { stones: 10 }), 'do_beastevo')).toThrow(
      /灵石不足/,
    );

    const ok = run(fresh([beast('huyao', { bond: 60 })], { stones: 1000 }), 'do_beastevo');
    expect(Number(barnOf(ok.state)[0]!.evol)).toBe(2);
  });

  it('三阶后不可再进化；无进化路径的兽直接拒绝', () => {
    expect(() =>
      run(fresh([beast('huyao', { bond: 99, evol: 3 })], { stones: 1000 }), 'do_beastevo'),
    ).toThrow(/形态尽头/);
    expect(() =>
      run(fresh([beast('unknown_beast', { bond: 99 })], { stones: 1000 }), 'do_beastevo'),
    ).toThrow(/形态尽头/);
  });

  it('探索涨亲密，梳养每满 100 点抬一次妖力', () => {
    const explored = run(
      fresh([beast('jiaolong', { bond: 10 })], { stones: 1000 }),
      'do_beastexplore',
    );
    expect(Number(barnOf(explored.state)[0]!.bond)).toBeGreaterThan(10);

    let state = fresh([beast('jiaolong', { bond: 10, groomXp: 80 })], { stones: 2000 });
    for (let i = 0; i < 1; i += 1) state = run(state, 'do_beastgroom').state;
    expect(Number(barnOf(state)[0]!.groomXp)).toBe(5);
    expect(Number(toLegacyView(state).beastPower)).toBeCloseTo(1.02, 5);
  });
});

describe('进化判词与脉系名（增量文本第二批）', () => {
  it('六兽十二行全部具备判词/短注/脉系名', () => {
    const evol = (CONTENT.BEAST_GROWTH as Record<string, unknown>[]).filter(
      (row) => row.kind === 'evol',
    );
    const withText = evol.filter((row) =>
      String((row.texts as Record<string, unknown>)?.evol ?? ''),
    );
    expect(withText).toHaveLength(12);
    expect([...new Set(withText.map((row) => String(row.beastId)))].sort()).toEqual([
      'huyao',
      'jiaolong',
      'leiying',
      'shixiong',
      'xuangui',
      'yanque',
    ]);
    for (const row of withText) {
      expect(String(row.epithet ?? '').length).toBeGreaterThan(1);
      expect(String((row.texts as Record<string, unknown>).note ?? '').length).toBeGreaterThan(5);
    }
  });

  it('进化时先出判词，再报脉系名与被动，末附短注', () => {
    const result = run(fresh([beast('huyao', { bond: 60 })], { stones: 1000 }), 'do_beastevo');
    const joined = result.events
      .filter((event) => event.type === 'log')
      .map((event) => String(event.text))
      .join('\n');
    expect(joined).toContain('月落寒潭');
    expect(joined).toContain('霜刃雪狐');
    expect(joined).toContain('吐息含锋');
  });
});

describe('灵兽三阶显化被动（W4-4）', () => {
  function fight(beastId: string, evol: number): string {
    let state = apply(
      fresh([beast(beastId, { bond: 60, evol })], { stones: 1000 }),
      cmdStartCombat,
      undefined,
      options,
    ).state;
    let logs = '';
    for (let i = 0; i < 5; i += 1) {
      const result = apply(state, cmdCombatAction, { sub: 'attack' }, options);
      state = result.state;
      logs += result.events
        .filter((event) => event.type === 'log')
        .map((event) => String(event.text))
        .join('\n');
      if (logs.includes('狐火') || logs.includes('崩山一击') || logs.includes('雷羽一振')) break;
      if (state.meta.phase !== 'combat') break;
    }
    return logs;
  }

  it('三阶狐妖命中后上灼烧，二阶不触发', () => {
    expect(fight('huyao', 3)).toContain('狐火');
    expect(fight('huyao', 2)).not.toContain('狐火');
  });

  it('三阶石熊崩山破防、三阶雷鹰引雷追伤', () => {
    expect(fight('shixiong', 3)).toContain('崩山一击');
    expect(fight('leiying', 3)).toContain('雷羽一振');
  });
});
