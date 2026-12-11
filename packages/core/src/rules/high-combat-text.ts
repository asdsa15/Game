/**
 * 高阶战斗动态描述（W7 前置·增量文本第二批）。
 * 素材：docs/04_叙事与文本/文本补全/增量文本补齐第二批… §二（24 条，四类 × 三境）。
 * 口径：只在金丹（境内 idx 4）及以上触发；同一类别按境界取不高于自身的行，概率 45% 出一条，
 * 不覆盖既有战斗数值与 COMBAT_TEXT 旧键，纯气氛补充。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { table } from './cultivate.ts';
import { combatRank, rec, realmIdxRank } from './combat-model.ts';
import { n } from './combat-model.ts';

export type HighCombatCategory = 'press' | 'break' | 'guard' | 'slay';

/** 金丹在 XIAN_REALMS 中的序号（胎息0/练气1/筑基2/紫府3/金丹4）。 */
export const HIGH_COMBAT_MIN_REALM = 4;

/** 玩家当前境界序号（用于判定是否有资格出高境描述）。 */
export function highCombatRealm(ctx: CmdCtx, c: CombatState): number {
  return realmIdxRank(ctx, combatRank(ctx, c));
}

/**
 * 取一条高境描述：境界不足或未掷中返回 null。
 * 不在表内的类别、空文本一律跳过，避免把未定稿素材漏到日志里。
 */
export function highCombatLine(
  ctx: CmdCtx,
  c: CombatState,
  category: HighCombatCategory,
  rate = 0.45,
): string | null {
  const realm = highCombatRealm(ctx, c);
  if (realm < HIGH_COMBAT_MIN_REALM) return null;
  if (ctx.rng.next() >= rate) return null;
  const rows = table<Record<string, unknown>[]>(ctx, 'HIGH_COMBAT_TEXT').filter(
    (row) => String(row.category ?? '') === category && n(row.realm, 99) <= realm,
  );
  if (!rows.length) return null;
  const text = String(
    rows[Math.min(rows.length - 1, Math.floor(ctx.rng.next() * rows.length))]?.text ?? '',
  );
  return text || null;
}

/** 由一次攻击结果判定该出哪一类描述：斩敌 > 破防 > 先手压制。 */
export function highCombatCategoryFor(input: {
  foeHp: number;
  damage: number;
  foeHpMax: number;
  gap: number;
}): HighCombatCategory | null {
  if (input.damage <= 0) return null;
  if (input.foeHp <= 0) return 'slay';
  const max = Math.max(1, input.foeHpMax);
  if (input.damage >= max * 0.3) return 'break';
  if (input.gap >= 1) return 'press';
  return null;
}

/** 供测试与外部读取：当前表中某类别在某境界下的条数。 */
export function highCombatCount(ctx: CmdCtx, category: HighCombatCategory, realm: number): number {
  return table<Record<string, unknown>[]>(ctx, 'HIGH_COMBAT_TEXT').filter(
    (row) => String(row.category ?? '') === category && n(row.realm, 99) <= realm,
  ).length;
}

export { rec };
