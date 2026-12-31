import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, num, rec } from './base.ts';
import { appendLedger } from './world-ledger.ts';

/**
 * 双层世界模拟 · 焦点层（v1.2 C1）。
 *
 * 背景层（90% 居民）继续用 `npc-life.ts` 的无状态哈希推演；焦点层只维护试点地区
 * （青岳）3 类关键槽位：青岳药缺口、大比备战名单、已收束的历史槽位。
 *
 * 铁律：
 *   · 零 RNG 消耗：全部按 `hash32(稳定 ID)` 与到期时间确定性推进；
 *   · 没有玩家参与也必须能结束：每个 open 槽位都有 deadline，到期自动收束；
 *   · 黄金对照（contentDraw:false）不写状态（与 world.ts 天将/神性守卫同一模式）；
 *   · 收束时写入 `worldLedger`，供年谱 / 恩怨簿 / 舆图印标只读消费。
 */

export const FOCUS_VERSION = 1;
export const FOCUS_REGION = 'qingyue';
export const SUPPLY_GAP_NEED = 6;
export const SUPPLY_PER_MONTH = 2;
export const SUPPLY_OPEN_MONTH = 2;
export const SUPPLY_DEADLINE_MONTH = 5;
export const MEET_ROSTER_MONTH = 5;
export const MEET_RESOLVE_MONTH = 6;
/** 扩展区（v1.2 §4.2）：北原断剑每年四月现世、十月归于剑冢；归墟水患六月起、十月前平息。 */
export const SWORD_REGION = 'beiyuan';
export const SWORD_OPEN_MONTH = 4;
export const SWORD_DEADLINE_MONTH = 10;
export const FLOOD_REGION = 'xisha';
export const FLOOD_OPEN_MONTH = 6;
export const FLOOD_DEADLINE_MONTH = 10;
export const FLOOD_NEED = 3;
export const FLOOD_PER_MONTH = 1;
/** 已收束槽位保留 2 年供舆图/详情展示，之后只留因果簿摘要。 */
export const CLOSED_SLOT_TTL_YEARS = 2;

export type FocusSlotKind = 'supply_gap' | 'sect_meet' | 'sword_legacy' | 'flood';
export type FocusSlotStatus = 'open' | 'filled' | 'expired' | 'resolved' | 'shrunk';

export interface FocusSlot {
  id: string;
  kind: FocusSlotKind;
  region: string;
  place: string;
  title: string;
  desc: string;
  need: number;
  have: number;
  deadlineYear: number;
  deadlineMonth: number;
  status: FocusSlotStatus;
  buyer?: string;
  supplier?: string;
  champion?: string;
  roster?: string[];
  order: number;
  createdTurn: number;
  closedTurn?: number;
  /** 补足者：NPC id 或 'self'（玩家经告示板交货）。 */
  filler?: string;
  /** 扩展区槽位承接人（北原守剑人 / 归墟摆渡人）。 */
  holder?: string;
  /** 扩展区槽位结局（self/benming/disciple/immortal/divine/beast/offline）。 */
  outcome?: string;
  /** 玩家接单/履约记录（D1 / F4 / C2；只加字段不改语义）。 */
  playerOrder?: {
    status: 'accepted' | 'delivered';
    acceptedTurn: number;
    deliveredTurn?: number;
    contributed: number;
    favorRequested?: boolean;
  };
}

export interface WorldFocus {
  version: number;
  slots: FocusSlot[];
  nextOrder: number;
}

export interface FocusMarker {
  region: string;
  place: string;
  kind: FocusSlotKind;
  status: FocusSlotStatus;
  title: string;
  note: string;
}

function emptyFocus(): WorldFocus {
  return { version: FOCUS_VERSION, slots: [], nextOrder: 1 };
}

function hash32(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function npcRows(content: Readonly<Record<string, unknown>>): Record<string, unknown>[] {
  return [...arr(content.NPC_POOL), ...arr(content.NPC_EXT)].map(rec);
}

function npcName(content: Readonly<Record<string, unknown>>, id: string | undefined): string {
  if (!id) return '';
  const row = npcRows(content).find((item) => item.id === id);
  return String(row?.name ?? id);
}

/** 某州本地人物（`NPC_EXT` 中 region 匹配），按稳定 ID 排序。 */
export function regionNpcs(content: Readonly<Record<string, unknown>>, region: string): string[] {
  return arr(content.NPC_EXT)
    .map(rec)
    .filter((row) => row.region === region && typeof row.id === 'string')
    .map((row) => String(row.id))
    .sort();
}

/** 青岳本地人物（`NPC_EXT` 中 region=qingyue），按稳定 ID 排序。 */
export function qingyueNpcs(content: Readonly<Record<string, unknown>>): string[] {
  return regionNpcs(content, FOCUS_REGION);
}

function pickByHash(ids: string[], key: string): string | undefined {
  if (!ids.length) return undefined;
  return [...ids].sort(
    (a, b) => hash32(`${key}:${a}`) - hash32(`${key}:${b}`) || (a < b ? -1 : 1),
  )[0];
}

function cleanSlot(raw: unknown): FocusSlot | null {
  const row = rec(raw);
  if (typeof row.id !== 'string' || !row.id) return null;
  const kind = String(row.kind ?? '');
  if (kind !== 'supply_gap' && kind !== 'sect_meet' && kind !== 'sword_legacy' && kind !== 'flood')
    return null;
  const slot: FocusSlot = {
    id: row.id,
    kind,
    region: String(row.region ?? FOCUS_REGION),
    place: String(row.place ?? ''),
    title: String(row.title ?? ''),
    desc: String(row.desc ?? ''),
    need: num(row.need),
    have: num(row.have),
    deadlineYear: num(row.deadlineYear),
    deadlineMonth: num(row.deadlineMonth),
    status: (['open', 'filled', 'expired', 'resolved', 'shrunk'] as const).includes(
      row.status as FocusSlotStatus,
    )
      ? (row.status as FocusSlotStatus)
      : 'open',
    order: num(row.order),
    createdTurn: num(row.createdTurn),
  };
  if (typeof row.buyer === 'string') slot.buyer = row.buyer;
  if (typeof row.supplier === 'string') slot.supplier = row.supplier;
  if (typeof row.champion === 'string') slot.champion = row.champion;
  if (Array.isArray(row.roster)) slot.roster = row.roster.map(String);
  if (row.closedTurn !== undefined) slot.closedTurn = num(row.closedTurn);
  if (typeof row.filler === 'string') slot.filler = row.filler;
  if (typeof row.holder === 'string') slot.holder = row.holder;
  if (typeof row.outcome === 'string') slot.outcome = row.outcome;
  const order = rec(row.playerOrder);
  if (order.status === 'accepted' || order.status === 'delivered') {
    slot.playerOrder = {
      status: order.status,
      acceptedTurn: num(order.acceptedTurn),
      ...(order.deliveredTurn !== undefined ? { deliveredTurn: num(order.deliveredTurn) } : {}),
      contributed: num(order.contributed),
      ...(order.favorRequested === true ? { favorRequested: true } : {}),
    };
  }
  return slot;
}

export function readFocus(view: Record<string, unknown>): WorldFocus {
  const raw = rec(view.worldFocus);
  if (num(raw.version) < 1) return emptyFocus();
  const slots = arr(raw.slots)
    .map(cleanSlot)
    .filter((slot): slot is FocusSlot => !!slot);
  return { version: FOCUS_VERSION, slots, nextOrder: Math.max(1, num(raw.nextOrder, 1)) };
}

export function writeFocusState(ctx: CmdCtx, focus: WorldFocus): void {
  gameView(ctx.s).worldFocus = focus;
}

/** 当前是否有未交货的玩家订单（全局至多一张，防重复领奖）。 */
export function activePlayerOrderSlot(view: Record<string, unknown>): FocusSlot | null {
  const year = num(view.year);
  const month = num(view.month);
  return (
    readFocus(view).slots.find(
      (slot) =>
        ['accepted', 'delivered'].includes(rec(slot.playerOrder).status as string) &&
        slot.status === 'open' &&
        !isPastDeadline(slot, year, month),
    ) ?? null
  );
}

function isOpen(slot: FocusSlot): boolean {
  return slot.status === 'open';
}

function beforeOrAt(slot: FocusSlot, year: number, month: number): boolean {
  return year < slot.deadlineYear || (year === slot.deadlineYear && month <= slot.deadlineMonth);
}

/** 是否已到截止边界（与月结收束一致：进入截止月即失效；是否已收束另看 slot.status）。 */
export function isPastDeadline(slot: FocusSlot, year: number, month: number): boolean {
  return year > slot.deadlineYear || (year === slot.deadlineYear && month >= slot.deadlineMonth);
}

/**
 * 月结焦点层：创建 → 推进 → 到期收束 → 写因果簿 → 清理过旧已收束槽位。
 * 幂等：同一个月重复调用不会重复创建（按 id 判重）或重复扣减（按月份门控）。
 */
export function settleWorldFocus(ctx: CmdCtx): void {
  if (ctx.contentDraw === false) return;
  const focus = readFocus(gameView(ctx.s));
  const meta = ctx.s.meta;
  const year = meta.year;
  const month = meta.month;
  const turn = meta.turn;
  const npcs = qingyueNpcs(ctx.c);
  let changed = false;

  const addSlot = (slot: Omit<FocusSlot, 'order'>): FocusSlot => {
    const full: FocusSlot = { ...slot, order: focus.nextOrder };
    focus.nextOrder += 1;
    focus.slots.push(full);
    changed = true;
    return full;
  };

  /* ---------- 1. 青岳药缺口：每年二月开，五月前补足或到期 ---------- */
  const gapId = `${FOCUS_REGION}_herb_gap:${year}`;
  if (
    month === SUPPLY_OPEN_MONTH &&
    npcs.length >= 2 &&
    !focus.slots.some((slot) => slot.id === gapId)
  ) {
    const buyer = npcs.includes('yaochenzi') ? 'yaochenzi' : npcs[0]!;
    const supplierPool = npcs.filter((id) => id !== buyer);
    const supplier = pickByHash(supplierPool, `supplier:${year}`);
    const buyerName = npcName(ctx.c, buyer);
    const supplierName = npcName(ctx.c, supplier);
    addSlot({
      id: gapId,
      kind: 'supply_gap',
      region: FOCUS_REGION,
      place: 'yaowang_gate',
      title: '青岳缺药',
      desc: `${buyerName}的丹房缺了${SUPPLY_GAP_NEED}份药材，${supplierName}应下供货。`,
      need: SUPPLY_GAP_NEED,
      have: 0,
      deadlineYear: year,
      deadlineMonth: SUPPLY_DEADLINE_MONTH,
      status: 'open',
      buyer,
      supplier,
      createdTurn: turn,
    });
  }

  /* ---------- 2. 推进 open 缺口：每月补 2 份，满额即成交 ---------- */
  for (const slot of focus.slots) {
    if (slot.kind !== 'supply_gap' || !isOpen(slot)) continue;
    const isCreatedMonth = slot.createdTurn === turn;
    if (isCreatedMonth) continue;
    if (beforeOrAt(slot, year, month)) {
      const nextHave = Math.min(slot.need, slot.have + SUPPLY_PER_MONTH);
      if (nextHave !== slot.have) {
        slot.have = nextHave;
        changed = true;
      }
      if (slot.have >= slot.need) {
        slot.status = 'filled';
        slot.closedTurn = turn;
        changed = true;
        // C2：缺口满额收束时，将挂起的照应转为可用（active）。
        const view = gameView(ctx.s);
        const flags = rec(view.flags);
        if (Array.isArray(flags.supplyFavors)) {
          flags.supplyFavors = flags.supplyFavors.map((raw) => {
            const fav = rec(raw);
            if (fav.slotId === slot.id && fav.status === 'pending') {
              return { ...fav, status: 'active' };
            }
            return raw;
          });
          view.flags = flags;
        }
        const buyerName = npcName(ctx.c, slot.buyer);
        const supplierName = npcName(ctx.c, slot.supplier);
        const playerContributed = Math.max(
          0,
          Math.min(slot.have, num(rec(slot.playerOrder).contributed)),
        );
        const npcContributed = Math.max(0, slot.have - playerContributed);
        const summary =
          playerContributed <= 0
            ? `${slot.title}：${supplierName}把${slot.need}份药材送到${buyerName}手上，药价回落。`
            : npcContributed <= 0
              ? `${slot.title}：你交了${playerContributed}份，${slot.need}份药材已送到${buyerName}手上，药价回落。`
              : `${slot.title}：你交了${playerContributed}份，${supplierName}补齐${npcContributed}份，${slot.need}份药材已送到${buyerName}手上，药价回落。`;
        const actorIds = [slot.buyer ?? '', slot.supplier ?? ''].filter(Boolean);
        if (playerContributed > 0) actorIds.push('self');
        appendLedger(ctx, {
          id: `ledger:${slot.id}:filled`,
          kind: 'supply_filled',
          region: slot.region,
          place: slot.place,
          actorIds,
          summary,
          data: {
            slotId: slot.id,
            need: slot.need,
            have: slot.have,
            playerContributed,
            npcContributed,
          },
        });
      }
    }
    // 到期仍未补足：过期收束（不等到下月，避免 open 槽位悬空）。
    if (isOpen(slot) && year === slot.deadlineYear && month >= slot.deadlineMonth) {
      slot.status = 'expired';
      slot.closedTurn = turn;
      changed = true;
      // C2：缺口未成，对已挂起的请托一次性补付放弃的报酬。
      const view = gameView(ctx.s);
      const flags = rec(view.flags);
      if (Array.isArray(flags.supplyFavors)) {
        let refunded = 0;
        flags.supplyFavors = flags.supplyFavors.map((raw) => {
          const fav = rec(raw);
          if (fav.slotId === slot.id && fav.status === 'pending') {
            refunded += num(fav.waivedReward);
            return { ...fav, status: 'refunded' };
          }
          return raw;
        });
        if (refunded > 0) {
          view.stones = num(view.stones) + refunded;
          ctx.emit({
            type: 'log',
            cat: 'trade',
            cls: 'good',
            text: `「${slot.title}」未成，照应作罢，补付先前放弃的报酬 ${refunded} 灵石。`,
          });
        }
        view.flags = flags;
      }
      const playerContributed = Math.max(
        0,
        Math.min(slot.have, num(rec(slot.playerOrder).contributed)),
      );
      const npcContributed = Math.max(0, slot.have - playerContributed);
      const supplierName = npcName(ctx.c, slot.supplier);
      const gap = Math.max(0, slot.need - slot.have);
      const summary =
        playerContributed > 0
          ? `${slot.title}：${npcName(ctx.c, slot.buyer)}没等到足量药材，缺口仍差${gap}份；你交了${playerContributed}份${npcContributed > 0 ? `，${supplierName}补了${npcContributed}份` : ''}。`
          : `${slot.title}：${npcName(ctx.c, slot.buyer)}没等到足量药材，缺口仍差${gap}份。`;
      appendLedger(ctx, {
        id: `ledger:${slot.id}:expired`,
        kind: 'supply_expired',
        region: slot.region,
        place: slot.place,
        actorIds: slot.buyer ? [slot.buyer] : [],
        summary,
        data: {
          slotId: slot.id,
          need: slot.need,
          have: slot.have,
          playerContributed,
          npcContributed,
        },
      });
    }
  }

  /* ---------- 2b. 清理照应（C2：无人可赴一次补结；自身超期失效不补付） ---------- */
  {
    const view = gameView(ctx.s);
    const flags = rec(view.flags);
    if (Array.isArray(flags.supplyFavors)) {
      const npcsView = rec(view.npcs);
      let expiredCount = 0;
      let goneRefund = 0;
      const goneNames: string[] = [];
      flags.supplyFavors = flags.supplyFavors.map((raw) => {
        const fav = rec(raw);
        if (fav.status !== 'active') return raw;
        const buyer = String(fav.buyer ?? '');
        const npc = rec(npcsView[buyer]);
        const gone = npc.alive === false || rec(npc.life).state === 'fallen';
        if (gone) {
          goneRefund += num(fav.waivedReward);
          const name = npcName(ctx.c, buyer);
          if (name && !goneNames.includes(name)) goneNames.push(name);
          return { ...fav, status: 'refunded', refundReason: 'buyer_gone' };
        }
        if (turn > num(fav.expiresTurn)) {
          expiredCount += 1;
          return { ...fav, status: 'expired' };
        }
        return raw;
      });
      if (goneRefund > 0) {
        view.stones = num(view.stones) + goneRefund;
        ctx.emit({
          type: 'log',
          cat: 'trade',
          cls: 'good',
          text: `照应无人可赴：${goneNames.join('、') || '买家'}已不在，按先前放弃的报酬一次补结 ${goneRefund} 灵石。`,
        });
      }
      if (goneRefund > 0 || expiredCount > 0) {
        view.flags = flags;
        changed = true;
      }
    }
  }

  /* ---------- 3. 宗门大比：五月列备战名单，六月自行结算 ---------- */
  const meetId = `${FOCUS_REGION}_sect_meet:${year}`;
  if (month === MEET_ROSTER_MONTH && !focus.slots.some((slot) => slot.id === meetId)) {
    const roster = npcs.filter((id) => id.length > 0);
    addSlot({
      id: meetId,
      kind: 'sect_meet',
      region: FOCUS_REGION,
      place: 'qingyun_sect',
      title: '宗门大比',
      desc:
        roster.length >= 2
          ? `六月宗门大比，${roster.map((id) => npcName(ctx.c, id)).join('、')}等人列入备战名单。`
          : '今年报名的人不足，大比规模缩减。',
      need: roster.length,
      have: 0,
      deadlineYear: year,
      deadlineMonth: MEET_RESOLVE_MONTH,
      status: 'open',
      roster,
      createdTurn: turn,
    });
  }
  for (const slot of focus.slots) {
    if (slot.kind !== 'sect_meet' || !isOpen(slot)) continue;
    if (slot.createdTurn === turn) continue;
    if (year !== slot.deadlineYear || month < slot.deadlineMonth) continue;
    const roster = slot.roster ?? [];
    if (roster.length >= 2) {
      const champion = pickByHash(roster, `champion:${slot.deadlineYear}`);
      slot.champion = champion;
      slot.have = roster.length;
      slot.status = 'resolved';
      slot.closedTurn = turn;
      changed = true;
      appendLedger(ctx, {
        id: `ledger:${slot.id}:resolved`,
        kind: 'sect_meet',
        region: slot.region,
        place: slot.place,
        actorIds: champion ? [champion] : [],
        summary: `${slot.title}：${npcName(ctx.c, champion)}夺魁，${roster.length} 人参赛。`,
        data: { slotId: slot.id, champion, roster },
      });
    } else {
      slot.status = 'shrunk';
      slot.closedTurn = turn;
      changed = true;
      appendLedger(ctx, {
        id: `ledger:${slot.id}:shrunk`,
        kind: 'sect_meet_shrunk',
        region: slot.region,
        place: slot.place,
        summary: `${slot.title}：参赛者不足，今年缩减规模。`,
        data: { slotId: slot.id, roster },
      });
    }
  }

  /* ---------- 3b. 北原断剑：四月现世，十月无人接则守剑人收剑归冢 ---------- */
  const swordId = `${SWORD_REGION}_sword_legacy:${year}`;
  if (month === SWORD_OPEN_MONTH && !focus.slots.some((slot) => slot.id === swordId)) {
    const keepers = regionNpcs(ctx.c, SWORD_REGION);
    if (keepers.length) {
      const holder = keepers.includes('jianzhongshou') ? 'jianzhongshou' : keepers[0]!;
      addSlot({
        id: swordId,
        kind: 'sword_legacy',
        region: SWORD_REGION,
        place: 'jianzhong_gate',
        title: '北原断剑',
        desc: `剑冢的剑丘又松了土，${npcName(ctx.c, holder)}守着一截断锋，等一个肯接它的人。`,
        need: 1,
        have: 0,
        deadlineYear: year,
        deadlineMonth: SWORD_DEADLINE_MONTH,
        status: 'open',
        holder,
        createdTurn: turn,
      });
    }
  }
  for (const slot of focus.slots) {
    if (slot.kind !== 'sword_legacy' || !isOpen(slot)) continue;
    if (slot.createdTurn === turn) continue;
    if (year !== slot.deadlineYear || month < slot.deadlineMonth) continue;
    slot.status = 'resolved';
    slot.outcome = 'offline';
    slot.have = slot.need;
    slot.filler = slot.holder;
    slot.closedTurn = turn;
    changed = true;
    appendLedger(ctx, {
      id: `ledger:${slot.id}:offline`,
      kind: 'sword_legacy',
      region: slot.region,
      place: slot.place,
      actorIds: slot.holder ? [slot.holder] : [],
      summary: `${slot.title}：无人接剑，${npcName(ctx.c, slot.holder)}把断锋重新埋回剑丘，剑冢重归寂静。`,
      data: { slotId: slot.id, outcome: 'offline' },
    });
  }

  /* ---------- 3c. 归墟水患：六月起水，每月乡人垒堤一道，十月前平息 ---------- */
  const floodId = `${FLOOD_REGION}_flood:${year}`;
  if (month === FLOOD_OPEN_MONTH && !focus.slots.some((slot) => slot.id === floodId)) {
    const locals = regionNpcs(ctx.c, FLOOD_REGION);
    if (locals.length) {
      const holder = locals.includes('guixubaidu') ? 'guixubaidu' : locals[0]!;
      addSlot({
        id: floodId,
        kind: 'flood',
        region: FLOOD_REGION,
        place: 'guixu_gate',
        title: '归墟水患',
        desc: `${npcName(ctx.c, holder)}托人带话：归墟水眼涨了三尺，沙路被淹，要垒起${FLOOD_NEED}道沙堤才堵得住。`,
        need: FLOOD_NEED,
        have: 0,
        deadlineYear: year,
        deadlineMonth: FLOOD_DEADLINE_MONTH,
        status: 'open',
        holder,
        createdTurn: turn,
      });
    }
  }
  for (const slot of focus.slots) {
    if (slot.kind !== 'flood' || !isOpen(slot)) continue;
    if (slot.createdTurn === turn) continue;
    if (beforeOrAt(slot, year, month)) {
      const nextHave = Math.min(slot.need, slot.have + FLOOD_PER_MONTH);
      if (nextHave !== slot.have) {
        slot.have = nextHave;
        changed = true;
      }
      if (slot.have >= slot.need) {
        slot.status = 'resolved';
        slot.outcome = 'offline';
        slot.filler = slot.holder;
        slot.closedTurn = turn;
        changed = true;
        appendLedger(ctx, {
          id: `ledger:${slot.id}:relieved`,
          kind: 'flood_relieved',
          region: slot.region,
          place: slot.place,
          actorIds: slot.holder ? [slot.holder] : [],
          summary: `${slot.title}：${npcName(ctx.c, slot.holder)}带着人垒起三道沙堤，水眼回落，沙路重新露了出来。`,
          data: { slotId: slot.id, have: slot.have, need: slot.need, outcome: 'offline' },
        });
        continue;
      }
    }
    if (isOpen(slot) && year === slot.deadlineYear && month >= slot.deadlineMonth) {
      slot.status = 'expired';
      slot.closedTurn = turn;
      changed = true;
      appendLedger(ctx, {
        id: `ledger:${slot.id}:expired`,
        kind: 'flood_expired',
        region: slot.region,
        place: slot.place,
        actorIds: slot.holder ? [slot.holder] : [],
        summary: `${slot.title}：水势漫过沙堤，${npcName(ctx.c, slot.holder)}带着人退到了高处。`,
        data: { slotId: slot.id, have: slot.have, need: slot.need },
      });
    }
  }

  /* ---------- 4. 清理过旧已收束槽位（摘要已进因果簿，槽位只留近期） ---------- */
  const floorYear = year - CLOSED_SLOT_TTL_YEARS;
  const kept = focus.slots.filter((slot) => isOpen(slot) || slot.deadlineYear >= floorYear);
  if (kept.length !== focus.slots.length) {
    focus.slots = kept;
    changed = true;
  }

  if (changed) writeFocusState(ctx, focus);
}

/** 只读：当前焦点槽位（含 open 与近期已收束）。 */
export function worldFocusView(view: Record<string, unknown>): {
  slots: FocusSlot[];
  markers: FocusMarker[];
  open: FocusSlot[];
} {
  const focus = readFocus(view);
  const slots = [...focus.slots].sort(
    (a, b) =>
      a.deadlineYear - b.deadlineYear || a.deadlineMonth - b.deadlineMonth || a.order - b.order,
  );
  const open = slots.filter(isOpen);
  const markers: FocusMarker[] = open.map((slot) => ({
    region: slot.region,
    place: slot.place,
    kind: slot.kind,
    status: slot.status,
    title: slot.title,
    note:
      slot.kind === 'supply_gap'
        ? `缺药 ${Math.max(0, slot.need - slot.have)}/${slot.need} · ${slot.deadlineMonth}月截止`
        : slot.kind === 'sect_meet'
          ? `备战 ${slot.roster?.length ?? 0} 人 · ${slot.deadlineMonth}月开赛`
          : slot.kind === 'sword_legacy'
            ? `断剑待主 · ${slot.deadlineMonth}月前可接`
            : `水患 ${slot.have}/${slot.need} · ${slot.deadlineMonth}月前可援`,
  }));
  return { slots, markers, open };
}

/** 测试/诊断用：某地区最近的焦点槽位。 */
export function focusSlotsOfRegion(view: Record<string, unknown>, region: string): FocusSlot[] {
  return readFocus(view).slots.filter((slot) => slot.region === region);
}
