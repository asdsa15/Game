import { describe, expect, it } from 'vitest';
import { apply } from '../src/engine/apply.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import type { GameEvent } from '../src/engine/events.ts';
import { makeRng } from '../src/engine/rng.ts';
import { createGame } from '../src/create.ts';
import { cmdCaveHarvest, cmdCavePlant, cmdCavePromote } from '../src/commands/world/cave.ts';
import {
  caveDisasterChance,
  caveWarning,
  getCaveDisasterInfo,
  harvestCave,
  plantCave,
  promoteCave,
  refreshCaveDisaster,
  settleCaveDisaster,
  settleCaveMonth,
  settleCaveYear,
  triggerCaveDisaster,
  upgradeCaveFacility,
} from '../src/rules/cave.ts';
import { CAVE_DEFAULTS, caveOf, type CaveState } from '../src/state/cave.ts';
import { CULTIVATE_DEFAULTS } from '../src/state/cultivate.ts';
import { DAOTRACE_DEFAULTS } from '../src/state/daotrace.ts';
import type { GameState } from '../src/state/types.ts';

const CONTENT = {
  CAVE: {
    FOUNDATION_OUT: [
      {
        id: 'spring',
        name: '灵泉',
        kind: '生产',
        art: 'cave_spring',
        max_lv: 5,
        out: '@主道',
        per_year: 10,
        output: 999,
        need: { stones: 100 },
      },
      {
        id: 'array',
        name: '阵坛',
        kind: '防御',
        art: 'cave_array',
        max_lv: 5,
        out: '@主道',
        per_year: 5,
        need: { stones: 200 },
      },
    ],
    PLANTS: [
      { id: 'grass', name: '灵草', per_year: 3, monthlyYield: 99, harvestYield: 2 },
      {
        id: 'orchid',
        name: '灵兰',
        seedId: 'seed',
        per_year: 4,
        harvest: { id: 'orchid', count: 1 },
      },
    ],
  },
  DISASTER: [
    {
      id: 'plague',
      name: '灵虫疫病',
      omen: '田里的泥一夜之间翻了上来。',
      kind: '荒兽',
      dao: ['water', 'fire'],
      test: 10,
      line: '瘴气入窍。',
      severity: 1,
      foundationReward: 400,
      daotraceReward: 25,
      lossRate: 0.05,
    },
    {
      id: 'leak',
      name: '灵脉泄漏',
      omen: '泉水忽然逆流。',
      kind: '劫气',
      dao: ['water'],
      test: 15,
      line: '地脉开裂。',
      severity: 2,
    },
    {
      id: 'tide',
      name: '兽潮来袭',
      omen: '山中兽影齐向东行。',
      kind: '荒兽',
      dao: ['fire'],
      test: 20,
      line: '凶兽叩门。',
      severity: 3,
    },
    {
      id: 'void',
      name: '虚空侵蚀',
      omen: '灯火无风自灭。',
      kind: '劫气',
      dao: ['void'],
      test: 25,
      line: '裂隙蔓延。',
      severity: 4,
    },
  ],
  MATERIAL_EXT: [
    { id: 'grass', name: '灵草种' },
    { id: 'seed', name: '兰种' },
  ],
};

function fresh(
  cave: Partial<CaveState> = {},
  legacy: Record<string, unknown> = {},
): CmdCtx & { events: GameEvent[] } {
  const state: GameState = createGame({ seed: 'cave-test', contentVersion: 'test', now: 0 });
  state.meta.started = true;
  state.meta.phase = 'play';
  state.domains.cultivate = structuredClone(CULTIVATE_DEFAULTS);
  state.domains.cave = {
    ...structuredClone(CAVE_DEFAULTS),
    ...cave,
    facilities: { ...(cave.facilities ?? {}) },
    plants: { ...(cave.plants ?? {}) },
    disaster: { ...CAVE_DEFAULTS.disaster, ...(cave.disaster ?? {}) },
  };
  state.domains.daotrace = {
    ...structuredClone(DAOTRACE_DEFAULTS),
    main: 'fire',
    traces: { fire: 20 },
  };
  state.domains.meta = { hp: 100, hpMax: 100, ...legacy };
  state.domains.economy = { bagMat: {}, ...legacy };
  const events: GameEvent[] = [];
  return {
    s: state,
    c: CONTENT,
    rng: makeRng(7),
    emit: (event) => events.push(event),
    now: () => 0,
    events,
  };
}

describe('仙窍年结', () => {
  it('按 per_year 与设施等级、灵植年产出结算并返回明细', () => {
    const ctx = fresh({
      foundation: 100,
      facilities: { spring: { level: 2 }, array: 1 },
      plants: { grass: 3 },
    });
    const result = settleCaveYear(ctx);
    expect(result).toMatchObject({
      facilityTotal: 25,
      plantTotal: 9,
      subtotal: 34,
      multiplier: 1,
      total: 34,
      foundationAfter: 134,
    });
    expect(result.facilities).toEqual([
      { id: 'spring', name: '灵泉', level: 2, output: 20 },
      { id: 'array', name: '阵坛', level: 1, output: 5 },
    ]);
    expect(result.plants).toEqual([{ id: 'grass', name: '灵草', level: 3, output: 9 }]);
    expect(
      ctx.events.some((event) => event.type === 'log' && event.text.includes('仙窍年结')),
    ).toBe(true);
  });

  it('闭关年总产出乘以 1.2', () => {
    const ctx = fresh({ facilities: { spring: 1 }, plants: { grass: 1 } });
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, meditate: true };
    expect(settleCaveYear(ctx)).toMatchObject({
      subtotal: 13,
      multiplier: 1.2,
      total: 16,
      foundationAfter: 16,
    });
  });

  it('设施等级最高按 5 级结算', () => {
    const ctx = fresh({ facilities: { spring: { level: 6 } } });
    expect(settleCaveYear(ctx)).toMatchObject({
      facilityTotal: 50,
      total: 50,
      facilities: [{ id: 'spring', level: 5, output: 50 }],
    });
  });

  it('没有设施和灵植时不产出也不写日志', () => {
    const ctx = fresh({ foundation: 12 });
    expect(settleCaveYear(ctx).total).toBe(0);
    expect(caveOf(ctx.s).foundation).toBe(12);
    expect(ctx.events).toEqual([]);
  });

  it('月结不增加底蕴，只推进灾兆与倒计时', () => {
    const ctx = fresh({
      foundation: 12,
      facilities: { spring: 5 },
      plants: { grass: 5 },
      disaster: { dueYear: 401, warned: false, activeId: null },
    });
    ctx.s.meta.year = 400;
    expect(settleCaveMonth(ctx)).toMatchObject({ total: 0, foundationAfter: 12 });
    expect(caveOf(ctx.s).foundation).toBe(12);
    expect(caveOf(ctx.s).disaster.warned).toBe(true);
    expect(
      ctx.events.some((event) => event.type === 'log' && event.text.includes('仙窍年结')),
    ).toBe(false);
  });
});

describe('仙窍升档', () => {
  it.each([
    [0, 50_000, 1],
    [1, 200_000, 2],
    [2, 1_000_000, 3],
  ])('%i 品达到门槛后升档并扣除一半底蕴', (grade, foundation, xRealm) => {
    const ctx = fresh({ grade, foundation, disastersSurvived: 1 });
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, xRealm };
    const result = promoteCave(ctx);
    expect(result).toMatchObject({
      previousGrade: grade,
      grade: grade + 1,
      required: foundation,
      spent: foundation / 2,
      foundationAfter: foundation / 2,
    });
    expect(caveOf(ctx.s).foundation).toBe(foundation / 2);
  });

  it('设施升档消耗 need.stones 且不能超过 5 级', () => {
    const ctx = fresh({ facilities: { spring: { level: 4, name: '灵泉' } } }, { stones: 100 });
    expect(upgradeCaveFacility(ctx, 'spring')).toMatchObject({
      levelBefore: 4,
      levelAfter: 5,
      maxLevel: 5,
      spent: 100,
    });
    expect(caveOf(ctx.s).facilities.spring).toEqual({ level: 5, name: '灵泉' });
    expect(ctx.s.domains.economy).toHaveProperty('stones', 0);
    expect(() => upgradeCaveFacility(ctx, 'spring')).toThrow(/上限为 5/);
    expect(caveOf(ctx.s).facilities.spring).toEqual({ level: 5, name: '灵泉' });
  });

  it('升档灵石不足时不修改设施', () => {
    const ctx = fresh({ facilities: { spring: 1 } }, { stones: 99 });
    expect(() => upgradeCaveFacility(ctx, 'spring')).toThrow(/灵石不足/);
    expect(caveOf(ctx.s).facilities.spring).toBe(1);
    expect(ctx.s.domains.economy).toHaveProperty('stones', 99);
  });

  it('底蕴不足时拒绝升档且不清零', () => {
    const ctx = fresh({ foundation: 49_999, disastersSurvived: 1 });
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, xRealm: 1 };
    expect(() => promoteCave(ctx)).toThrow(/底蕴不足/);
    expect(caveOf(ctx.s)).toMatchObject({ grade: 0, foundation: 49_999 });
  });

  it('境界不足时拒绝升档', () => {
    const ctx = fresh({ foundation: 50_000, disastersSurvived: 1 });
    expect(() => promoteCave(ctx)).toThrow(/境界/);
  });

  it('没有渡灾记录时拒绝升档', () => {
    const ctx = fresh({ foundation: 50_000 });
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, xRealm: 1 };
    expect(() => promoteCave(ctx)).toThrow(/渡过/);
  });

  it('特品仙窍不能继续升档', () => {
    const ctx = fresh({ grade: 3, foundation: 2_000_000, disastersSurvived: 2 });
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, xRealm: 4 };
    expect(() => promoteCave(ctx)).toThrow(/特品/);
  });
});

describe('仙窍地灾', () => {
  it('到期前一年预警且重复刷新不重复提示', () => {
    const ctx = fresh({ disaster: { dueYear: 401, warned: false, activeId: null } });
    ctx.s.meta.year = 400;
    expect(refreshCaveDisaster(ctx)).toBe(true);
    expect(refreshCaveDisaster(ctx)).toBe(false);
    expect(caveOf(ctx.s).disaster).toEqual({ dueYear: 401, warned: true, activeId: null });
    expect(caveWarning(ctx)).toMatchObject({
      level: 'warning',
      yearsRemaining: 1,
      omen: '田里的泥一夜之间翻了上来。',
      text: '下一次地灾到来：1年；田里的泥一夜之间翻了上来。',
    });
    for (const type of ['log', 'notice'] as const) {
      expect(
        ctx.events.some((event) => event.type === type && event.text.includes('田里的泥')),
      ).toBe(true);
    }
  });

  it('距离超过一年时没有预警', () => {
    const ctx = fresh({ disaster: { dueYear: 401, warned: false, activeId: null } });
    ctx.s.meta.year = 399;
    expect(refreshCaveDisaster(ctx)).toBe(false);
    expect(caveWarning(ctx)).toBeNull();
  });

  it('到期激活对应档位允许的地灾', () => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: false, activeId: null } });
    ctx.s.meta.year = 400;
    expect(triggerCaveDisaster(ctx)).toMatchObject({
      id: 'plague',
      test: 10,
      line: '瘴气入窍。',
      omen: '田里的泥一夜之间翻了上来。',
      kind: '荒兽',
      dao: ['water', 'fire'],
    });
    expect(getCaveDisasterInfo(ctx)).toMatchObject({
      activeId: 'plague',
      yearsRemaining: 0,
      warned: true,
    });
    expect(caveWarning(ctx)).toMatchObject({ level: 'danger', activeId: 'plague' });
  });

  it('未到期不激活，逾期会补触发且不重复抽取', () => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: false, activeId: null } });
    ctx.s.meta.year = 399;
    expect(triggerCaveDisaster(ctx)).toBeNull();
    ctx.s.meta.year = 402;
    const active = triggerCaveDisaster(ctx);
    expect(active?.id).toBe('plague');
    expect(triggerCaveDisaster(ctx)).toEqual(active);
    expect(ctx.rng.draws()).toBe(1);
  });

  it('月结到年自动预警并在到期年激活', () => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: false, activeId: null } });
    ctx.s.meta.year = 399;
    settleCaveMonth(ctx);
    expect(caveOf(ctx.s).disaster.activeId).toBeNull();
    ctx.s.meta.year = 400;
    settleCaveMonth(ctx);
    expect(caveOf(ctx.s).disaster.activeId).toBe('plague');
  });

  it('渡灾成功增加底蕴、主修道痕与次数，并按当前档期重置', () => {
    const ctx = fresh({
      grade: 1,
      foundation: 100,
      disaster: { dueYear: 400, warned: true, activeId: 'plague' },
    });
    ctx.s.meta.year = 400;
    const result = settleCaveDisaster(ctx, true);
    expect(result).toMatchObject({
      success: true,
      foundationReward: 400,
      daotraceId: 'fire',
      daotraceGained: 25,
      hpLost: 0,
      disastersSurvived: 1,
      dueYear: 420,
    });
    expect(caveOf(ctx.s)).toMatchObject({
      foundation: 500,
      disastersSurvived: 1,
      disaster: { dueYear: 420, warned: false, activeId: null },
    });
    expect(ctx.s.domains.daotrace).toHaveProperty('traces.fire', 45);
  });

  it.each([
    [['water', 'fire'], 'fire'],
    [['water'], 'water'],
    [['void'], 'fire'],
  ])('渡灾道痕按 dao 优先匹配主副修，未匹配回退主修：%j', (dao, expected) => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: true, activeId: 'plague' } });
    ctx.s.meta.year = 400;
    ctx.s.domains.daotrace = {
      ...DAOTRACE_DEFAULTS,
      main: 'fire',
      sub: 'water',
      traces: { fire: 20, water: 10 },
    };
    ctx.c = { ...CONTENT, DISASTER: [{ ...CONTENT.DISASTER[0], dao }] };
    expect(settleCaveDisaster(ctx, true).daotraceId).toBe(expected);
    expect(ctx.s.domains.daotrace).toHaveProperty(
      `traces.${expected}`,
      expected === 'fire' ? 45 : 35,
    );
  });

  it('渡灾失败损失一级设施并重创气血，不增加渡灾次数', () => {
    const ctx = fresh(
      {
        foundation: 100,
        facilities: { spring: { level: 2, name: '灵泉' }, array: 1 },
        disaster: { dueYear: 400, warned: true, activeId: 'plague' },
      },
      { hp: 90 },
    );
    ctx.s.meta.year = 400;
    const result = settleCaveDisaster(ctx, false);
    expect(result).toMatchObject({
      success: false,
      foundationReward: 0,
      hpLost: 25,
      disastersSurvived: 0,
      dueYear: 410,
    });
    expect(result.facilityLost).toMatchObject({ id: 'array', levelBefore: 1, levelAfter: 0 });
    expect(caveOf(ctx.s).facilities).toEqual({ spring: { level: 2, name: '灵泉' }, array: 0 });
    expect(ctx.s.domains.meta).toHaveProperty('hp', 65);
  });

  it('没有设施时失败仍造成气血重创且保留一线生机', () => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: true, activeId: 'plague' } });
    ctx.s.meta.year = 400;
    expect(settleCaveDisaster(ctx, false)).toMatchObject({ facilityLost: null, hpLost: 25 });
    expect(ctx.s.domains.meta).toHaveProperty('hp', 75);
  });

  it('没有活动地灾时不能结算', () => {
    expect(() => settleCaveDisaster(fresh(), true)).toThrow(/没有待渡/);
  });

  it('显式成功率优先于实力公式', () => {
    const ctx = fresh({ disaster: { dueYear: 400, warned: true, activeId: 'plague' } });
    ctx.c = { ...CONTENT, DISASTER: [{ ...CONTENT.DISASTER[0], chance: 0.42 }] };
    expect(caveDisasterChance(ctx)).toBe(0.42);
  });
});

describe('仙窍灵植', () => {
  it('允许 plantId 自身作为种源并累加种植数量', () => {
    const ctx = fresh({}, { bagMat: { grass: 3 } });
    expect(plantCave(ctx, 'grass', 2)).toEqual({
      plantId: 'grass',
      seedId: 'grass',
      seedSpent: 2,
      planted: 2,
      total: 2,
    });
    expect(ctx.s.domains.economy).toHaveProperty('bagMat.grass', 1);
    expect(caveOf(ctx.s).plants.grass).toBe(2);
  });

  it('兼容独立 seedId 种源', () => {
    const ctx = fresh({ plants: { orchid: 1 } }, { bagMat: { seed: 2 } });
    expect(plantCave(ctx, 'orchid', 2)).toMatchObject({ seedId: 'seed', total: 3 });
    expect(ctx.s.domains.economy).toHaveProperty('bagMat.seed', 0);
  });

  it('种源不足或数量非法时不修改状态', () => {
    const ctx = fresh({}, { bagMat: { grass: 1 } });
    expect(() => plantCave(ctx, 'grass', 2)).toThrow(/种源不足/);
    expect(() => plantCave(ctx, 'grass', 0)).toThrow(/整数/);
    expect(() => plantCave(ctx, 'unknown', 1)).toThrow(/未定义/);
    expect(caveOf(ctx.s).plants).toEqual({});
    expect(ctx.s.domains.economy).toHaveProperty('bagMat.grass', 1);
  });

  it('种植不超过灵植容量且超限时不扣种源', () => {
    const ctx = fresh({ plants: { grass: 1 } }, { bagMat: { grass: 3 } });
    ctx.c = {
      ...CONTENT,
      CAVE: {
        ...CONTENT.CAVE,
        PLANTS: CONTENT.CAVE.PLANTS.map((row) =>
          row.id === 'grass' ? { ...row, max_lv: 2 } : row,
        ),
      },
    };
    expect(() => plantCave(ctx, 'grass', 2)).toThrow(/种植上限为 2/);
    expect(ctx.s.domains.economy).toHaveProperty('bagMat.grass', 3);
    expect(caveOf(ctx.s).plants.grass).toBe(1);
  });

  it('收获全部灵植、写入材料并清空种植', () => {
    const ctx = fresh({ plants: { grass: 3, orchid: 2 } });
    expect(harvestCave(ctx)).toEqual({
      items: [
        { plantId: 'grass', itemId: 'grass', name: '灵草种', count: 6 },
        { plantId: 'orchid', itemId: 'orchid', name: '灵兰', count: 2 },
      ],
      harvested: 8,
    });
    expect(ctx.s.domains.economy).toHaveProperty('bagMat', { grass: 6, orchid: 2 });
    expect(caveOf(ctx.s).plants).toEqual({});
  });

  it('空地不能收获', () => {
    expect(() => harvestCave(fresh())).toThrow(/没有可收获/);
  });

  it('三个世界命令通过统一 apply 入口且入参不可变', () => {
    const ctx = fresh(
      { foundation: 50_000, disastersSurvived: 1, plants: { grass: 2 } },
      { bagMat: { grass: 2 } },
    );
    ctx.s.domains.cultivate = { ...CULTIVATE_DEFAULTS, xRealm: 1 };
    const before = structuredClone(ctx.s);
    const planted = apply(ctx.s, cmdCavePlant, { plantId: 'grass', n: 1 }, { content: CONTENT });
    const promoted = apply(planted.state, cmdCavePromote, undefined, { content: CONTENT });
    const harvested = apply(promoted.state, cmdCaveHarvest, undefined, { content: CONTENT });
    expect(ctx.s).toEqual(before);
    expect(caveOf(harvested.state)).toMatchObject({ grade: 1, foundation: 25_000, plants: {} });
    expect(harvested.state.domains.economy).toHaveProperty('bagMat.grass', 7);
  });
});
