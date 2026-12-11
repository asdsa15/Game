import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate, type CultivateState } from '../state/cultivate.ts';
import { num, table } from './base.ts';

/**
 * 道果（成长性方案 §三「逆天改命/道果」）。
 *
 * 规则：
 * - 每次大境（跨大境）之后三选一，选中即为**永久被动**，此后一直生效；
 * - 每个大境只能选一次（同大境重复选 → COMMAND_PRECONDITION）；
 * - 效果数值全部来自内容表 `BREAK_DESTINY`，内核不写死数字——
 *   文案（effect）与数值（breakRate/cultGain/scarOnFail）同表同源，改表即改效果。
 *
 * 落点：`cultivate.breakRitual.destinies = [{ id, realm }]`（可选字段，旧档默认空）。
 */
export interface DestinyRow {
  id: string;
  name?: string;
  desc?: string;
  art?: string;
  /** 破境率加成（加法）。 */
  breakRate?: number;
  /** 修行所得加成（乘法，1 + cultGain）。 */
  cultGain?: number;
  /** 破境失败时记几道伤。 */
  scarOnFail?: number;
  /** 面向玩家的一句话效果（须与上面的数值一致，由单测锁定）。 */
  effect?: string;
}

/** 已选道果记录（存在 breakRitual.destinies 里）。 */
export interface DestinyPick {
  id: string;
  /** 选定时所处的大境（xRealm 或神道 pillar）。 */
  realm: number;
  /** 仙道或神道路径（缺省不写入对象，保持旧契约一致）。 */
  path?: 'xian' | 'shen';
}

export interface DestinyBonus {
  breakRate: number;
  cultGain: number;
  scarOnFail: number;
}

/** 道伤上限（成长性方案 §三：breakScars 0–3）。 */
export const DESTINY_SCAR_CAP = 3;
/** 每道伤使下次破境成功率下降的比例（成长性方案 §三：每层 -5%）。 */
export const DESTINY_SCAR_RATE_COST = 0.05;

export function destinyRows(ctx: CmdCtx): DestinyRow[] {
  const rows = table<DestinyRow[]>(ctx, 'BREAK_DESTINY');
  return Array.isArray(rows) ? rows : [];
}

/** 读出已选道果（按大境先后）。 */
export function destinyPicks(c: CultivateState): DestinyPick[] {
  const raw = c.breakRitual && typeof c.breakRitual === 'object' ? c.breakRitual.destinies : null;
  if (!Array.isArray(raw)) return [];
  const out: DestinyPick[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id : '';
    const realm = num(row.realm, -1);
    const path = row.path === 'shen' ? 'shen' : row.path === 'xian' ? 'xian' : undefined;
    if (id && realm >= 0) out.push(path ? { id, realm, path } : { id, realm });
  }
  return out;
}

/** 本大境是否已经选过道果。 */
export function destinyPickedInRealm(c: CultivateState, realm: number): boolean {
  return destinyPicks(c).some((pick) => pick.realm === realm);
}

/** 已选道果的合计效果（永久被动，跨大境叠加）。 */
export function destinyBonuses(ctx: CmdCtx, c: CultivateState): DestinyBonus {
  const rows = destinyRows(ctx);
  const bonus: DestinyBonus = { breakRate: 0, cultGain: 0, scarOnFail: 0 };
  for (const pick of destinyPicks(c)) {
    const row = rows.find((item) => item.id === pick.id);
    if (!row) continue;
    bonus.breakRate += num(row.breakRate);
    bonus.cultGain += num(row.cultGain);
    bonus.scarOnFail += num(row.scarOnFail);
  }
  return bonus;
}

/** 道伤对破境成功率的折损（每道伤 -5%，至多 3 道）。 */
export function destinyScarPenalty(c: CultivateState): number {
  const scars = Array.isArray(c.breakScars) ? c.breakScars.length : 0;
  return Math.min(scars, DESTINY_SCAR_CAP) * DESTINY_SCAR_RATE_COST;
}

/** 道伤记录（含上限与去重）。 */
export function addDestinyScars(c: CultivateState, count: number, realm: number): number {
  const current = Array.isArray(c.breakScars) ? c.breakScars : [];
  let added = 0;
  const next = [...current];
  for (let i = 0; i < count && next.length < DESTINY_SCAR_CAP; i++) {
    next.push({ id: 'destiny', realm });
    added += 1;
  }
  if (added > 0) c.breakScars = next;
  return added;
}

/** 清除道伤（丹房 / 家族 / 本命器域三条路径共用）。 */
export function removeDestinyScars(c: CultivateState, count = 1): number {
  const current = Array.isArray(c.breakScars) ? c.breakScars : [];
  if (!current.length || count <= 0) return 0;
  const removeCount = Math.min(current.length, Math.trunc(count));
  c.breakScars = current.slice(removeCount);
  return removeCount;
}

/** 写入一次道果选择。 */
export function pushDestinyPick(c: CultivateState, pick: DestinyPick): void {
  const ritual = c.breakRitual && typeof c.breakRitual === 'object' ? c.breakRitual : {};
  const picks = destinyPicks(c);
  c.breakRitual = { ...ritual, destinies: [...picks, pick] };
}

/** 便捷入口：从状态读道果（供规则层调用）。 */
export function destinyBonusOf(ctx: CmdCtx, c = requireCultivate(ctx.s)): DestinyBonus {
  return destinyBonuses(ctx, c);
}
