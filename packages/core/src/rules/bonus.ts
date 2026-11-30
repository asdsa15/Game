import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { titlesOf } from '../state/titles.ts';
import { resonanceBonus } from './codex.ts';

export const BONUS_KINDS = ['life_max', 'power', 'craft_speed', 'tianyi'] as const;
export type BonusKind = (typeof BONUS_KINDS)[number];

export interface BonusValue {
  pct: number;
  flat: number;
}

export type BonusTotals = Record<BonusKind, BonusValue>;

export interface TitleBonus {
  kind: BonusKind;
  ref?: string;
  pct?: number;
  flat?: number;
}

export function normalizeTitleBonus(row: Record<string, unknown>): TitleBonus | null {
  const raw = row.bonus;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const spec = raw as Record<string, unknown>;
  const rawKind = String(spec.kind ?? '');
  const kind: BonusKind | null =
    rawKind === 'lifespan'
      ? 'life_max'
      : BONUS_KINDS.includes(rawKind as BonusKind)
        ? (rawKind as BonusKind)
        : null;
  if (!kind) return null;
  const condition =
    row.condition && typeof row.condition === 'object' && !Array.isArray(row.condition)
      ? (row.condition as Record<string, unknown>)
      : row.cond && typeof row.cond === 'object' && !Array.isArray(row.cond)
        ? (row.cond as Record<string, unknown>)
        : {};
  const ref =
    typeof spec.ref === 'string'
      ? spec.ref
      : kind === 'craft_speed' && typeof condition.target === 'string'
        ? condition.target
        : kind === 'craft_speed' && typeof condition.ref === 'string'
          ? condition.ref
          : undefined;
  const pct =
    typeof spec.pct === 'number' && Number.isFinite(spec.pct)
      ? spec.pct
      : typeof spec.value === 'number' && Number.isFinite(spec.value) && kind === 'craft_speed'
        ? spec.value
        : 0;
  const flat =
    typeof spec.flat === 'number' && Number.isFinite(spec.flat)
      ? spec.flat
      : typeof spec.value === 'number' && Number.isFinite(spec.value) && kind !== 'craft_speed'
        ? spec.value
        : 0;
  return {
    kind,
    ...(ref ? { ref } : {}),
    pct: Math.max(0, pct),
    flat,
  };
}

function emptyBonus(): BonusValue {
  return { pct: 0, flat: 0 };
}

export function emptyBonuses(): BonusTotals {
  return {
    life_max: emptyBonus(),
    power: emptyBonus(),
    craft_speed: emptyBonus(),
    // 天意尚未实现；保留聚合键，避免内容流先行后出现undefined分支。
    tianyi: emptyBonus(),
  };
}

function titleRows(content: Readonly<Record<string, unknown>>): Record<string, unknown>[] {
  const value = content.TITLES;
  if (Array.isArray(value))
    return value.map((row) =>
      row && typeof row === 'object' ? (row as Record<string, unknown>) : {},
    );
  if (value && typeof value === 'object')
    return Object.entries(value).map(([id, row]) => ({
      id,
      ...(row && typeof row === 'object' ? (row as Record<string, unknown>) : {}),
    }));
  return [];
}

export function wornTitleBonuses(ctx: CmdCtx, worn = titlesOf(ctx.s).worn): BonusTotals {
  const totals = emptyBonuses();
  if (!worn) return totals;
  const row = titleRows(ctx.c).find((item) => item.id === worn);
  if (!row) return totals;
  const bonus = normalizeTitleBonus(row);
  if (!bonus) return totals;
  totals[bonus.kind].pct = bonus.pct ?? 0;
  totals[bonus.kind].flat = bonus.flat ?? 0;
  return totals;
}

export function aggregateBonuses(ctx: CmdCtx): BonusTotals {
  return wornTitleBonuses(ctx);
}

export function bonusMultiplier(ctx: CmdCtx, kind: BonusKind, ref?: string): number {
  const totals = wornTitleBonuses(ctx);
  const value = totals[kind];
  if (ref) {
    const row = titleRows(ctx.c).find((item) => item.id === titlesOf(ctx.s).worn);
    const bonus = row ? normalizeTitleBonus(row) : null;
    if (bonus?.kind === kind && bonus.ref && bonus.ref !== ref) return 1;
  }
  return Math.max(0, 1 + value.pct);
}

export function craftSpeedBonus(ctx: CmdCtx, kind: string): BonusValue {
  const totals = wornTitleBonuses(ctx);
  const row = titleRows(ctx.c).find((item) => item.id === titlesOf(ctx.s).worn);
  const bonus = row ? normalizeTitleBonus(row) : null;
  if (bonus?.kind !== 'craft_speed' || (bonus.ref && bonus.ref !== kind)) {
    return emptyBonus();
  }
  return totals.craft_speed;
}

export function craftSpeedMultiplier(ctx: CmdCtx, kind: string): number {
  const value = craftSpeedBonus(ctx, kind);
  return Math.max(0, 1 + value.pct);
}

/** 重算时只剥离/加回当前佩戴值，保留功法、丹药等其它寿元来源。 */
export function syncTitleLifeBonus(ctx: CmdCtx): boolean {
  if (!ctx.s.domains.cultivate) return false;
  const cultivate = requireCultivate(ctx.s);
  if (cultivate.lifeMax <= 0) return false;
  const title = wornTitleBonuses(ctx).life_max;
  const value = { pct: title.pct + resonanceBonus(ctx).life, flat: title.flat };
  if (!value.pct && !value.flat) return false;
  const mul = Math.max(0, 1 + value.pct);
  const base = cultivate.lifeMax / mul - value.flat;
  const next = Math.max(20, (base + value.flat) * mul);
  if (Math.abs(next - cultivate.lifeMax) < 1e-9) return false;
  cultivate.lifeMax = next;
  return true;
}
