import type { CmdCtx } from '../engine/ctx.ts';
import { clamp, log, n, rec, set, table, v, vn } from './base.ts';

/** SHEN_ORDER 按 kind 取行（rank/office/task）。 */
export function shenOrderRows(ctx: CmdCtx, kind: string): Record<string, unknown>[] {
  const rows = table<Record<string, unknown>[]>(ctx, 'SHEN_ORDER');
  return Array.isArray(rows) ? rows.filter((row) => row.kind === kind) : [];
}

/** 神廷位阶存在 miaoUp.order 里（复用既有字段，不新增域键，避免黄金状态漂移）。 */
export function shenOrderOf(ctx: CmdCtx): Record<string, unknown> {
  return rec(rec(v(ctx).miaoUp).order);
}

export function setShenOrder(ctx: CmdCtx, order: Record<string, unknown>): void {
  const miaoUp = rec(v(ctx).miaoUp);
  miaoUp.order = order;
  set(ctx, 'miaoUp', miaoUp);
}

export interface ShenPerks {
  temperDiscount: number;
  incenseMul: number;
  tianjiangDiscount: number;
  vowGrace: number;
}

export function shenOrderPerks(ctx: CmdCtx): ShenPerks {
  const order = shenOrderOf(ctx);
  const office = shenOrderRows(ctx, 'office').find(
    (row) => row.id === String(order.office ?? ''),
  );
  return {
    temperDiscount: n(office?.temperDiscount),
    incenseMul: n(office?.incenseMul),
    tianjiangDiscount: n(office?.tianjiangDiscount),
    vowGrace: n(office?.vowGrace),
  };
}

/** 位阶升迁缺项：功德 / 香火，逐项列出，不只报一句"不够"。 */
export function shenOrderGaps(ctx: CmdCtx): string[] {
  const order = shenOrderOf(ctx);
  const next = n(order.rank) + 1;
  const row = shenOrderRows(ctx, 'rank').find((item) => n(item.rank) === next);
  if (!row) return ['已至神使之位'];
  const gaps: string[] = [];
  const merit = Math.trunc(vn(ctx, 'merit'));
  if (merit < n(row.merit)) gaps.push(`功德 ${n(row.merit) - merit}`);
  const incense = Math.trunc(vn(ctx, 'xianghuo'));
  if (incense < n(row.incense)) gaps.push(`香火 ${n(row.incense) - incense}`);
  return gaps;
}

/** 月度结算：香火配额入账、职守未领记欠（与宗门月结同构，不静默扣款）。 */
export function settleShenOrderMonth(ctx: CmdCtx): void {
  const order = shenOrderOf(ctx);
  const rank = n(order.rank);
  if (rank <= 0) return;
  const row = shenOrderRows(ctx, 'rank').find((item) => n(item.rank) === rank) ?? {};
  const perks = shenOrderPerks(ctx);
  const pay = Math.round(n(row.pay) * (1 + perks.incenseMul));
  if (pay > 0) {
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + pay);
    log(ctx, `神廷发下香火配额 +${pay}。`, 'good', 'npc');
  }
  const due = n(row.due);
  const turn = ctx.s.meta.turn;
  let arrears = n(order.arrears);
  const dutied = n(order.dutyTurn) > 0 && n(order.dutyTurn) === turn;
  if (due > 0 && !dutied) arrears += 1;
  setShenOrder(ctx, { ...order, arrears: clamp(arrears, 0, 99) });
  if (due > 0 && !dutied)
    log(ctx, `本月职守未领，记一欠（累计 ${arrears}）。`, 'danger', 'npc');
}