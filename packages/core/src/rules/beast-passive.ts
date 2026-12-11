import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { gameView } from '../state/view.ts';
import { n, rec } from './base.ts';
import { beastEvolStage, warBeast } from './companions.ts';

/**
 * W4-4 灵兽被动（序敏感四项收尾）。
 *
 * 上一批已把三阶的命中类被动（狐火/崩山/引雷）接进 `combat-effect-state.ts > beastOnHit`，
 * 剩下四条都牵动「行动序 / 首回合 / 首击」，单独收在一处，避免散落在 combat-clock、
 * combat-effects、combat-action 各写一遍判定：
 *
 * | 形态 | 阶 | 文案 | 落点 |
 * |---|---|---|---|
 * | 狐妖 huyao | 2 | 狐媚：战起首回合闪避 +8% | `foeTurn` 首次受击前掷一次 |
 * | 岩雀 yanque | 2 | 疾羽：遁速 +1 档 | 战斗内遁走成功率 +0.035（与 speed 每档同权） |
 * | 雷鹰 leiying | 2 | 雷羽：先手 +1 | 战斗开始时敌方首个意图晚 1 拍 |
 * | 蛟龙 jiaolong | 3 | 兴浪：显化首击 +20% | 显化态首次普攻伤害 ×1.2 |
 *
 * 所有改写状态的判定都只在 `ctx.contentDraw !== false` 时执行：
 * 黄金对局走 `contentDraw:false` 的固定序列，掷骰与写标记会让 frames 漂移。
 */

export const BEAST_PASSIVE = {
  /** 雷羽：敌方首个意图延后拍数。 */
  firstStrikeLead: 1,
  /** 狐媚：首回合一次性闪避概率。 */
  firstTurnDodge: 0.08,
  /** 疾羽：遁速一档折算的遁走加成（与 `stats.speed` 每档 0.035 同权）。 */
  fleeTier: 0.035,
  /** 兴浪：显化首击伤害增量。 */
  surgeBonus: 0.2,
  /** 狐媚的「首回合」窗口：敌方首个意图落在第 10 拍。 */
  firstTurnTicks: 10,
} as const;

export interface BeastPassiveFlags {
  firstStrikeLead: number;
  firstTurnDodge: number;
  fleeBonus: number;
  speedTier: number;
  surgeBonus: number;
}

const EMPTY: BeastPassiveFlags = {
  firstStrikeLead: 0,
  firstTurnDodge: 0,
  fleeBonus: 0,
  speedTier: 0,
  surgeBonus: 0,
};

/** 纯函数：给定兽栏行，返回该形态的被动数值（未进化/无该兽全 0）。 */
export function beastPassiveFlags(
  beast: Record<string, unknown> | null | undefined,
): BeastPassiveFlags {
  if (!beast || !beast.id) return EMPTY;
  const id = String(beast.id);
  const stage = beastEvolStage(beast);
  const flags: BeastPassiveFlags = { ...EMPTY };
  if (id === 'huyao' && stage >= 2) flags.firstTurnDodge = BEAST_PASSIVE.firstTurnDodge;
  if (id === 'yanque' && stage >= 2) {
    flags.fleeBonus = BEAST_PASSIVE.fleeTier;
    flags.speedTier = 1;
  }
  if (id === 'leiying' && stage >= 2) flags.firstStrikeLead = BEAST_PASSIVE.firstStrikeLead;
  if (id === 'jiaolong' && stage >= 3) flags.surgeBonus = BEAST_PASSIVE.surgeBonus;
  return flags;
}

/** 主战兽（`barn[warBeast]`）的被动数值。 */
export function beastFlagsOf(ctx: CmdCtx): BeastPassiveFlags {
  return beastPassiveFlags(warBeast(gameView(ctx.s)));
}

/** 雷羽先手：敌方首个意图的起始拍增量。 */
export function beastFirstStrikeLead(ctx: CmdCtx): number {
  return beastFlagsOf(ctx).firstStrikeLead;
}

/** 疾羽遁速：战斗内遁走成功率增量。 */
export function beastFleeBonus(ctx: CmdCtx): number {
  return beastFlagsOf(ctx).fleeBonus;
}

/** 狐媚：首回合内、尚未用掉的一次闪避概率。 */
export function beastFirstTurnDodgeRate(ctx: CmdCtx, c: CombatState): number {
  const flags = beastFlagsOf(ctx);
  if (flags.firstTurnDodge <= 0) return 0;
  if (n(c.clock) > BEAST_PASSIVE.firstTurnTicks) return 0;
  if (rec(c).beastDodgeUsed) return 0;
  return flags.firstTurnDodge;
}

/** 兴浪：仅在显化态（`c.beast`）且首击未用尽时给出增量。 */
export function beastSurgeBonus(ctx: CmdCtx, c: CombatState): number {
  if (rec(c).beastSurgeUsed) return 0;
  const field = rec(c.beast);
  if (String(field.id ?? '') !== 'jiaolong') return 0;
  if (n(field.evol, 1) < 3) return 0;
  return beastFlagsOf(ctx).surgeBonus;
}
