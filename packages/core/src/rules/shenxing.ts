import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { num, setShared, table, v } from './base.ts';

interface ShenxingRow {
  id: string;
  name?: string;
  minFollowers?: number;
  minPiety?: number;
  breakRate?: number;
  incenseMul?: number;
  mortalMul?: number;
  desc?: string;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function shenxingRows(ctx: CmdCtx): ShenxingRow[] {
  const rows = table<ShenxingRow[]>(ctx, 'SHENXING_TIERS');
  return Array.isArray(rows) ? rows : [];
}

export function shenxingPointsOf(view: Record<string, unknown>): number {
  return Math.max(0, Math.min(100, Math.round(num(view.shenxingPoints))));
}

/** 按信众/虔诚与累计神性点数取当前神性档位（低到高，取最高满足的）。 */
export function shenxingTierOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): { index: number; row: ShenxingRow } {
  const rows = Array.isArray(content.SHENXING_TIERS)
    ? (content.SHENXING_TIERS as ShenxingRow[])
    : [];
  const shinto = record(view.shinto);
  const followers = num(shinto.followers ?? view.followers);
  const piety = num(shinto.piety ?? view.piety, 1);
  const points = num(shinto.shenxingPoints ?? view.shenxingPoints);
  const xian = String(view.cultivation ?? '') === 'xian';
  let index = 0;
  if (!xian) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      if (followers >= num(row.minFollowers) && piety >= num(row.minPiety)) index = i;
    }
    const pointThresholds = [0, 25, 50, 75];
    for (let i = 0; i < rows.length && i < pointThresholds.length; i++) {
      if (points >= pointThresholds[i]!) index = Math.max(index, i);
    }
  }
  return { index, row: rows[index] ?? { id: 'nameless' } };
}

/** 按信众/虔诚与累计神性点数取当前神性档位（ctx 入口，转调纯函数）。 */
export function shenxingTier(ctx: CmdCtx): { index: number; row: ShenxingRow } {
  return shenxingTierOf(v(ctx), ctx.c ?? {});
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

/**
 * 神性对人间经营的修正（Feat-3）：纯函数，右栏/人物卡与月结共用同一系数。
 * 神性越高，香火越旺，但祭炼、驯兽、家族与宗门的"人间手艺"会被神性侵蚀。
 */
export interface ShenxingMortalView {
  tier: number;
  name: string;
  mul: number;
  temper: number;
  train: number;
  clan: number;
  sect: number;
  note: string;
}

export function shenxingMortalOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): ShenxingMortalView {
  const { index, row } = shenxingTierOf(view, content);
  const mul = Math.max(0.5, Math.min(1, num(row.mortalMul, 1)));
  const note =
    mul >= 0.999
      ? '神性未显，人间诸事不受牵动。'
      : `神性侵染：人间经营效率 ${Math.round(mul * 100)}%，宜以四艺、红事与静修平衡。`;
  return {
    tier: index,
    name: String(row.name ?? '无名野祀'),
    mul,
    temper: mul,
    train: mul,
    clan: mul,
    sect: mul,
    note,
  };
}

export function shenxingMortal(ctx: CmdCtx): ShenxingMortalView {
  return shenxingMortalOf(v(ctx), ctx.c ?? {});
}
