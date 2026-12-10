import type { CmdCtx } from '../engine/ctx.ts';
import { cultivateOf, requireCultivate } from '../state/cultivate.ts';
import {
  requireSpirits,
  spiritsOf,
  type SpiritEntry,
  type SpiritsState,
} from '../state/spirits.ts';
import type { GameState } from '../state/types.ts';
import { log, notice, rec } from './base.ts';

export type SpiritSource = 'drop' | 'shop' | 'auction' | 'dungeon' | 'refine';
export type SpiritQuality = '凡' | '良' | '珍';
export type SpiritRole = 'combat' | 'gather' | 'support' | 'alchemy' | string;

export interface SpiritBase {
  pow: number;
  heal: number;
  ward: number;
}

export interface SpiritDefinition {
  id: string;
  name: string;
  desc: string;
  art: string;
  turn: number;
  daotong: number;
  role: SpiritRole;
  rarity: string;
  feed: { food: string; per: number };
  hungerLimit: number;
  base: SpiritBase;
  natal: boolean;
  recipe?: {
    mats: { id: string; n: number }[];
    craft: 'qi' | 'dan';
    lv: number;
    out?: string;
    cost?: number;
  };
  spirit_sources?: Record<string, number>;
}

export interface SpiritComboBonus {
  powerMultiplier: number;
  healBonus: number;
  wardBonus: number;
}

export interface SpiritCombo {
  id: string;
  name: string;
  turn: number;
  dao: string | number;
  members: string[];
  keep: string[];
  art: string;
  bonus: SpiritComboBonus;
}

export interface SpiritCombatModifiers extends SpiritComboBonus {
  powerBonus: number;
  activeCombos: SpiritCombo[];
}

export const SPIRIT_XP_THRESHOLDS = [0, 30, 90] as const;
export const SPIRIT_QUALITY_MULTIPLIER = [1, 1.08, 1.16] as const;
export const SPIRIT_DIVERSITY_STEP = 0.03;
export const SPIRIT_DIVERSITY_CAP = 0.15;
export const TRY_REFINE_CHANCE = 0.08;
export const REFINE_XP = 12;
export const FEED_XP = 4;
export const EQUIP_XP = 2;
export const SPIRIT_COMBO_POWER_STEP = 0.02;
export const SPIRIT_COMBO_POWER_CAP = 0.1;
export const SPIRIT_COMBO_HEAL_BONUS = 1;
export const SPIRIT_COMBO_WARD_BONUS = 2;

const SOURCE_KEYS: Record<SpiritSource, readonly string[]> = {
  drop: ['drop', 'cave'],
  shop: ['shop', 'market'],
  auction: ['auction', 'market'],
  dungeon: ['dungeon', 'expedition'],
  refine: ['refine', 'ritual'],
};

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Math.trunc(finite(value, fallback));
  return parsed > 0 ? parsed : fallback;
}

function materialList(value: unknown): { id: string; n: number }[] {
  if (Array.isArray(value)) {
    const totals = new Map<string, number>();
    for (const row of value) {
      const item = Array.isArray(row) ? { id: row[0], n: row[1] } : rec(row);
      const id = String(item.id ?? '');
      const n = positiveInt(item.n, 0);
      if (id && n > 0) totals.set(id, (totals.get(id) ?? 0) + n);
    }
    return [...totals].map(([id, n]) => ({ id, n }));
  }
  return Object.entries(rec(value))
    .map(([id, n]) => ({ id, n: positiveInt(n, 0) }))
    .filter((item) => item.n > 0);
}

function contentRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.map(rec);
  const table = rec(value);
  return Object.entries(table).map(([id, row]) => ({ id, ...rec(row) }));
}

function contentRow(value: unknown, id: string): Record<string, unknown> | null {
  return contentRows(value).find((row) => row.id === id) ?? null;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => text(item)).filter(Boolean))];
}

/** Normalize both the F3 contract and the generated Plan-B table shape. */
export function normalizeSpirit(value: unknown, textValue?: unknown): SpiritDefinition | null {
  const row = rec(value);
  const textRow = rec(textValue);
  const id = String(row.id ?? '');
  if (!id) return null;
  const feed = rec(row.feed);
  const base = rec(row.base);
  const recipe = rec(row.recipe);
  const hasRecipe = Object.keys(recipe).length > 0;
  const craft = recipe.craft === 'dan' ? 'dan' : 'qi';
  return {
    id,
    name: text(textRow.name, text(row.name, id)),
    desc: text(textRow.desc, text(textRow.description, text(row.desc, text(row.description)))),
    art: text(row.art, text(textRow.art)),
    turn: positiveInt(row.turn, 1),
    daotong: positiveInt(row.daotong, 0),
    role: String(row.role ?? 'support'),
    rarity: String(row.rarity ?? 'common'),
    feed: {
      food: String(feed.food ?? (typeof row.feed === 'string' ? row.feed : '')),
      per: positiveInt(feed.per, 1),
    },
    hungerLimit: positiveInt(row.hungerLimit, 6),
    base: {
      pow: Math.max(0, finite(base.pow ?? base.power, 1)),
      heal: Math.max(0, finite(base.heal, 0)),
      ward: Math.max(0, finite(base.ward, 0)),
    },
    natal: row.natal === true,
    ...(hasRecipe
      ? {
          recipe: {
            mats: materialList(recipe.mats),
            craft,
            lv: positiveInt(recipe.lv, 1),
            ...(typeof recipe.out === 'string' && recipe.out ? { out: recipe.out } : {}),
            ...(finite(recipe.cost, 0) > 0 ? { cost: finite(recipe.cost, 0) } : {}),
          },
        }
      : {}),
    ...(row.spirit_sources && typeof row.spirit_sources === 'object'
      ? { spirit_sources: { ...rec(row.spirit_sources) } as Record<string, number> }
      : {}),
  };
}

export function spiritDefinitions(ctx: CmdCtx): SpiritDefinition[] {
  const rows = contentRows(ctx.c.SPIRITS);
  return rows
    .map((row) => {
      const id = String(rec(row).id ?? '');
      return normalizeSpirit(row, id ? contentRow(ctx.c.SPIRITS_TEXTS, id) : null);
    })
    .filter((row): row is SpiritDefinition => row !== null);
}

export function spiritComboDefinitions(ctx: CmdCtx): SpiritCombo[] {
  return contentRows(ctx.c.SPIRIT_COMBOS)
    .map((row) => {
      const id = text(row.id);
      const members = idList(row.members);
      if (!id || !members.length) return null;
      return {
        id,
        name: text(row.name, id),
        turn: positiveInt(row.turn, 1),
        dao: typeof row.dao === 'number' && Number.isFinite(row.dao) ? row.dao : text(row.dao),
        members,
        keep: idList(row.keep),
        art: text(row.art),
        bonus: {
          powerMultiplier: SPIRIT_COMBO_POWER_STEP,
          healBonus: SPIRIT_COMBO_HEAL_BONUS,
          wardBonus: SPIRIT_COMBO_WARD_BONUS,
        },
      };
    })
    .filter((row): row is SpiritCombo => row !== null);
}

/** Pure query: every member and keep spirit must still be in the active formation. */
export function activeSpiritCombos(ctx: CmdCtx): SpiritCombo[] {
  const equipped = new Set(equippedSpiritIds(ctx.s));
  return spiritComboDefinitions(ctx).filter(
    (combo) =>
      combo.members.every((id) => equipped.has(id)) && combo.keep.every((id) => equipped.has(id)),
  );
}

export function spiritDefinition(ctx: CmdCtx, id: string): SpiritDefinition | null {
  return spiritDefinitions(ctx).find((row) => row.id === id) ?? null;
}

export function spiritName(ctx: CmdCtx, id: string): string {
  const definition = spiritDefinition(ctx, id);
  if (definition) return definition.name;
  const textRow = contentRow(ctx.c.SPIRITS_TEXTS, id);
  if (textRow) return text(textRow.name, id);
  const stock = Array.isArray(ctx.c.BEAST_STOCK) ? ctx.c.BEAST_STOCK : [];
  return String(rec(stock.find((row) => rec(row).id === id)).name ?? id);
}

export function spiritQuality(xp: number): SpiritQuality {
  const value = Math.max(0, finite(xp, 0));
  return value >= SPIRIT_XP_THRESHOLDS[2] ? '珍' : value >= SPIRIT_XP_THRESHOLDS[1] ? '良' : '凡';
}

export function spiritQualityMultiplier(xp: number): number {
  const quality = spiritQuality(xp);
  return SPIRIT_QUALITY_MULTIPLIER[quality === '珍' ? 2 : quality === '良' ? 1 : 0];
}

export function spiritHungerMultiplier(hunger: number, limit: number): number {
  return finite(hunger, 0) >= finite(limit, 6) * 0.6 ? 0.5 : 1;
}

export function spiritBase(ctx: CmdCtx, id: string, xp = 0): SpiritBase {
  const definition = spiritDefinition(ctx, id);
  const base = definition?.base ?? legacyBeastBase(ctx, id);
  const quality = spiritQualityMultiplier(xp);
  return {
    pow: base.pow * quality,
    heal: base.heal * quality,
    ward: base.ward * quality,
  };
}

function legacyBeastBase(ctx: CmdCtx, id: string): SpiritBase {
  const rows = Array.isArray(ctx.c.BEAST_STOCK) ? ctx.c.BEAST_STOCK : [];
  const stock = rec(rows.find((row) => rec(row).id === id));
  return {
    pow: Math.max(0, finite(stock.atk, 0)),
    heal: 0,
    ward: Math.max(0, finite(stock.hp, 0)),
  };
}

export function spiritHungerLimit(ctx: CmdCtx, id: string): number {
  return spiritDefinition(ctx, id)?.hungerLimit ?? 6;
}

export function spiritFeed(ctx: CmdCtx, id: string): { food: string; per: number } {
  return spiritDefinition(ctx, id)?.feed ?? { food: '', per: 1 };
}

export function spiritEquipLimit(turn: number): number {
  return 4 + Math.floor(Math.max(0, Math.trunc(finite(turn, 1))) / 2);
}

export function spiritPlayerTurn(ctx: CmdCtx): number {
  const cultivation = requireCultivate(ctx.s);
  return cultivation.cultivation === 'shen' ? cultivation.pillar + 1 : cultivation.xRealm + 1;
}

export function spiritEquipLimitFor(ctx: CmdCtx): number {
  return spiritEquipLimit(spiritPlayerTurn(ctx));
}

export function equippedSpiritIds(state: GameState): string[] {
  return Object.entries(spiritsOf(state).owned)
    .filter(([, entry]) => entry.equipped && entry.count > 0)
    .map(([id]) => id);
}

export function addSpiritXp(ctx: CmdCtx, id: string, amount: number): SpiritEntry | null {
  const state = requireSpirits(ctx.s);
  const entry = state.owned[id];
  if (!entry || !(amount > 0)) return null;
  entry.xp = Math.max(0, entry.xp + finite(amount, 0));
  ctx.s.domains.spirits = state;
  return entry;
}

export function acquireSpirit(ctx: CmdCtx, id: string, count = 1): SpiritEntry | null {
  if (!id || !spiritDefinition(ctx, id)) return null;
  const amount = positiveInt(count, 0);
  if (amount < 1) return null;
  const state = requireSpirits(ctx.s);
  const entry = state.owned[id] ?? {
    count: 0,
    hunger: 0,
    refined: false,
    equipped: false,
    xp: 0,
  };
  entry.count += amount;
  state.owned[id] = entry;
  ctx.s.domains.spirits = state;
  return entry;
}

export function spiritPowerBonus(ctx: CmdCtx): number {
  const state = spiritsOf(ctx.s);
  let total = 0;
  for (const [id, entry] of Object.entries(state.owned)) {
    if (!entry.equipped || entry.count <= 0) continue;
    const limit = spiritHungerLimit(ctx, id);
    total += spiritBase(ctx, id, entry.xp).pow * spiritHungerMultiplier(entry.hunger, limit);
  }
  return total;
}

export function spiritDiversityMultiplier(ctx: CmdCtx): number {
  const count = equippedSpiritIds(ctx.s).length;
  return 1 + Math.min(SPIRIT_DIVERSITY_CAP, Math.max(0, count - 1) * SPIRIT_DIVERSITY_STEP);
}

export function spiritCombatModifiers(ctx: CmdCtx): SpiritCombatModifiers {
  const state = spiritsOf(ctx.s);
  const activeCombos = activeSpiritCombos(ctx);
  const modifiers: SpiritCombatModifiers = {
    powerBonus: 0,
    powerMultiplier:
      spiritDiversityMultiplier(ctx) +
      Math.min(
        SPIRIT_COMBO_POWER_CAP,
        activeCombos.reduce((sum, combo) => sum + combo.bonus.powerMultiplier, 0),
      ),
    healBonus: activeCombos.reduce((sum, combo) => sum + combo.bonus.healBonus, 0),
    wardBonus: activeCombos.reduce((sum, combo) => sum + combo.bonus.wardBonus, 0),
    activeCombos,
  };
  for (const [id, entry] of Object.entries(state.owned)) {
    if (!entry.equipped || entry.count <= 0) continue;
    const hunger = spiritHungerMultiplier(entry.hunger, spiritHungerLimit(ctx, id));
    const base = spiritBase(ctx, id, entry.xp);
    modifiers.powerBonus += base.pow * hunger;
    modifiers.healBonus += base.heal * hunger;
    modifiers.wardBonus += base.ward * hunger;
  }
  return modifiers;
}

/** One hunger tick per xun. A stack loses one member per tick at the limit. */
export function settleSpiritsXun(ctx: CmdCtx): void {
  const raw = ctx.s.domains.spirits;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const owned = (raw as { owned?: unknown }).owned;
  if (!owned || typeof owned !== 'object' || Array.isArray(owned)) return;
  if (Object.keys(owned).length === 0) return;
  const state = requireSpirits(ctx.s);
  for (const [id, entry] of Object.entries(state.owned)) {
    if (entry.count <= 0) continue;
    const definition = spiritDefinition(ctx, id);
    // Migrated legacy beasts have no F3 feeding rule yet; do not starve them.
    if (!definition) continue;
    entry.hunger += definition.feed.per;
    if (entry.hunger < definition.hungerLimit) continue;
    entry.count -= 1;
    const name = definition.name;
    log(ctx, `${name}因饥饿死去。`, 'danger', 'misc');
    notice(ctx, `${name}因饥饿死去`);
    if (entry.count <= 0) {
      delete state.owned[id];
      if (state.natalOwned === id) state.natalOwned = null;
    }
  }
  ctx.s.domains.spirits = state;
}

export function spiritSourceWeight(row: SpiritDefinition, source: SpiritSource): number {
  const sources = row.spirit_sources;
  if (!sources) return 1;
  for (const key of SOURCE_KEYS[source]) {
    const value = sources[key];
    if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, value);
  }
  return 0;
}

/** Cumulative weighted draw; an exact cumulative boundary belongs to the next row. */
export function pickWeightedSpirit(
  rows: SpiritDefinition[],
  source: SpiritSource,
  roll: number,
): SpiritDefinition | null {
  const weighted = rows.map((row) => ({ row, weight: spiritSourceWeight(row, source) }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  if (!(total > 0)) return null;
  const value = Number.isFinite(roll) ? Math.max(0, Math.min(roll, 1 - Number.EPSILON)) : 0;
  let cursor = value * total;
  let lastPositive: SpiritDefinition | null = null;
  const epsilon = Number.EPSILON * Math.max(1, total);
  for (const item of weighted) {
    if (item.weight <= 0) continue;
    lastPositive = item.row;
    if (cursor < item.weight - epsilon) return item.row;
    cursor -= item.weight;
  }
  return lastPositive;
}

/**
 * 灵虫抽取的境界分档（暂缓项收口）。
 *
 * 口径：只看 `SPIRITS.turn`（1..6 阶），境界越高能遇的虫阶越高；不改 66 行的 id / art /
 * `spirit_sources` 权重，也不新增内容表——档位写死在这里，与 `SPIRIT_XP_THRESHOLDS`
 * 这类既有常量同风格。
 *
 * 只作用于「探索掉落 / 秘境」；市集、拍卖、炼制按钱与配方说话，不按境界卡。
 */
export const SPIRIT_TURN_CAP_BY_REALM = [2, 3, 4, 5, 6] as const;

const REALM_GATED_SPIRIT_SOURCES = new Set<SpiritSource>(['drop', 'dungeon']);

/** 境界（`xRealm`）→ 可遇最高虫阶；超出档位表按末档封顶。 */
export function spiritTurnCap(xRealm: number): number {
  const raw = Number.isFinite(xRealm) ? Math.trunc(xRealm) : 0;
  const idx = Math.max(0, Math.min(SPIRIT_TURN_CAP_BY_REALM.length - 1, raw));
  return SPIRIT_TURN_CAP_BY_REALM[idx]!;
}

/** 某来源的抽取池：先按 refine 收窄，再按境界收窄虫阶。 */
export function spiritDrawPool(ctx: CmdCtx, source: SpiritSource): SpiritDefinition[] {
  const base = spiritDefinitions(ctx).filter(
    (row) => source !== 'refine' || !!row.recipe || row.natal,
  );
  if (!REALM_GATED_SPIRIT_SOURCES.has(source)) return base;
  const cap = spiritTurnCap(cultivateOf(ctx.s)?.xRealm ?? 0);
  const gated = base.filter((row) => Number(row.turn) <= cap);
  // 内容表若把某档删空，回落整池，避免"境界越高越抽不到虫"。
  return gated.length ? gated : base;
}

export function drawSpirit(ctx: CmdCtx, source: SpiritSource): string | null {
  const rows = spiritDrawPool(ctx, source);
  return pickWeightedSpirit(rows, source, ctx.rng.next())?.id ?? null;
}

export function hiddenSpiritPool(ctx: CmdCtx): SpiritDefinition[] {
  return spiritDefinitions(ctx).filter((row) => row.natal);
}

export function isTryRefineSuccess(roll: number, chance = TRY_REFINE_CHANCE): boolean {
  return Number.isFinite(roll) && roll >= 0 && roll < Math.max(0, Math.min(1, chance));
}

export function spiritStateView(ctx: CmdCtx): SpiritsState {
  return structuredClone(spiritsOf(ctx.s));
}
