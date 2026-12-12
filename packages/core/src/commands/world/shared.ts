// 世界动作共享纯函数与类型。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, table } from '../../rules/cultivate.ts';
import { fateMul } from '../../rules/fate.ts';
import { arr, log, n, rec, set, v, vn } from '../../rules/world.ts';
import { seasonFactors } from '../../rules/season.ts';
import { acquireSpirit, drawSpirit, spiritName } from '../../rules/spirits.ts';
import { alignmentAxis, alignmentShopMultiplier } from '../../rules/alignment.ts';

export interface WorldActionArgs {
  name: string;
  args?: unknown[];
}

export type Rows = Record<string, unknown>[];
export const rows = <T>(ctx: CmdCtx, key: string): T[] => table<T[]>(ctx, key);
export const optionalRows = <T>(ctx: CmdCtx, key: string): T[] => {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as T[]) : [];
};
export const arg = (args: unknown[], index = 0): string => String(args[index] ?? '');
export const integer = (args: unknown[], index = 0, fallback = 0): number =>
  Math.trunc(n(args[index], fallback));
export function maybeAcquireSpirit(
  ctx: CmdCtx,
  source: 'drop' | 'shop' | 'auction' | 'refine',
  chance: number,
): void {
  if (ctx.isolateWorld || ctx.rng.next() >= chance) return;
  const id = drawSpirit(ctx, source);
  if (!id) return;
  acquireSpirit(ctx, id);
  log(ctx, `灵虫「${spiritName(ctx, id)}」回应了你的机缘。`, 'good', 'story');
}

export function craftDaotong(ctx: CmdCtx, recipe: Rows[number], out: string): string | null {
  if (typeof recipe.daotong === 'string' && recipe.daotong) return recipe.daotong;
  for (const key of ['PILL_EXT', 'TALISMANS', 'ARTIFACT_EXT', 'ARRAY_DISKS']) {
    const item = rows<Rows[number]>(ctx, key).find((row) => row.id === out);
    if (typeof item?.daotong === 'string' && item.daotong) return item.daotong;
    if (typeof item?.el === 'string' && item.el) {
      const groups = table<Record<string, string[]>>(ctx, 'DAOTONG');
      if (groups[item.el]) return item.el;
    }
  }
  return requireCultivate(ctx.s).daotong;
}

export function itemName(ctx: CmdCtx, id: string): string {
  const niming = rec(rec(ctx.c.COMBAT_BALANCE).nimingFu);
  if (id === 'nimingFu') return String(niming.name ?? '逆命符');
  for (const key of [
    'SHOP',
    'PILL_EXT',
    'MATERIAL_EXT',
    'TALISMANS',
    'ARTIFACT_EXT',
    'DAOSHU',
    'GONGFA',
    'SKILLS',
  ]) {
    const found = rows<Rows[number]>(ctx, key).find((row) => row.id === id);
    if (found) return String(found.name ?? id);
  }
  return id;
}
export interface ShopPriceOptions {
  isolateWorld?: boolean;
  fateId?: string;
  fame?: number;
  month?: number;
  merit?: number;
  karma?: number;
}

export function buyPriceOf(row: Rows[number], options: ShopPriceOptions = {}): number {
  let price = n(row.price);
  if (options.fateId === 'fuxin') price += 15;
  const material = row.cat === 'mat' || row.type === 'mat';
  const season =
    !options.isolateWorld && material && Number.isFinite(options.month)
      ? seasonFactors({ month: Number(options.month) }).materialPrice
      : 1;
  const alignment = alignmentShopMultiplier(alignmentAxis(options.merit ?? 0, options.karma ?? 0));
  return Math.round(price * ((options.fame ?? 0) >= 1000 ? 0.95 : 1) * season * alignment);
}
export function buyPrice(ctx: CmdCtx, row: Rows[number]): number {
  return buyPriceOf(row, {
    isolateWorld: ctx.isolateWorld,
    fateId: String(rec(v(ctx).fate).id ?? ''),
    fame: vn(ctx, 'fame'),
    month: ctx.s.meta.month,
    merit: vn(ctx, 'merit'),
    karma: vn(ctx, 'karma'),
  });
}

export interface SellPriceOptions {
  isolateWorld?: boolean;
}

export function salePriceRow(
  source: Rows[number] | undefined,
  shopRow?: Rows[number],
): Rows[number] | undefined {
  if (!source) return shopRow;
  if (!shopRow) return source;
  return {
    ...source,
    price: shopRow.price ?? source.price,
    unit: shopRow.unit ?? source.unit,
    bundle: shopRow.bundle ?? source.bundle,
    buyback: shopRow.buyback ?? source.buyback,
  };
}

export function sellUnitPriceOf(
  row: Rows[number] | undefined,
  options: SellPriceOptions = {},
): number {
  if (!row) return 0;
  const hasBuyback = row.buyback !== undefined && row.buyback !== null && row.buyback !== '';
  if (options.isolateWorld || !hasBuyback)
    return sellPriceBase(n(row.price) / (options.isolateWorld ? 1 : itemBundle(row)));
  return Math.max(0, Math.round(n(row.buyback)));
}
function sellPriceBase(base: number): number {
  return Math.max(1, Math.round(base * 0.6));
}
export function marketSellLimit(ctx: CmdCtx): number {
  const rank = Math.max(0, Math.trunc(n(rec(v(ctx).sect).rank)));
  return 5 + rank;
}
export function marketSellFull(ctx: CmdCtx): boolean {
  return n(rec(v(ctx).sellMonth).market) >= marketSellLimit(ctx);
}
export function itemUnit(row: Rows[number] | undefined): string {
  return String(row?.unit ?? '').trim();
}
export function itemBundle(row: Rows[number]): number {
  return Math.max(1, Math.trunc(n(row.bundle, 1)));
}
export function unitText(row: Rows[number] | undefined): string {
  const unit = itemUnit(row);
  return unit ? `（${unit}）` : '';
}
export function learnGongfa(ctx: CmdCtx, id: string): void {
  const owned = arr(v(ctx).ownedGongfa);
  if (!owned.includes(id)) owned.push(id);
  set(ctx, 'ownedGongfa', owned);
}
export function learnSkill(ctx: CmdCtx, id: string): void {
  const known = arr(v(ctx).skillsKnown);
  if (!known.includes(id)) known.push(id);
  set(ctx, 'skillsKnown', known);
}
export function usePill(ctx: CmdCtx, row: Rows[number]): string {
  const type = String(row.type);
  const value = Math.round(n(row.v) * fateMul(v(ctx), 'pill'));
  let note = '';
  if (type === 'hp') {
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + value));
    note = `气血 +${value}`;
  } else if (type === 'hpPct' || type === 'hpFull') {
    const gain =
      type === 'hpFull' ? vn(ctx, 'hpMax') - vn(ctx, 'hp') : Math.round(vn(ctx, 'hpMax') * value);
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + gain));
    note = `气血 +${gain}`;
  } else if (type === 'mp') {
    set(ctx, 'mp', Math.min(vn(ctx, 'mpMax'), vn(ctx, 'mp') + value));
    note = `灵力 +${value}`;
  } else if (type === 'mpPct' || type === 'mpFull') {
    const gain =
      type === 'mpFull' ? vn(ctx, 'mpMax') - vn(ctx, 'mp') : Math.round(vn(ctx, 'mpMax') * value);
    set(ctx, 'mp', Math.min(vn(ctx, 'mpMax'), vn(ctx, 'mp') + gain));
    note = `灵力 +${gain}`;
  } else if (type === 'heart') {
    const stats = rec(v(ctx).stats);
    stats.heart = clamp(n(stats.heart) + value, 1, 20);
    set(ctx, 'stats', stats);
    note = `道心 +${value}`;
  } else if (type === 'life') {
    set(ctx, 'lifeMax', Math.max(20, vn(ctx, 'lifeMax') + value));
    note = `寿元 +${value}`;
  } else if (type === 'xiang') {
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + value);
    note = `香火 +${value}`;
  } else if (type === 'cultXun') {
    set(ctx, 'kaiMaiXun', n(row.turns, 3));
    note = '开脉药力已入身';
  } else if (type === 'insight') {
    set(ctx, 'wuXinBuff', value);
    note = '悟心药力已蓄';
  } else if (type === 'cure') {
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + Math.round(vn(ctx, 'hpMax') * 0.25)));
    note = '伤势渐愈';
  } else if (type === 'break') {
    set(ctx, 'breakBonus', n(v(ctx).breakBonus) + value);
    note = `破境之机 +${Math.round(value * 100)}%`;
  }
  return note;
}
