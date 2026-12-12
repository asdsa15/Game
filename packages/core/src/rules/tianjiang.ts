import type { CmdCtx } from '../engine/ctx.ts';
import { log, n, rec, set, table, v, vn } from './base.ts';
import { shenOrderOf } from './shenorder.ts';

/** 天将敕封位上限；与兽苑容量分开计，避免两套随从互抢槽位。 */
export const TIANJIANG_SLOTS = 3;

/** 神廷四司差事：位阶 1/3/5 各开一席，最多三席。 */
export const TIANJIANG_DUTY_MAX = 3;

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
  return tianjiangIds(ctx).reduce((sum, id) => sum + n(rec(tianjiangRow(ctx, id)?.grant).power), 0);
}

/* ---------------- 四司差事（Feat-3） ---------------- */

export interface TianjiangDutyRow {
  id: string;
  office: string;
  name: string;
  upkeep: Record<string, unknown>;
  effect: string;
  mods: Record<string, unknown>;
  desc: string;
}

export interface TianjiangDutyPerks {
  encounterCut: number;
  clanLuck: number;
  clanStonePct: number;
  vowGrace: number;
}

const EMPTY_PERKS: TianjiangDutyPerks = {
  encounterCut: 0,
  clanLuck: 0,
  clanStonePct: 0,
  vowGrace: 0,
};

export function tianjiangDutyRows(ctx: CmdCtx): TianjiangDutyRow[] {
  const rows = table<Record<string, unknown>[]>(ctx, 'TIANJIANG_DUTIES');
  return Array.isArray(rows) ? (rows as unknown as TianjiangDutyRow[]) : [];
}

export function tianjiangRosterRows(ctx: CmdCtx): Record<string, unknown>[] {
  const rows = table<Record<string, unknown>[]>(ctx, 'TIANJIANG_ROSTER');
  return Array.isArray(rows) ? rows : [];
}

/** 已领差事的僚属存 `meta.flags.tianjiangDuty`（22 员中至多三员）。 */
export function tianjiangDutyIds(ctx: CmdCtx): string[] {
  const raw = rec(v(ctx).flags).tianjiangDuty;
  return Array.isArray(raw)
    ? raw
        .map(String)
        .filter((id) => !!id)
        .slice(0, TIANJIANG_DUTY_MAX)
    : [];
}

export function setTianjiangDutyIds(ctx: CmdCtx, ids: string[]): void {
  const flags = rec(v(ctx).flags);
  flags.tianjiangDuty = ids.slice(0, TIANJIANG_DUTY_MAX);
  set(ctx, 'flags', flags);
}

/** 位阶 1/3/5 各开一席；未入神廷者无席可领。 */
export function dutySlotsForRank(rank: number): number {
  if (rank >= 5) return 3;
  if (rank >= 3) return 2;
  if (rank >= 1) return 1;
  return 0;
}

export function tianjiangDutySlots(ctx: CmdCtx): number {
  return dutySlotsForRank(Math.max(0, Math.trunc(n(shenOrderOf(ctx).rank))));
}

export function rosterRowById(
  content: Readonly<Record<string, unknown>>,
  id: string,
): Record<string, unknown> | null {
  const rows = Array.isArray(content.TIANJIANG_ROSTER) ? content.TIANJIANG_ROSTER : [];
  return (rows as Record<string, unknown>[]).find((row) => row.id === id) ?? null;
}

export function dutyRowForOffice(
  content: Readonly<Record<string, unknown>>,
  office: string,
): TianjiangDutyRow | null {
  const rows = Array.isArray(content.TIANJIANG_DUTIES) ? content.TIANJIANG_DUTIES : [];
  return (rows as TianjiangDutyRow[]).find((row) => String(row.office) === office) ?? null;
}

/**
 * 四司差事被动（纯函数：供 core 月结与前端实时预览共用）。
 * 同一司只允许一员当值，故按 office 去重累加，不会叠加两份。
 */
export function tianjiangDutyPerksFromView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): TianjiangDutyPerks {
  const raw = rec(view.flags).tianjiangDuty;
  const ids = Array.isArray(raw)
    ? raw.map(String).filter(Boolean).slice(0, TIANJIANG_DUTY_MAX)
    : [];
  const out: TianjiangDutyPerks = { ...EMPTY_PERKS };
  const seen = new Set<string>();
  for (const id of ids) {
    const officer = rosterRowById(content, id);
    if (!officer) continue;
    const office = String(officer.office ?? '');
    if (!office || seen.has(office)) continue;
    const duty = dutyRowForOffice(content, office);
    if (!duty) continue;
    seen.add(office);
    const mods = rec(duty.mods);
    out.encounterCut += n(mods.encounterCut);
    out.clanLuck += n(mods.clanLuck);
    out.clanStonePct += n(mods.clanStonePct);
    out.vowGrace += n(mods.vowGrace);
  }
  return out;
}

export function tianjiangDutyPerks(ctx: CmdCtx): TianjiangDutyPerks {
  return tianjiangDutyPerksFromView(v(ctx), ctx.c);
}

/**
 * 差事月供：逐席扣香火，供不上者即解职（不做欠账）。
 * 与六部敕封月供分开结算，避免两套随从互相挤占香火池。
 */
export function settleTianjiangDutyMonth(ctx: CmdCtx): void {
  const ids = tianjiangDutyIds(ctx);
  if (!ids.length) return;
  let incense = vn(ctx, 'xianghuo');
  const kept: string[] = [];
  let revoked = 0;
  const seen = new Set<string>();
  for (const id of ids) {
    const officer = rosterRowById(ctx.c, id);
    if (!officer) continue;
    const office = String(officer.office ?? '');
    if (!office || seen.has(office)) continue;
    const duty = dutyRowForOffice(ctx.c, office);
    if (!duty) continue;
    const cost = n(rec(duty.upkeep).xianghuo);
    if (incense >= cost) {
      incense -= cost;
      kept.push(id);
      seen.add(office);
    } else revoked += 1;
  }
  if (incense !== vn(ctx, 'xianghuo')) set(ctx, 'xianghuo', incense);
  if (revoked > 0 || kept.length !== ids.length) {
    setTianjiangDutyIds(ctx, kept);
    if (revoked > 0) log(ctx, `香火不继，${String(revoked)} 员当值天将解职归位。`, 'danger', 'npc');
  }
}

/**
 * 月结供养：按位扣香火，香火不足者当月经不起供养而自归天界。
 * 逐位判定（先收后扣），不做欠账，避免出现「负香火还留着天将」的状态。
 */
export function settleTianjiangMonth(ctx: CmdCtx): void {
  settleTianjiangDutyMonth(ctx);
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
