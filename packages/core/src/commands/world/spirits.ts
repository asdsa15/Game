import type { CmdCtx, Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { batchNoticeText, batchResult, type BatchResult } from '../../rules/batch.ts';
import {
  EQUIP_XP,
  FEED_XP,
  REFINE_XP,
  acquireSpirit,
  activeSpiritCombos,
  equippedSpiritIds,
  hiddenSpiritPool,
  isTryRefineSuccess,
  pickWeightedSpirit,
  spiritCombatModifiers,
  spiritDefinition,
  spiritDefinitions,
  spiritEquipLimitFor,
  spiritName,
  spiritQuality,
  spiritStateView,
} from '../../rules/spirits.ts';
import { addBag, log, rec, spend, v } from '../../rules/world.ts';
import { requireSpirits } from '../../state/spirits.ts';
import { requirePlay } from '../cultivate/shared.ts';

export interface SpiritFeedArgs {
  id: string;
  n?: number;
}

export interface SpiritFeedBatchArgs {
  ids: string[];
}

export interface SpiritRefineArgs {
  id: string;
}

export type SpiritMaterials =
  Record<string, number> | { id: string; n: number }[] | [string, number][] | string[];

export interface SpiritTryRefineArgs {
  mats: SpiritMaterials;
}

export interface SpiritIdArgs {
  id: string;
}

function positiveCount(value: unknown, fallback = 1): number {
  const count = Math.trunc(Number(value));
  return Number.isFinite(count) && count > 0 ? count : fallback;
}

function materialsOf(value: SpiritMaterials): { id: string; n: number }[] {
  const rows = Array.isArray(value) ? value : Object.entries(value ?? {});
  const totals = new Map<string, number>();
  for (const row of rows) {
    const item = Array.isArray(row) ? { id: row[0], n: row[1] } : rec(row);
    const id = String(item.id ?? '');
    const n = Math.trunc(Number(item.n ?? 1));
    if (id && Number.isFinite(n) && n > 0) totals.set(id, (totals.get(id) ?? 0) + n);
  }
  return [...totals].map(([id, n]) => ({ id, n }));
}

function materialBag(ctx: CmdCtx): Record<string, unknown> {
  return rec(v(ctx).bagMat);
}

function canAfford(ctx: CmdCtx, mats: { id: string; n: number }[]): boolean {
  const bag = materialBag(ctx);
  return mats.every((item) => vnMaterial(bag[item.id]) >= item.n);
}

function vnMaterial(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function consumeMaterials(ctx: CmdCtx, mats: { id: string; n: number }[]): void {
  const bag = materialBag(ctx);
  for (const item of mats) bag[item.id] = vnMaterial(bag[item.id]) - item.n;
  v(ctx).bagMat = bag;
}

function refundMaterials(ctx: CmdCtx, mats: { id: string; n: number }[]): void {
  const bag = materialBag(ctx);
  for (const item of mats) bag[item.id] = vnMaterial(bag[item.id]) + Math.floor(item.n / 2);
  v(ctx).bagMat = bag;
}

function ownedEntry(ctx: CmdCtx, id: string) {
  const entry = requireSpirits(ctx.s).owned[id];
  if (!entry || entry.count <= 0) throw new CoreError('COMMAND_PRECONDITION', '未拥有此灵虫');
  return entry;
}

function saveEntry(ctx: CmdCtx, id: string, entry: ReturnType<typeof ownedEntry>): void {
  const state = requireSpirits(ctx.s);
  state.owned[id] = entry;
  ctx.s.domains.spirits = state;
}

function xpNote(before: number, amount: number): string {
  const after = before + amount;
  const oldQuality = spiritQuality(before);
  const newQuality = spiritQuality(after);
  return oldQuality === newQuality ? '' : `，品质升至${newQuality}`;
}

function feedOne(ctx: CmdCtx, id: string, count: number): void {
  ownedEntry(ctx, id);
  const definition = spiritDefinition(ctx, id);
  if (!definition) throw new CoreError('COMMAND_PRECONDITION', '旧战兽暂无灵虫饲料配方');
  if (!definition.feed.food) throw new CoreError('COMMAND_PRECONDITION', '此灵虫无需进食');
  const n = positiveCount(count);
  const cost = definition.feed.per * n;
  const bag = materialBag(ctx);
  if (vnMaterial(bag[definition.feed.food]) < cost)
    throw new CoreError('COMMAND_PRECONDITION', `饲料不足：${definition.feed.food}`);
  const entry = ownedEntry(ctx, id);
  const before = entry.xp;
  bag[definition.feed.food] = vnMaterial(bag[definition.feed.food]) - cost;
  v(ctx).bagMat = bag;
  entry.hunger = 0;
  entry.xp = before + FEED_XP * n;
  saveEntry(ctx, id, entry);
  log(ctx, `喂养${definition.name}×${n}，饥饿归零${xpNote(before, FEED_XP * n)}。`, 'good', 'misc');
}

export const cmdFeed: Command<SpiritFeedArgs> = (ctx, args) => {
  requirePlay(ctx);
  feedOne(ctx, args?.id ?? '', args?.n ?? 1);
};

/** Batch items share the caller's single draft; one failure never rolls back peers. */
export function feedSpiritBatch(ctx: CmdCtx, ids: string[]): BatchResult {
  const result = batchResult();
  for (const id of ids) {
    try {
      feedOne(ctx, id, 1);
      result.ok += 1;
    } catch (error) {
      result.fail.push({
        id,
        reason: error instanceof CoreError ? error.message : '喂养失败',
      });
    }
  }
  return result;
}

export const cmdFeedBatch: Command<SpiritFeedBatchArgs> = (ctx, args) => {
  requirePlay(ctx);
  const result = feedSpiritBatch(ctx, Array.isArray(args?.ids) ? args.ids : []);
  const text = batchNoticeText('灵虫喂养', result);
  log(ctx, text, result.fail.length ? 'danger' : 'good', 'misc');
  ctx.emit({ type: 'notice', text, cls: result.fail.length ? 'danger' : 'good' });
  return result;
};

export const cmdRefineSpirit: Command<SpiritRefineArgs> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  ownedEntry(ctx, id);
  const definition = spiritDefinition(ctx, id);
  const recipe = definition?.recipe;
  if (!definition || !recipe) throw new CoreError('COMMAND_PRECONDITION', '此灵虫没有炼化配方');
  if (!recipe.mats.length) throw new CoreError('COMMAND_PRECONDITION', '炼化配方缺少材料');
  const entry = ownedEntry(ctx, id);
  if (entry.refined) throw new CoreError('COMMAND_PRECONDITION', '此灵虫已经炼化');
  const craftLevel = Math.trunc(vnMaterial(rec(v(ctx).craftLv)[recipe.craft]));
  if (craftLevel < recipe.lv)
    throw new CoreError('COMMAND_PRECONDITION', `${recipe.craft}技艺需达到 ${recipe.lv} 级`);
  if (!canAfford(ctx, recipe.mats)) throw new CoreError('COMMAND_PRECONDITION', '炼化材料不足');
  if (recipe.cost && !spend(ctx, recipe.cost, `炼化${definition.name}`))
    throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  consumeMaterials(ctx, recipe.mats);
  const before = entry.xp;
  entry.refined = true;
  entry.xp = before + REFINE_XP;
  saveEntry(ctx, id, entry);
  if (recipe.out) {
    if (recipe.craft === 'dan') addBag(ctx, recipe.out, 1);
    else {
      const arts = Array.isArray(v(ctx).arts) ? [...(v(ctx).arts as unknown[])] : [];
      arts.push(recipe.out);
      v(ctx).arts = arts;
    }
  }
  log(
    ctx,
    `炼化${definition.name}成功${recipe.out ? `，产出 ${recipe.out}` : '，虫身通灵'}${xpNote(before, REFINE_XP)}。`,
    'good',
    'craft',
  );
};

export interface SpiritTryRefineResult {
  ok: boolean;
  id: string | null;
  refunded: { id: string; n: number }[];
}

export function tryRefineSpirits(ctx: CmdCtx, value: SpiritMaterials): SpiritTryRefineResult {
  const mats = materialsOf(value);
  if (!mats.length) throw new CoreError('COMMAND_PRECONDITION', '试炼至少需要一种材料');
  if (!canAfford(ctx, mats)) throw new CoreError('COMMAND_PRECONDITION', '试炼材料不足');
  const pool = hiddenSpiritPool(ctx);
  if (!pool.length) throw new CoreError('COMMAND_PRECONDITION', '此时尚未感知到隐藏灵虫');
  if (!pickWeightedSpirit(pool, 'refine', 0))
    throw new CoreError('COMMAND_PRECONDITION', '隐藏灵虫的炼制权重无效');
  const roll = ctx.rng.next();
  if (isTryRefineSuccess(roll)) {
    const hidden = pickWeightedSpirit(pool, 'refine', ctx.rng.next());
    if (!hidden) throw new CoreError('COMMAND_PRECONDITION', '隐藏灵虫的炼制权重无效');
    consumeMaterials(ctx, mats);
    acquireSpirit(ctx, hidden.id);
    log(ctx, `试炼材料化作微光，隐藏灵虫「${hidden.name}」回应了你。`, 'good', 'craft');
    return { ok: true, id: hidden.id, refunded: [] };
  }
  consumeMaterials(ctx, mats);
  refundMaterials(ctx, mats);
  const refunded = mats.map((item) => ({ id: item.id, n: Math.floor(item.n / 2) }));
  const clue = pool[0]?.name ?? '隐藏灵虫';
  log(ctx, `试炼失败，半数材料已返还。残卷留下线索：${clue}曾在此处蜕壳。`, 'danger', 'craft');
  return { ok: false, id: null, refunded };
}

export const cmdTryRefine: Command<SpiritTryRefineArgs> = (ctx, args) => {
  requirePlay(ctx);
  return tryRefineSpirits(ctx, args?.mats ?? {});
};

function equipOne(ctx: CmdCtx, id: string): void {
  const entry = ownedEntry(ctx, id);
  if (entry.equipped) return;
  const definition = spiritDefinition(ctx, id);
  const legacyRows = Array.isArray(ctx.c.BEAST_STOCK) ? ctx.c.BEAST_STOCK : [];
  if (!definition && !legacyRows.some((row) => rec(row).id === id))
    throw new CoreError('COMMAND_PRECONDITION', '未知灵虫');
  const limit = spiritEquipLimitFor(ctx);
  if (equippedSpiritIds(ctx.s).length >= limit)
    throw new CoreError('COMMAND_PRECONDITION', `出战灵虫上限为 ${limit}`);
  const before = entry.xp;
  entry.equipped = true;
  entry.xp = before + EQUIP_XP;
  saveEntry(ctx, id, entry);
  log(ctx, `${spiritName(ctx, id)}加入出战编队${xpNote(before, EQUIP_XP)}。`, 'good', 'misc');
}

export const cmdEquipSpirit: Command<SpiritIdArgs> = (ctx, args) => {
  requirePlay(ctx);
  equipOne(ctx, args?.id ?? '');
};

export const cmdUnequipSpirit: Command<SpiritIdArgs> = (ctx, args) => {
  requirePlay(ctx);
  const entry = ownedEntry(ctx, args?.id ?? '');
  if (!entry.equipped) throw new CoreError('COMMAND_PRECONDITION', '此灵虫未在出战编队中');
  entry.equipped = false;
  saveEntry(ctx, args?.id ?? '', entry);
  log(ctx, `${spiritName(ctx, args?.id ?? '')}返回灵虫袋。`, '', 'misc');
};

export const cmdNatalBind: Command<SpiritIdArgs> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  ownedEntry(ctx, id);
  const definition = spiritDefinition(ctx, id);
  const state = requireSpirits(ctx.s);
  if (state.natalOwned && state.natalOwned !== id)
    throw new CoreError('COMMAND_PRECONDITION', '本命灵虫唯一，无法更改');
  if (!definition?.natal) throw new CoreError('COMMAND_PRECONDITION', '此灵虫无法结为本命');
  if (state.natalOwned === id) return;
  // Validate capacity before writing the permanent binding.
  const limit = spiritEquipLimitFor(ctx);
  if (equippedSpiritIds(ctx.s).length >= limit)
    throw new CoreError('COMMAND_PRECONDITION', `出战灵虫上限为 ${limit}`);
  state.natalOwned = id;
  const entry = state.owned[id];
  if (!entry) throw new CoreError('COMMAND_PRECONDITION', '未拥有此灵虫');
  entry.equipped = true;
  entry.xp += EQUIP_XP;
  ctx.s.domains.spirits = state;
  log(ctx, `你与${definition.name}结下本命契约，此生唯一。`, 'good', 'story');
  ctx.emit({ type: 'notice', text: `本命灵虫 · ${definition.name}`, cls: 'good' });
};

export interface SpiritCommandState {
  owned: ReturnType<typeof spiritStateView>['owned'];
  natalOwned: string | null;
  definitions: ReturnType<typeof spiritDefinitions>;
  activeCombos: ReturnType<typeof activeSpiritCombos>;
  combatModifiers: ReturnType<typeof spiritCombatModifiers>;
}

export function spiritCommandState(ctx: CmdCtx): SpiritCommandState {
  return {
    ...spiritStateView(ctx),
    definitions: spiritDefinitions(ctx),
    activeCombos: activeSpiritCombos(ctx),
    combatModifiers: spiritCombatModifiers(ctx),
  };
}
