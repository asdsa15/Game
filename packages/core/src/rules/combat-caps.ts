/**
 * 战斗上限层（《战斗与经济优化方案》§3.1 / 路线图第 2 周）。
 *
 * 设计原则有二，都来自前一轮审查的教训：
 *
 * 1. **只给真正无上限的项加 cap**。`deflect`（0.05–0.55）、敌方 `ratio`（0.35–2.5）、
 *    敌方 `reduction`（0.05–0.95）、`momentum`（≤3）、战力乘子（≤4）、`shiLayers`（≤4）、
 *    战斗丹药（≤2）、治疗量（≤hpMax）**都已有上限**，重复套 cap 只会多出永远绿的假断言。
 *    规划里一度写过的 `THORNS_CAP` 更是不存在的机制（core 全仓无 `thorns`）。
 * 2. **不要按"同名效果无限叠层"设计**。`addEffect` 对同类型是**替换**不是 push
 *    （`combat-effect-state.ts`）。真正会失控的是内容表给的 `mul`/`pct`/`value`
 *    任意大值，以及跨类型并存（`burn` + `poison`）。cap 要卡的是后者。
 *
 * 取值来源：优先读内容表 `COMBAT_CAPS`（表驱动，策划可调），缺表或非法时回落到
 * 下面的 `DEFAULT_COMBAT_CAPS`。回落而非抛错，是为了旧存档、旧内容包与单测夹具
 * 不至于因为少一张表就跑不起来；但 validate 层会要求表齐全，构建期就能发现漏项。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import { n, rec } from './combat-model.ts';

export interface CombatCaps {
  /** 玩家侧 `guard` 减伤上限。无 clamp 时 `guard > 1` 会让伤害变成负数。 */
  readonly playerGuardCap: number;
  /** 玩家侧 `shredV` 增伤上限。 */
  readonly shredCap: number;
  /** 灼烧跳伤倍率 `mul` 上限（基础 4.5%，×2 = 9%/跳）。 */
  readonly burnMulCap: number;
  /** 中毒每跳占目标最大气血的比例上限。 */
  readonly poisonPctCap: number;
  /** 治疗加成系数上限（治疗量本身已被 hpMax 截断，缺的是系数）。 */
  readonly healBonusCap: number;
  /** 硬控结束后的免疫回合数（按敌方行动计）。 */
  readonly ctrlImmuneTurns: number;
  /** 整场战斗的逻辑拍上限（建在 `c.clock` 上，不建在 `c.round` 上）。 */
  readonly maxTicks: number;
}

export const DEFAULT_COMBAT_CAPS: CombatCaps = {
  playerGuardCap: 0.95,
  shredCap: 1.0,
  burnMulCap: 2.0,
  poisonPctCap: 0.08,
  healBonusCap: 1.0,
  ctrlImmuneTurns: 3,
  maxTicks: 400,
};

/** 内容表键名 → 内部字段名。表里用大写常量名，与内容表既有风格一致。 */
const TABLE_KEYS: ReadonlyArray<readonly [string, keyof CombatCaps]> = [
  ['PLAYER_GUARD_CAP', 'playerGuardCap'],
  ['SHRED_CAP', 'shredCap'],
  ['BURN_MUL_CAP', 'burnMulCap'],
  ['POISON_PCT_CAP', 'poisonPctCap'],
  ['HEAL_BONUS_CAP', 'healBonusCap'],
  ['CTRL_IMMUNE_TURNS', 'ctrlImmuneTurns'],
  ['MAX_TICKS', 'maxTicks'],
];

/**
 * 从内容表读出 caps。表形态兼容两种：行数组 `[{id, value}]` 与键值对象 `{KEY: value}`。
 * 缺失或非有限值的项单独回落到默认值——一个键写坏不该让整场战斗读不到其它 cap。
 */
export function readCombatCaps(content: unknown): CombatCaps {
  // rec() 对数组会返回空对象，所以数组形态必须先从原值判类型再逐行 rec。
  const rawTable = rec(content).COMBAT_CAPS;
  const rows = Array.isArray(rawTable) ? rawTable.map(rec) : [];
  const table = rows.length ? {} : rec(rawTable);
  const result: Record<string, number> = { ...DEFAULT_COMBAT_CAPS };

  for (const [tableKey, field] of TABLE_KEYS) {
    let raw: unknown;
    if (rows.length) {
      const row = rows.find((item) => String(item.id ?? item.key ?? '') === tableKey);
      raw = row?.value ?? row?.v;
    } else {
      raw = table[tableKey];
    }
    const value = n(raw, NaN);
    if (Number.isFinite(value) && value > 0) result[field] = value;
  }
  return result as unknown as CombatCaps;
}

/** 每场战斗读一次；`cmdStartCombat` 起手算好放进 ctx 缓存，避免每次结算都读表。 */
export function combatCaps(ctx: CmdCtx): CombatCaps {
  const cached = (ctx as CmdCtx & { combatCaps?: CombatCaps }).combatCaps;
  if (cached) return cached;
  const caps = readCombatCaps(ctx.c);
  (ctx as CmdCtx & { combatCaps?: CombatCaps }).combatCaps = caps;
  return caps;
}

/** `guard` 减伤：夹在 [0, cap]，保证 `1 - guard` 不为负。 */
export function clampGuard(guard: number, caps: CombatCaps): number {
  if (!(guard > 0)) return 0;
  return Math.min(guard, caps.playerGuardCap);
}

/** `shredV` 增伤倍率：夹在 [0, cap]。 */
export function clampShred(shredV: number, caps: CombatCaps): number {
  if (!(shredV > 0)) return 0;
  return Math.min(shredV, caps.shredCap);
}

/** 灼烧跳伤倍率上限。 */
export function clampBurnMul(mul: number, caps: CombatCaps): number {
  return Math.min(Math.max(1, mul), caps.burnMulCap);
}

/** 中毒每跳比例上限。 */
export function clampPoisonPct(pct: number, caps: CombatCaps): number {
  return Math.min(Math.max(0, pct), caps.poisonPctCap);
}

/** 治疗加成系数上限（负值按 0 处理）。 */
export function clampHealBonus(bonus: number, caps: CombatCaps): number {
  return Math.min(Math.max(0, bonus), caps.healBonusCap);
}
