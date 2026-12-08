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

/** 按信众与虔诚取当前神性档位（低到高，取最后一个满足的）。 */
export function shenxingTier(ctx: CmdCtx): { index: number; row: ShenxingRow } {
  const rows = shenxingRows(ctx);
  const followers = num((ctx.s.domains.shinto as Record<string, unknown> | undefined)?.followers);
  const piety = num((ctx.s.domains.shinto as Record<string, unknown> | undefined)?.piety, 1);
  let index = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (followers >= num(row.minFollowers) && piety >= num(row.minPiety)) index = i;
  }
  return { index, row: rows[index] ?? { id: 'nameless' } };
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
