import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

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

const sectOf = (state: GameState): Record<string, unknown> =>
  (toLegacyView(state).sect as Record<string, unknown>) ?? {};

const sectBase = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  rank: 1,
  contrib: 1000,
  hall: 0,
  peak: null,
  joinedTurn: 1,
  sworn: true,
  prestige: 0,
  buildings: {},
  tournaments: [],
  tasksDone: 0,
  dutyDone: 0,
  ...overrides,
});

describe('W4-2 宗门：表结构与身份线', () => {
  it('SECT_GROWTH 五类行齐备，建筑 5 张全带 art', () => {
    const rows = CONTENT.SECT_GROWTH as Record<string, unknown>[];
    const kind = (name: string) => rows.filter((row) => row.kind === name);
    expect(kind('faction')).toHaveLength(3);
    expect(kind('hall')).toHaveLength(4);
    expect(kind('building')).toHaveLength(5);
    expect(kind('tier')).toHaveLength(4);
    expect(kind('tournament')).toHaveLength(3);
    for (const row of kind('building'))
      expect(String(row.art)).toMatch(/^front_sect_build_[a-z]+$/);
  });

  it('派系需内门以上且择定不改', () => {
    const low = run(fresh({ sect: sectBase({ rank: 0 }) }), 'do_sectfaction', ['zheng']);
    expect(String(sectOf(low.state).faction ?? '')).toBe('');
    const ok = run(fresh({ sect: sectBase() }), 'do_sectfaction', ['jin']);
    expect(sectOf(ok.state).faction).toBe('jin');
    expect(() => run(ok.state, 'do_sectfaction', ['zheng'])).toBeDefined();
    const again = run(ok.state, 'do_sectfaction', ['zheng']);
    expect(sectOf(again.state).faction).toBe('jin');
  });

  it('差事每月一次，贡献与声望入账', () => {
    const first = run(fresh({ sect: sectBase() }), 'do_sectduty');
    const sect = sectOf(first.state);
    expect(Number(sect.contrib)).toBeGreaterThan(1000);
    expect(Number(sect.prestige)).toBe(4);
    expect(Number(sect.dutyDone)).toBe(1);
  });

  it('升阶缺口按项提示，不只说贡献不足', () => {
    const state = fresh({ sect: sectBase({ contrib: 400, prestige: 10, tasksDone: 0 }) });
    const result = run(state, 'do_sectup');
    const text = result.events
      .filter((event) => event.type === 'log' || event.type === 'notice')
      .map((event) => String(event.text ?? ''))
      .join('\n');
    expect(text).toContain('贡献');
    expect(text).toContain('声望');
    expect(sectOf(result.state).rank).toBe(1);
  });

  it('建筑升级扣贡献并记等级', () => {
    const state = fresh({ sect: sectBase({ contrib: 6000 }) });
    const built = run(state, 'do_sectbuild', ['library']);
    expect(sectOf(built.state).buildings).toMatchObject({ library: 1 });
    expect(Number(sectOf(built.state).contrib)).toBe(5400);
    expect(() =>
      run(fresh({ sect: sectBase({ contrib: 10 }) }), 'do_sectbuild', ['library']),
    ).not.toThrow();
  });

  it('大比一年一次，记录年份与名次', () => {
    const state = fresh({ sect: sectBase({ prestige: 300 }) });
    const first = run(state, 'do_secttournament');
    const history = sectOf(first.state).tournaments as { year: number; rank: number }[];
    expect(history.length).toBe(1);
    expect(history[0]?.rank).toBeGreaterThan(0);
    const second = run(first.state, 'do_secttournament');
    expect((sectOf(second.state).tournaments as unknown[]).length).toBe(1);
  });
});

describe('W4-2 宗门月结与殿堂 perk', () => {
  it('月结扣上供、发月俸，欠缴记 sectArrears', async () => {
    const { settleSectMonth } = await import('../src/rules/sect.ts');
    const settle = (state: GameState): GameState => {
      settleSectMonth({
        s: state,
        c: CONTENT,
        rng: { next: () => 0.5 },
        emit: () => undefined,
      } as never);
      return state;
    };
    const arrearsOf = (state: GameState): number =>
      Number((state.domains.sect as Record<string, number>).sectArrears ?? 0);
    const rich = settle(fresh({ sect: sectBase({ rank: 2 }), stones: 5000 }));
    expect(arrearsOf(rich)).toBe(0);
    // 内门月俸 60、上供 12 → 净 +48
    expect(Number(toLegacyView(rich).stones)).toBe(5048);
    // 记名弟子无月俸（pay 0），上供 10 石付不出 → 记欠
    const poor = settle(fresh({ sect: sectBase({ rank: 0 }), stones: 0 }));
    expect(arrearsOf(poor)).toBeGreaterThan(0);
  });

  it('炼丹殿/演武场建筑给月度丹药与声望', async () => {
    const { settleSectMonth } = await import('../src/rules/sect.ts');
    const state = fresh({
      sect: sectBase({ buildings: { alchemy: 2, arena: 1 } }),
      stones: 5000,
    });
    const before = Number((toLegacyView(state).bag as Record<string, number>).pillHp ?? 0);
    settleSectMonth({
      s: state,
      c: CONTENT,
      rng: { next: () => 0.5 },
      emit: () => undefined,
    } as never);
    const pills = Number((toLegacyView(state).bag as Record<string, number>).pillHp ?? 0);
    expect(pills).toBe(before + 2);
    expect(Number(sectOf(state).prestige)).toBe(1);
  });

  it('炼宝殿 perk 降低本命淬炼材料，御兽殿降喂养价', () => {
    const temper = run(
      fresh({
        sect: sectBase({ hall: 0 }),
        benming: { form: 'sword', tier: 2, temper: 0 },
        bagMat: { tieMu: 5 },
      }),
      'do_bmtemper',
    );
    expect(Number((toLegacyView(temper.state).bagMat as Record<string, number>).tieMu)).toBe(4);
    const plain = run(
      fresh({
        sect: sectBase({ hall: 3 }),
        benming: { form: 'sword', tier: 2, temper: 0 },
        bagMat: { tieMu: 5 },
      }),
      'do_bmtemper',
    );
    expect(Number((toLegacyView(plain.state).bagMat as Record<string, number>).tieMu)).toBe(3);
    const fed = run(
      fresh({
        sect: sectBase({ hall: 2 }),
        stones: 1000,
        barn: [{ id: 'huyao', name: '狐妖', el: 'wood', bond: 60, power: 1 }],
      }),
      'do_beastfeed',
    );
    expect(Number(toLegacyView(fed.state).stones)).toBe(904);
  });
});
