import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { arr, num, rec } from './base.ts';
import { removeDestinyScars } from './destiny.ts';
import { advance } from './world.ts';
import { supplyFavorsView, type SupplyFavor } from './supply.ts';

/**
 * C2 · 供药照应兑现（照应账本的消费侧）。
 *
 * 账本（`flags.supplyFavors`）在 supply.ts / world-focus.ts 产生与流转；本文件只负责：
 *   · 事前请托：入关前选定买家照应，占本次护法位；正式入关才锁定并扣除，
 *     破境失败时本次基础气血损失减半（向下取整），成功也不返还；
 *   · 事后求援：破境失败且照应尚在，花一旬请买家清这次新添的一道道伤，
 *     或未添伤时回复这次实损气血的一半（不超现有缺口）；
 *   · 只读视图：给破境面板列出每笔照应的状态、可否请托 / 求援与原因。
 *
 * 不改存档契约：兑现记录写进既有 `flags`（`supplyFavorites` 条目追加可选字段，
 * 最近一次破境失败写 `supplyFavorLastFail`），旧档无字段时按空处理。
 */

export interface SupplyFavorFail {
  turn: number;
  /** 本次实际损失的气血（已扣护法照应减免后的净值）。 */
  hpLost: number;
  /** 本次新添的道伤数。 */
  scarsAdded: number;
  /** 已经用照应处理过的道伤数。 */
  scarsCleared: number;
  /** 是否已用照应回复过气血。 */
  hpRescued: boolean;
}

export interface SupplyFavorCard {
  slotId: string;
  buyer: string;
  buyerName: string;
  waivedReward: number;
  status: SupplyFavor['status'];
  createdTurn: number;
  expiresTurn: number;
  remainingXun: number;
  buyerAlive: boolean;
  /** 账本上仍可用（active、未过期、买家尚在）。 */
  active: boolean;
  canPrepare: boolean;
  prepareReason: string;
  prepareLabel: string;
  canRescue: boolean;
  rescueReason: string;
  rescueKind: 'scar' | 'hp' | '';
  rescueLabel: string;
}

function npcNameOf(content: Readonly<Record<string, unknown>>, id: string): string {
  const pools = [content.NPC_POOL, content.NPC_EXT];
  for (const pool of pools) {
    const row = arr(pool)
      .map(rec)
      .find((item) => item.id === id);
    if (row) return String(row.name ?? id);
  }
  return id;
}

/** 买家是否尚在（未坐化 / 未永久失联）。查不到该 NPC 记录时不当作已故。 */
export function supplyFavorBuyerAlive(view: Record<string, unknown>, buyer: string): boolean {
  const npc = rec(rec(view.npcs)[buyer]);
  if (npc.alive === false) return false;
  if (rec(npc.life).state === 'fallen') return false;
  return true;
}

/** 最近一次破境失败的记录（供事后求援判定；无则 null）。 */
export function supplyFavorFailOf(view: Record<string, unknown>): SupplyFavorFail | null {
  const raw = rec(view.flags).supplyFavorLastFail;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = rec(raw);
  return {
    turn: num(row.turn),
    hpLost: Math.max(0, num(row.hpLost)),
    scarsAdded: Math.max(0, Math.trunc(num(row.scarsAdded))),
    scarsCleared: Math.max(0, Math.trunc(num(row.scarsCleared))),
    hpRescued: row.hpRescued === true,
  };
}

/** 写入最近一次破境失败记录（内核结算失败时调用）。 */
export function recordSupplyFavorFail(ctx: CmdCtx, fail: SupplyFavorFail): void {
  const view = gameView(ctx.s);
  const flags = rec(view.flags);
  flags.supplyFavorLastFail = fail;
  view.flags = flags;
}

function turnOf(view: Record<string, unknown>): number {
  return Math.max(0, num(view.turn));
}

/** 本境是否为仙道大境（跨大境试炼，照应请托的合资格场景）。 */
function isMajorXianBreak(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): boolean {
  if (view.cultivation === 'shen') return false;
  const realmIndex = Math.max(0, Math.trunc(num(view.xRealm)));
  if (realmIndex >= 4) return false;
  const realms = arr(content.XIAN_REALMS).map(rec);
  const stages = arr(realms[realmIndex]?.stages);
  if (stages.length === 0) return false;
  return Math.trunc(num(view.xStage)) >= stages.length - 1;
}

function favorUnavailableReason(view: Record<string, unknown>, favor: SupplyFavor): string {
  if (favor.status === 'pending') return '缺口尚未凑齐，照应还未生效';
  if (favor.status === 'used') return '这次照应已经用过了';
  if (favor.status === 'refunded') return '这次照应已折价补结，不再可用';
  if (favor.status === 'expired') return '这次照应已经过了期限';
  if (!supplyFavorBuyerAlive(view, favor.buyer)) return '买家已不在，无人可赴';
  if (turnOf(view) > favor.expiresTurn) return '这次照应已经过了期限';
  return '';
}

function prepareReason(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  favor: SupplyFavor,
): string {
  const base = favorUnavailableReason(view, favor);
  if (base) return base;
  if (view.cultivation === 'shen') return '神道不请仙道照应';
  if (!isMajorXianBreak(view, content)) return '只可用于仙道大境破境';
  return '';
}

interface RescueCheck {
  kind: 'scar' | 'hp' | '';
  reason: string;
  label: string;
}

function rescueCheck(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  favor: SupplyFavor,
): RescueCheck {
  const name = npcNameOf(content, favor.buyer);
  const base = favorUnavailableReason(view, favor);
  if (base) return { kind: '', reason: base, label: '' };
  const fail = supplyFavorFailOf(view);
  if (!fail) return { kind: '', reason: '近期没有破境失败', label: '' };
  if (fail.scarsAdded > fail.scarsCleared) {
    const scars = arr(view.breakScars).length;
    if (scars <= 0) return { kind: '', reason: '这次新添的道伤已经清了', label: '' };
    return {
      kind: 'scar',
      reason: '',
      label: `花一旬请${name}照应，清去这次新添的一道道伤`,
    };
  }
  if (fail.scarsAdded === 0) {
    if (fail.hpRescued) return { kind: '', reason: '这次失败的照应已经用过', label: '' };
    const raw = Math.floor(fail.hpLost / 2);
    const hp = num(view.hp);
    const hpMax = num(view.hpMax, hp);
    const missing = Math.max(0, hpMax - hp);
    const heal = Math.min(raw, missing);
    if (heal <= 0) return { kind: '', reason: '气血未损，无需调养', label: '' };
    return {
      kind: 'hp',
      reason: '',
      label: `花一旬请${name}照应，回复这次所损气血的一半（+${heal}）`,
    };
  }
  return { kind: '', reason: '这次失败的照应已经用过', label: '' };
}

/** 照应账本的只读视图（破境面板用；纯函数，不写状态）。 */
export function supplyFavorCards(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): SupplyFavorCard[] {
  const turn = turnOf(view);
  return supplyFavorsView(view).map((favor) => {
    const alive = supplyFavorBuyerAlive(view, favor.buyer);
    const active = favor.status === 'active' && alive && turn <= favor.expiresTurn;
    const pre = prepareReason(view, content, favor);
    const rescue = rescueCheck(view, content, favor);
    return {
      slotId: favor.slotId,
      buyer: favor.buyer,
      buyerName: npcNameOf(content, favor.buyer),
      waivedReward: favor.waivedReward,
      status: favor.status,
      createdTurn: favor.createdTurn,
      expiresTurn: favor.expiresTurn,
      remainingXun: Math.max(0, favor.expiresTurn - turn),
      buyerAlive: alive,
      active,
      canPrepare: !pre,
      prepareReason: pre,
      prepareLabel: pre ? '' : `请${npcNameOf(content, favor.buyer)}来照应`,
      canRescue: !rescue.reason,
      rescueReason: rescue.reason,
      rescueKind: rescue.kind,
      rescueLabel: rescue.label,
    };
  });
}

function markFavorUsed(
  view: Record<string, unknown>,
  slotId: string,
  kind: SupplyFavor['usedKind'],
  turn: number,
): boolean {
  const flags = rec(view.flags);
  const favors = supplyFavorsView(view);
  const row = favors.find((item) => item.slotId === slotId);
  if (!row || row.status !== 'active') return false;
  row.status = 'used';
  if (kind) row.usedKind = kind;
  row.usedTurn = turn;
  flags.supplyFavors = favors;
  view.flags = flags;
  return true;
}

/**
 * 事前请托：破境准备里选定一笔照应（不消耗，只是占住本次护法位）。
 * 返回拒绝原因；空串表示已选定。
 */
export function chooseSupplyFavorForBreak(
  ctx: CmdCtx,
  slotId: string,
): { ok: boolean; reason: string; card?: SupplyFavorCard } {
  const view = gameView(ctx.s);
  const cards = supplyFavorCards(view, ctx.c);
  const card = cards.find((item) => item.slotId === slotId);
  if (!card) return { ok: false, reason: '没有这笔照应' };
  if (!card.canPrepare) return { ok: false, reason: card.prepareReason };
  return { ok: true, reason: '', card };
}

/**
 * 正式入关锁定并扣除（成功也不返还）。调用前应已确认可请托；
 * 若此处发现已不可用（如过期 / 买家坐化），返回 false 由调用方降级处理，不消耗照应。
 */
export function consumeSupplyFavorAtBreak(
  ctx: CmdCtx,
  slotId: string,
): { ok: boolean; reason: string; buyer: string; buyerName: string } {
  const view = gameView(ctx.s);
  const cards = supplyFavorCards(view, ctx.c);
  const card = cards.find((item) => item.slotId === slotId);
  if (!card) return { ok: false, reason: '没有这笔照应', buyer: '', buyerName: '' };
  if (!card.canPrepare) {
    return { ok: false, reason: card.prepareReason, buyer: card.buyer, buyerName: card.buyerName };
  }
  const turn = Math.max(0, num(ctx.s.meta.turn));
  const ok = markFavorUsed(view, slotId, 'before', turn);
  return {
    ok,
    reason: ok ? '' : '照应已不可用',
    buyer: card.buyer,
    buyerName: card.buyerName,
  };
}

/** 事后求援：花一旬清这次新添的一道道伤，或未添伤时回复这次实损气血的一半。 */
export function useSupplyFavorRescue(ctx: CmdCtx, slotId: string): boolean {
  const c = requireCultivate(ctx.s);
  const view = gameView(ctx.s);
  const turn = Math.max(0, num(ctx.s.meta.turn));
  const cards = supplyFavorCards(view, ctx.c);
  const card = cards.find((item) => item.slotId === slotId);
  if (!card) {
    ctx.emit({ type: 'notice', text: '没有这笔照应' });
    return false;
  }
  if (!card.canRescue) {
    ctx.emit({ type: 'notice', text: card.rescueReason || '此时用不上照应' });
    return false;
  }
  const flags = rec(view.flags);
  const fail = supplyFavorFailOf(view);
  if (!fail) {
    ctx.emit({ type: 'notice', text: '近期没有破境失败' });
    return false;
  }
  if (card.rescueKind === 'scar') {
    const removed = removeDestinyScars(c, 1);
    if (removed <= 0) {
      ctx.emit({ type: 'notice', text: '这次新添的道伤已经清了' });
      return false;
    }
    fail.scarsCleared += removed;
    ctx.emit({
      type: 'log',
      cat: 'trade',
      cls: 'good',
      text: `你请得${card.buyerName}照应一旬，骨脉间一道道伤渐渐平复。`,
    });
  } else {
    const raw = Math.floor(fail.hpLost / 2);
    const hp = num(view.hp);
    const hpMax = num(view.hpMax, hp);
    const heal = Math.min(raw, Math.max(0, hpMax - hp));
    if (heal <= 0) {
      ctx.emit({ type: 'notice', text: '气血未损，无需调养' });
      return false;
    }
    view.hp = hp + heal;
    fail.hpRescued = true;
    ctx.emit({
      type: 'log',
      cat: 'trade',
      cls: 'good',
      text: `你请得${card.buyerName}照应一旬，调息之后气血回复 ${heal}。`,
    });
  }
  flags.supplyFavorLastFail = fail;
  view.flags = flags;
  if (!markFavorUsed(view, slotId, 'rescue', turn)) {
    ctx.emit({ type: 'notice', text: '照应未能兑现' });
    return false;
  }
  advance(ctx, 1);
  return true;
}
