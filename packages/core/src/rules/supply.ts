import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { alignedNpcFavor } from './alignment.ts';
import { arr, n, num, rec } from './base.ts';
import { appendLedger } from './world-ledger.ts';
import { advance } from './world.ts';
import { settleStoryCashOnlyForSupply } from './story-ledger.ts';
import { enqueueThanksLetter } from './letters.ts';
import {
  activePlayerOrderSlot,
  isPastDeadline,
  readFocus,
  writeFocusState,
  type FocusSlot,
  type FocusSlotStatus,
} from './world-focus.ts';

// 本文件只消费焦点层槽位；活跃订单查询由 world-focus 提供，避免环依赖。

/**
 * 青岳供药生态 · 玩家侧（v1.2 D1 / F4）。
 *
 * 焦点层 `worldFocus` 的 `supply_gap` 槽位是无玩家也能收束的真供需；这里只给它
 * 加玩家侧的「接单 → 交货 → 收束」入口，不新造第二套经济：
 *   · 告示板只读同一批 open 槽位（F4），已解决即时熄灭；
 *   · 接单不扣费不推进时间，交货消耗真实材料与一旬，结算真实灵石/好感；
 *   · 同一时刻只允许一张已接订单，防重复领奖；
 *   · NPC 供货与玩家供货共用 `slot.have`，先到先得，不重复消费。
 */

export const SUPPLY_MATERIAL = 'buqiCao';
export const SUPPLY_MATERIAL_NAME = '补气草';
export const SUPPLY_BATCH = 2;
export const SUPPLY_REWARD_PER_UNIT = 35;

export type PlayerOrderStatus = 'accepted' | 'delivered';

export interface PlayerOrder {
  status: PlayerOrderStatus;
  acceptedTurn: number;
  deliveredTurn?: number;
  contributed: number;
}

export interface SupplyNotice {
  slotId: string;
  title: string;
  desc: string;
  region: string;
  place: string;
  need: number;
  have: number;
  remaining: number;
  deadlineYear: number;
  deadlineMonth: number;
  buyer: string;
  buyerName: string;
  batch: number;
  reward: number;
  status: FocusSlotStatus;
  /** 该委托当前是否仍可操作（open 且未越过截止年月）。 */
  active: boolean;
  order: PlayerOrderStatus | 'none';
  contributed: number;
  canAccept: boolean;
  canDeliver: boolean;
  acceptReason: string;
  deliverReason: string;
}

export interface SupplyBoardView {
  notices: SupplyNotice[];
  activeOrder: SupplyNotice | null;
  hasMaterial: boolean;
  material: number;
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

export function playerOrderOf(slot: FocusSlot): PlayerOrder | null {
  const raw = slot.playerOrder;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = rec(raw);
  const status = row.status;
  if (status !== 'accepted' && status !== 'delivered') return null;
  return {
    status,
    acceptedTurn: num(row.acceptedTurn),
    ...(row.deliveredTurn !== undefined ? { deliveredTurn: num(row.deliveredTurn) } : {}),
    contributed: num(row.contributed),
  };
}

/** 是否已有未交货的玩家订单（全局至多一张）。 */

function noticeOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  slot: FocusSlot,
): SupplyNotice {
  const order = playerOrderOf(slot);
  const remaining = Math.max(0, slot.need - slot.have);
  const batch = Math.min(SUPPLY_BATCH, remaining);
  const otherOrder = activePlayerOrderSlot(view);
  const hasMaterial = n(rec(view.bagMat)[SUPPLY_MATERIAL]) >= batch;
  const orderMine = !!order;
  const pastDeadline = isPastDeadline(slot, n(view.year), n(view.month));
  const active = slot.status === 'open' && !pastDeadline;
  const acceptReason =
    slot.status !== 'open'
      ? '此委托已收束'
      : pastDeadline
        ? '此委托已逾期'
        : orderMine
          ? '你已经接下这单'
          : otherOrder && otherOrder.id !== slot.id
            ? '先了结手上那单'
            : '';
  const deliverReason =
    slot.status !== 'open'
      ? '此委托已收束'
      : pastDeadline
        ? '此委托已逾期'
        : !orderMine
          ? '尚未接单'
          : remaining <= 0
            ? '这份委托已经补足'
            : !hasMaterial
              ? `需${SUPPLY_MATERIAL_NAME} ${batch}`
              : '';
  return {
    slotId: slot.id,
    title: slot.title,
    desc: slot.desc,
    region: slot.region,
    place: slot.place,
    need: slot.need,
    have: slot.have,
    remaining,
    deadlineYear: slot.deadlineYear,
    deadlineMonth: slot.deadlineMonth,
    buyer: slot.buyer ?? '',
    buyerName: npcNameOf(content, slot.buyer ?? ''),
    batch,
    reward: batch * SUPPLY_REWARD_PER_UNIT,
    status: slot.status,
    active,
    order: order?.status ?? 'none',
    contributed: order?.contributed ?? 0,
    canAccept: !acceptReason,
    canDeliver: !deliverReason,
    acceptReason,
    deliverReason,
  };
}

/** F4 坊市告示板只读视图：与药王谷口的焦点槽位逐条一致。 */
export function supplyNoticeBoardView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): SupplyBoardView {
  const slots = readFocus(view).slots.filter((slot) => slot.kind === 'supply_gap');
  const notices = slots.map((slot) => noticeOf(view, content, slot));
  return {
    notices,
    activeOrder: notices.find((notice) => notice.active && notice.order !== 'none') ?? null,
    hasMaterial: n(rec(view.bagMat)[SUPPLY_MATERIAL]) > 0,
    material: n(rec(view.bagMat)[SUPPLY_MATERIAL]),
  };
}

function notice(ctx: CmdCtx, text: string): void {
  ctx.emit({ type: 'notice', text });
}

function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'trade' });
}

/** 接单：只记承诺，不扣费、不推进时间（告示板可无见面接单）。 */
export function acceptSupplyOrder(ctx: CmdCtx, slotId: string): boolean {
  const focus = readFocus(gameView(ctx.s));
  const slot = focus.slots.find((item) => item.id === slotId && item.kind === 'supply_gap');
  if (!slot || slot.status !== 'open') {
    notice(ctx, '这张告示已经收束');
    return false;
  }
  if (isPastDeadline(slot, ctx.s.meta.year, ctx.s.meta.month)) {
    notice(ctx, '这张告示已经逾期');
    return false;
  }
  if (activePlayerOrderSlot(gameView(ctx.s))) {
    notice(ctx, '先了结手上那单');
    return false;
  }
  slot.playerOrder = { status: 'accepted', acceptedTurn: ctx.s.meta.turn, contributed: 0 };
  writeFocusState(ctx, focus);
  log(ctx, `你应下了「${slot.title}」，替${npcNameOf(ctx.c, slot.buyer ?? '')}张罗药材。`);
  return true;
}

/** 撤单：只撤未交货的承诺，不退还任何已结算收益。 */
export function abandonSupplyOrder(ctx: CmdCtx, slotId: string): boolean {
  const focus = readFocus(gameView(ctx.s));
  const slot = focus.slots.find((item) => item.id === slotId && item.kind === 'supply_gap');
  const order = slot ? playerOrderOf(slot) : null;
  if (!slot || order?.status !== 'accepted') {
    notice(ctx, '你没有可撤的委托');
    return false;
  }
  if (slot.status !== 'open' || isPastDeadline(slot, ctx.s.meta.year, ctx.s.meta.month)) {
    notice(ctx, '这张告示已经收束');
    return false;
  }
  delete slot.playerOrder;
  writeFocusState(ctx, focus);
  log(ctx, `你撤下了「${slot.title}」，这单仍可由别人接。`);
  return true;
}

/** 交货：消耗真实材料 + 一旬，给真实灵石/好感，写因果簿；满额即成交。 */
export function deliverSupplyOrder(ctx: CmdCtx, slotId: string): boolean {
  const view = gameView(ctx.s);
  const focus = readFocus(view);
  const slot = focus.slots.find((item) => item.id === slotId && item.kind === 'supply_gap');
  const order = slot ? playerOrderOf(slot) : null;
  if (!slot) {
    notice(ctx, '这单不在你手上');
    return false;
  }
  if (slot.status !== 'open') {
    notice(ctx, '这张告示已经收束');
    return false;
  }
  if (isPastDeadline(slot, ctx.s.meta.year, ctx.s.meta.month)) {
    notice(ctx, '这张告示已经逾期');
    return false;
  }
  if (!order) {
    notice(ctx, '这单不在你手上');
    return false;
  }
  const remaining = Math.max(0, slot.need - slot.have);
  const batch = Math.min(SUPPLY_BATCH, remaining);
  if (batch <= 0) {
    notice(ctx, '这份委托已经补足');
    return false;
  }
  const bag = rec(view.bagMat);
  if (n(bag[SUPPLY_MATERIAL]) < batch) {
    notice(ctx, `${SUPPLY_MATERIAL_NAME}不足（需 ${batch}）`);
    return false;
  }
  bag[SUPPLY_MATERIAL] = n(bag[SUPPLY_MATERIAL]) - batch;
  view.bagMat = bag;
  slot.have += batch;
  const reward = batch * SUPPLY_REWARD_PER_UNIT;
  view.stones = n(view.stones) + reward;
  const npcs = rec(view.npcs);
  const buyer = slot.buyer ?? '';
  if (buyer && npcs[buyer]) {
    const npc = rec(npcs[buyer]);
    npc.fav = Math.max(0, Math.min(120, n(npc.fav) + alignedNpcFavor(ctx, buyer, 2)));
    npcs[buyer] = npc;
    view.npcs = npcs;
  }
  const filled = slot.have >= slot.need;
  if (filled) {
    slot.status = 'filled';
    slot.filler = 'self';
    slot.closedTurn = ctx.s.meta.turn;
  }
  const playerContributed = order.contributed + batch;
  const npcContributed = Math.max(0, slot.have - playerContributed);
  slot.playerOrder = {
    status: 'delivered',
    acceptedTurn: order.acceptedTurn,
    deliveredTurn: ctx.s.meta.turn,
    contributed: playerContributed,
  };
  writeFocusState(ctx, focus);
  const buyerName = npcNameOf(ctx.c, buyer);
  const supplierName = slot.supplier ? npcNameOf(ctx.c, slot.supplier) : '';
  const otherContribution =
    npcContributed > 0
      ? supplierName
        ? `${supplierName}此前补了${npcContributed}份`
        : `另有${npcContributed}份为他人补齐`
      : '';
  const filledSummary =
    npcContributed > 0
      ? `${slot.title}：你交了${playerContributed}份，${otherContribution}；${slot.need}份药材已送到${buyerName}手上，药价回落。`
      : `${slot.title}：你把${slot.have}份${SUPPLY_MATERIAL_NAME}送到${buyerName}手上，药价回落。`;
  const partialSummary =
    npcContributed > 0
      ? `你为「${slot.title}」送去${batch}份${SUPPLY_MATERIAL_NAME}；你累计交${playerContributed}份，${otherContribution}（${slot.have}/${slot.need}）。`
      : `你为「${slot.title}」送去${batch}份${SUPPLY_MATERIAL_NAME}（${slot.have}/${slot.need}）。`;
  const ledgerEntryId = `ledger:supply_deliver:${slot.id}:${playerContributed}`;
  appendLedger(ctx, {
    id: ledgerEntryId,
    kind: filled ? 'supply_filled_by_player' : 'supply_deliver',
    region: slot.region,
    place: slot.place,
    actorIds: ['self', buyer].filter(Boolean),
    summary: filled ? filledSummary : partialSummary,
    data: {
      slotId: slot.id,
      batch,
      reward,
      contributed: playerContributed,
      playerContributed,
      npcContributed,
      need: slot.need,
      have: slot.have,
    },
  });
  if (filled) enqueueThanksLetter(ctx, ledgerEntryId, buyer, playerContributed);
  const book = rec(view.ledger);
  const income = arr(book.income);
  income.push({ label: `供药 · ${slot.title}`, amount: reward });
  book.income = income;
  view.ledger = book;
  // C1：真实现货入账后，满足同类订单的「须现结」承诺（仅 v2 局、仅真实现金交易）。
  settleStoryCashOnlyForSupply(ctx, {
    orderKind: slot.kind,
    slotId: slot.id,
    batch,
    reward,
  });
  log(
    ctx,
    filled
      ? `药庐的炉火重新亮起来。灵石 +${reward}。`
      : `你交了${batch}份${SUPPLY_MATERIAL_NAME}，还差${slot.need - slot.have}份。灵石 +${reward}。`,
    'good',
  );
  advance(ctx);
  return true;
}
