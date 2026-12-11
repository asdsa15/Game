import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { num, setShared, table } from './base.ts';

interface ShenxingRow {
  id: string;
  name?: string;
  minFollowers?: number;
  minPiety?: number;
  breakRate?: number;
  incenseMul?: number;
  desc?: string;
}

export function shenxingRows(ctx: CmdCtx): ShenxingRow[] {
  const rows = table<ShenxingRow[]>(ctx, 'SHENXING_TIERS');
  return Array.isArray(rows) ? rows : [];
}

export function shenxingPointsOf(view: Record<string, unknown>): number {
  return Math.max(0, Math.min(100, Math.round(num(view.shenxingPoints))));
}

/** 按信众/虔诚与累计神性点数取当前神性档位（低到高，取最高满足的）。 */
export function shenxingTier(ctx: CmdCtx): { index: number; row: ShenxingRow } {
  const rows = shenxingRows(ctx);
  const shinto = ctx.s.domains.shinto as Record<string, unknown> | undefined;
  const followers = num(shinto?.followers);
  const piety = num(shinto?.piety, 1);
  const points = num(shinto?.shenxingPoints);
  let index = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (followers >= num(row.minFollowers) && piety >= num(row.minPiety)) index = i;
  }
  const pointThresholds = [0, 25, 50, 75];
  for (let i = 0; i < rows.length && i < pointThresholds.length; i++) {
    if (points >= pointThresholds[i]!) index = Math.max(index, i);
  }
  return { index, row: rows[index] ?? { id: 'nameless' } };
}

/** 累加神性点数（0–100），并立即刷新神性档位。仙道不累加。 */
export function addShenxingPoints(ctx: CmdCtx, delta: number): number {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian' || delta === 0) return 0;
  const shinto = ctx.s.domains.shinto as Record<string, unknown> | undefined;
  const current = num(shinto?.shenxingPoints);
  const next = Math.max(0, Math.min(100, Math.round(current + delta)));
  setShared(ctx, 'shenxingPoints', next);
  deriveShenxing(ctx);
  return next;
}

/** 月初快照：把档位写进 shinto.shenxing，供面板与规则读取。 */
export function deriveShenxing(ctx: CmdCtx): number {
  const c = requireCultivate(ctx.s);
  const current = num((ctx.s.domains.shinto as Record<string, unknown> | undefined)?.shenxing, 0);
  if (c.cultivation === 'xian') {
    if (current > 0) setShared(ctx, 'shenxing', 0);
    return 0;
  }
  const { index } = shenxingTier(ctx);
  if (index !== current) setShared(ctx, 'shenxing', index);
  return index;
}

/** 神性档位给破柱成功率的加成（返回 0–1 小数）。 */
export function shenxingBreakBonus(ctx: CmdCtx): number {
  const { row } = shenxingTier(ctx);
  return num(row.breakRate);
}
