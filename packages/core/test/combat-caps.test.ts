import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import {
  DEFAULT_COMBAT_CAPS,
  clampBurnMul,
  clampGuard,
  clampHealBonus,
  clampPoisonPct,
  clampShred,
  readCombatCaps,
  resolveDamage,
} from '../src/index.ts';

/**
 * 《战斗与经济优化方案》§3.1 / §6.1 的验收。
 *
 * 每条用例的目标都是「把对应 cap 去掉后必红」——不是复述实现。
 * 方案 12-05 复核明确：给已有上限的项（deflect / 敌方 ratio / 敌方 reduction /
 * momentum / 战力乘子 / shiLayers / 丹药 / 治疗量）再写断言只会永远绿，
 * 所以这里只测**真缺的 6 项**。
 */

const base = {
  ratio: 1,
  foeMax: 1000,
  base: 0.19,
  mult: 1,
  ke: 1,
  atk: 0,
  fate: 1,
  buff: 1,
  pre: 1,
  deflect: 0,
  observed: false,
  shred: 0,
  shredV: 0,
  guard: 0,
  variance: 1,
};

describe('COMBAT_CAPS 表读取', () => {
  it('真实内容包里能读到 COMBAT_CAPS（表与代码接上了，不是各写各的）', () => {
    const caps = readCombatCaps(CONTENT);
    expect(caps.playerGuardCap).toBe(0.95);
    expect(caps.shredCap).toBe(1);
    expect(caps.burnMulCap).toBe(2);
    expect(caps.poisonPctCap).toBe(0.08);
    expect(caps.healBonusCap).toBe(1);
    expect(caps.ctrlImmuneTurns).toBe(3);
    expect(caps.maxTicks).toBe(400);
    // 与默认值一致说明表没被读到、只是回落了默认——这条用来抓"接了个寂寞"
    expect(caps).toEqual(DEFAULT_COMBAT_CAPS);
  });

  it('缺表时回落到默认值，不抛错（旧内容包/旧存档要能跑）', () => {
    expect(readCombatCaps({})).toEqual(DEFAULT_COMBAT_CAPS);
    expect(readCombatCaps(null)).toEqual(DEFAULT_COMBAT_CAPS);
    expect(readCombatCaps(undefined)).toEqual(DEFAULT_COMBAT_CAPS);
  });

  it('键值对象形态可读', () => {
    const caps = readCombatCaps({ COMBAT_CAPS: { PLAYER_GUARD_CAP: 0.5, MAX_TICKS: 120 } });
    expect(caps.playerGuardCap).toBe(0.5);
    expect(caps.maxTicks).toBe(120);
    // 未提供的键回落默认
    expect(caps.burnMulCap).toBe(DEFAULT_COMBAT_CAPS.burnMulCap);
  });

  it('行数组形态可读（{id, value}）', () => {
    const caps = readCombatCaps({
      COMBAT_CAPS: [
        { id: 'SHRED_CAP', value: 2.5 },
        { id: 'CTRL_IMMUNE_TURNS', value: 5 },
      ],
    });
    expect(caps.shredCap).toBe(2.5);
    expect(caps.ctrlImmuneTurns).toBe(5);
  });

  it('非法值不污染其它键（一个键写坏不该让整场战斗读不到 cap）', () => {
    const caps = readCombatCaps({
      COMBAT_CAPS: { PLAYER_GUARD_CAP: -1, SHRED_CAP: 'abc', MAX_TICKS: null },
    });
    expect(caps.playerGuardCap).toBe(DEFAULT_COMBAT_CAPS.playerGuardCap);
    expect(caps.shredCap).toBe(DEFAULT_COMBAT_CAPS.shredCap);
    expect(caps.maxTicks).toBe(DEFAULT_COMBAT_CAPS.maxTicks);
  });
});

describe('玩家侧 guard 减伤上限', () => {
  it('guard = 1.5 时伤害必须为正（无 clamp 会算出负伤害，等于把敌人打活）', () => {
    const normal = resolveDamage({ ...base });
    const overGuarded = resolveDamage({ ...base, guard: 1.5 });
    expect(overGuarded).toBeGreaterThan(0);
    // 减伤被夹在 0.95，所以残伤是原伤害的 5%
    expect(overGuarded).toBe(Math.round(normal * 0.05));
  });

  it('guard 恰在上限内不被改动', () => {
    expect(resolveDamage({ ...base, guard: 0.5 })).toBe(Math.round(base.foeMax * 0.19 * 0.5));
  });

  it('clampGuard 把超限值压到 cap、负值归零', () => {
    expect(clampGuard(1.5, DEFAULT_COMBAT_CAPS)).toBe(DEFAULT_COMBAT_CAPS.playerGuardCap);
    expect(clampGuard(-3, DEFAULT_COMBAT_CAPS)).toBe(0);
  });
});

describe('玩家侧 shredV 增伤上限', () => {
  it('shredV = 5 时增伤被夹到 SHRED_CAP', () => {
    const normal = resolveDamage({ ...base });
    const shredded = resolveDamage({ ...base, shred: 3, shredV: 5 });
    expect(shredded).toBe(Math.round(normal * (1 + DEFAULT_COMBAT_CAPS.shredCap)));
  });

  it('shred 层数为 0 时不生效（判据是层数不是倍率）', () => {
    expect(resolveDamage({ ...base, shred: 0, shredV: 5 })).toBe(Math.round(base.foeMax * 0.19));
  });

  it('clampShred 压到 cap', () => {
    expect(clampShred(5, DEFAULT_COMBAT_CAPS)).toBe(DEFAULT_COMBAT_CAPS.shredCap);
  });
});

describe('灼烧 mul 与中毒 pct 上限', () => {
  it('burn mul 夹到 BURN_MUL_CAP（每跳不超过 4.5% × 2）', () => {
    expect(clampBurnMul(10, DEFAULT_COMBAT_CAPS)).toBe(DEFAULT_COMBAT_CAPS.burnMulCap);
    expect(clampBurnMul(1.2, DEFAULT_COMBAT_CAPS)).toBe(1.2);
    // mul 低于 1 时按 1 起算，避免内容表写出负跳伤
    expect(clampBurnMul(0.1, DEFAULT_COMBAT_CAPS)).toBe(1);
  });

  it('poison pct 夹到 POISON_PCT_CAP', () => {
    expect(clampPoisonPct(0.5, DEFAULT_COMBAT_CAPS)).toBe(DEFAULT_COMBAT_CAPS.poisonPctCap);
    expect(clampPoisonPct(0.02, DEFAULT_COMBAT_CAPS)).toBe(0.02);
  });
});

describe('治疗加成系数上限', () => {
  it('heal 系数夹到 HEAL_BONUS_CAP', () => {
    expect(clampHealBonus(50, DEFAULT_COMBAT_CAPS)).toBe(DEFAULT_COMBAT_CAPS.healBonusCap);
    expect(clampHealBonus(-1, DEFAULT_COMBAT_CAPS)).toBe(0);
    expect(clampHealBonus(0.3, DEFAULT_COMBAT_CAPS)).toBe(0.3);
  });
});

describe('时间上限与硬控免疫', () => {
  it('MAX_TICKS 必须是正数，且默认值能覆盖一场长战斗', () => {
    expect(DEFAULT_COMBAT_CAPS.maxTicks).toBeGreaterThan(0);
    // 400 拍 = 40 个敌方行动；低于 100 拍会让正常 Boss 战被误判超时
    expect(DEFAULT_COMBAT_CAPS.maxTicks).toBeGreaterThanOrEqual(100);
  });

  it('CTRL_IMMUNE_TURNS 默认让连续硬控在第 2 次起降级', () => {
    // 0 会让免疫窗口消失，连续 stun 无限生效（方案 §6.1 第 4 条变异）
    expect(DEFAULT_COMBAT_CAPS.ctrlImmuneTurns).toBeGreaterThan(0);
  });

  it('caps 可从内容表单独覆盖 MAX_TICKS 与免疫回合数', () => {
    const caps = readCombatCaps({ COMBAT_CAPS: { MAX_TICKS: 120, CTRL_IMMUNE_TURNS: 5 } });
    expect(caps.maxTicks).toBe(120);
    expect(caps.ctrlImmuneTurns).toBe(5);
  });
});

describe('caps 表驱动而非写死', () => {
  it('传入更窄的 caps 会立即收窄结果（证明代码读的是表不是常量）', () => {
    const narrow = { ...DEFAULT_COMBAT_CAPS, playerGuardCap: 0.5 };
    const normal = resolveDamage({ ...base });
    expect(resolveDamage({ ...base, guard: 1.5 }, narrow)).toBe(Math.round(normal * 0.5));

    const wide = { ...DEFAULT_COMBAT_CAPS, playerGuardCap: 0.99 };
    expect(resolveDamage({ ...base, guard: 1.5 }, wide)).toBe(Math.round(normal * 0.01));
  });
});
