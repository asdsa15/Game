import { describe, expect, it } from 'vitest';
import {
  apply,
  createGame,
  CULTIVATE_DEFAULTS,
  currentXun,
  daotraceCap,
  daotraceMultiplier,
  effectiveDaotrace,
  gainCombatDaotrace,
  gainCombatDaotraceTracked,
  gainCraftDaotrace,
  gainCultivationYearDaotrace,
  gainDaotrace,
  gainDungeonDaotrace,
  gainSkillDaotrace,
  makeRng,
  requireDaotrace,
  setDaotraceMain,
  setDaotraceSub,
  type CmdCtx,
  type CombatState,
  type Command,
  type GameState,
} from '../src/index.ts';

const content = {
  SKILLS: [],
  XIAN_REALMS: [{ id: 'lianqi' }, { id: 'zhuji' }],
  DAOTRACE_CAP: { lianqi: 1000, zhuji: 3000 },
  DAOTONG: { huo: ['fire_skill'] },
  GONGFA: [{ id: 'fire_skill', name: '离火术', role: 'fa', el: 'fire', tier: 'huang' }],
};

function state(): GameState {
  const value = createGame({ seed: 'dao', contentVersion: 'test', now: 0 });
  value.domains.cultivate = { ...structuredClone(CULTIVATE_DEFAULTS), xRealm: 0 };
  value.domains.daotrace = {
    traces: { fire: 250, water: 100 },
    main: 'fire',
    sub: 'water',
    mainReadyTurn: 0,
    subReadyTurn: 0,
  };
  return value;
}

function context(input: GameState = state()): CmdCtx {
  return { s: input, c: content, rng: makeRng(1), emit: () => {}, now: () => 0 };
}

function run<A>(input: GameState, command: Command<A>, args?: A): GameState {
  return apply(input, command, args, { content, now: () => 0 }).state;
}

describe('分道道痕', () => {
  it('主修 100%、副修 60%、未选 0%，每 100 道一阶', () => {
    const ctx = context();
    expect(daotraceMultiplier(ctx, 'fire')).toBeCloseTo(1.2);
    expect(daotraceMultiplier(ctx, 'water')).toBeCloseTo(1.06);
    expect(daotraceMultiplier(ctx, 'earth')).toBe(1);
  });

  it('按境界读取道痕生效上限，超出仍累计', () => {
    const input = state();
    input.domains.cultivate = { ...input.domains.cultivate!, xRealm: 1 };
    const ctx = context(input);
    expect(daotraceCap(ctx)).toBe(3000);
    gainDaotrace(ctx, 'fire', 5000);
    expect(requireDaotrace(input).traces.fire).toBe(5250);
    expect(effectiveDaotrace(ctx, 'fire')).toBe(3000);
    expect(daotraceMultiplier(ctx, 'fire')).toBeCloseTo(4);
  });

  it('战斗同脉每场最多 5 道，六转以上每次 2 道', () => {
    const input = state();
    let ctx = context(input);
    expect(gainCombatDaotrace(ctx, 'fire', 0)).toBe(1);
    expect(gainCombatDaotrace(ctx, 'fire', 1)).toBe(1);
    expect(gainCombatDaotrace(ctx, 'fire', 4)).toBe(1);
    expect(gainCombatDaotrace(ctx, 'fire', 5)).toBe(0);
    input.domains.cultivate = { ...input.domains.cultivate!, xRealm: 5 };
    ctx = context(input);
    expect(gainCombatDaotrace(ctx, 'water', 0)).toBe(2);
  });

  it('战斗内按道脉分别记账，同脉五道后停止', () => {
    const value = context();
    const combat: CombatState = {};
    for (let index = 0; index < 6; index++) gainCombatDaotraceTracked(value, combat, 'fire');
    gainCombatDaotraceTracked(value, combat, 'water');
    expect(combat.daotraceGain).toEqual({ fire: 5, water: 1 });
    expect(requireDaotrace(value.s).traces).toMatchObject({ fire: 255, water: 101 });
  });

  it('从功法道脉解析战斗术法并写入对应道痕', () => {
    const value = context();
    const combat: CombatState = {};
    expect(gainSkillDaotrace(value, combat, '离火术')).toBe(1);
    expect(requireDaotrace(value.s).traces.huo).toBe(1);
    expect(combat.daotraceGain).toEqual({ huo: 1 });
  });

  it('炼丹成功 +5，副本首通 +10', () => {
    const ctx = context();
    expect(gainCraftDaotrace(ctx, 'fire')).toBe(5);
    expect(gainDungeonDaotrace(ctx, 'fire')).toBe(10);
    expect(requireDaotrace(ctx.s).traces.fire).toBe(265);
  });

  it('闭关满年主修 +2、副修 +1', () => {
    const ctx = context();
    gainCultivationYearDaotrace(ctx);
    expect(requireDaotrace(ctx.s).traces).toMatchObject({ fire: 252, water: 101 });
  });

  it('主修需 100 道痕，副修无门槛', () => {
    expect(() => run(state(), setDaotraceMain, 'earth')).toThrow(/100/);
    const next = run(state(), setDaotraceSub, 'earth');
    expect(requireDaotrace(next).sub).toBe('earth');
  });

  it('改修冷却 30 日，同脉主副互斥', () => {
    const input = state();
    input.meta.turn = 2;
    input.meta.xun = 1;
    const next = run(input, setDaotraceMain, 'water');
    expect(currentXun(context(next))).toBe(7);
    expect(requireDaotrace(next)).toMatchObject({ main: 'water', sub: null, mainReadyTurn: 10 });
    expect(() => run(next, setDaotraceSub, 'fire')).toThrow(/冷却/);
  });

  it('增益不会写负数或非有限值', () => {
    const ctx = context();
    expect(gainDaotrace(ctx, 'fire', -10)).toBe(0);
    expect(gainDaotrace(ctx, '', 10)).toBe(0);
    expect(requireDaotrace(ctx.s).traces.fire).toBe(250);
  });
});
