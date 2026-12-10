import type { CmdCtx } from '../engine/ctx.ts';
import { log, n, rec, set, table, v, vn } from './base.ts';

/** 天将敕封位上限；与兽苑容量分开计，避免两套随从互抢槽位。 */
export const TIANJIANG_SLOTS = 3;

export function tianjiangRows(ctx: CmdCtx): Record<string, unknown>[] {
  const rows = table<Record<string, unknown>[]>(ctx, 'TIANJIANG_OFFICES');
  return Array.isArray(rows) ? rows : [];
}

/**
 * 已敕封的六部天将存 `meta.flags.tianjiang`（字符串数组）。
 * 不新建域键：域键会写进每份存档的规范化形状并让黄金 stateHash 漂移（W6-2 兽阵已踩过）。
 */
export function tianjiangIds(ctx: CmdCtx): string[] {
  const raw = rec(v(ctx).flags).tianjiang;
  return Array.isArray(raw)
    ? raw
        .map(String)
        .filter((id) => !!id)
        .slice(0, TIANJIANG_SLOTS)
    : [];
}

export function setTianjiangIds(ctx: CmdCtx, ids: string[]): void {
  const flags = rec(v(ctx).flags);
  flags.tianjiang = ids.slice(0, TIANJIANG_SLOTS);
  set(ctx, 'flags', flags);
}

export function tianjiangRow(ctx: CmdCtx, id: string): Record<string, unknown> | null {
  return tianjiangRows(ctx).find((row) => row.id === id) ?? null;
}

/** 已敕封天将的战力加成合计（各将 `grant.power` 相加）。 */
export function tianjiangBonus(ctx: CmdCtx): number {
  return tianjiangIds(ctx).reduce(
    (sum, id) => sum + n(rec(tianjiangRow(ctx, id)?.grant).power),
    0,
  );
}

/**
 * 月结供养：按位扣香火，香火不足者当月经不起供养而自归天界。
 * 逐位判定（先收后扣），不做欠账，避免出现「负香火还留着天将」的状态。
 */
export function settleTianjiangMonth(ctx: CmdCtx): void {
  const ids = tianjiangIds(ctx);
  if (!ids.length) return;
  let incense = vn(ctx, 'xianghuo');
  const kept: string[] = [];
  let revoked = 0;
  for (const id of ids) {
    const cost = n(rec(tianjiangRow(ctx, id)?.upkeep).xianghuo);
    if (incense >= cost) {
      incense -= cost;
      kept.push(id);
    } else revoked += 1;
  }
  if (incense !== vn(ctx, 'xianghuo')) set(ctx, 'xianghuo', incense);
  if (revoked > 0) {
    setTianjiangIds(ctx, kept);
    log(ctx, `香火不继，${String(revoked)} 位天将自归天界。`, 'danger', 'npc');
  }
}