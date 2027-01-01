import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, num, rec } from './base.ts';
import {
  createEscortState,
  stepEscort,
  type EscortAction,
  type EscortState,
  type EscortStatus,
} from './escort.ts';
import { appendLedger } from './world-ledger.ts';
import { advance, notice } from './world.ts';

/**
 * C3 · 真实护运委托（大改版 §9.2：先做护运演武，再引入一笔真实护运）。
 *
 * 与 `views/play/EscortPracticeCard.vue` 的只读沙盒不同，这里是有真实成本的委托：
 *   · 接单实扣两株补气草（不推进时间、不发灵石）；
 *   · 后续每次决定以 `rules/escort.ts` 纯规则推进一次威胁，花一旬；
 *   · 按真实结果扣气血、发/不发酬劳与好感，并写不可变因果簿；
 *   · 状态落既有 `flags.escortOrder`，不改存档信封与 GameEvent；零 RNG。
 */

export const ESCORT_ORDER_ID = 'qingyue_escort:1';
export const ESCORT_MATERIAL = 'buqiCao';
export const ESCORT_CARGO = 2;
export const ESCORT_REWARD = 120;
export const ESCORT_BUYER = 'yaochenzi';
export const ESCORT_REGION = 'qingyue';
export const ESCORT_PLACE = 'yaowang_gate';

export interface EscortOrderRecord {
  status: 'ongoing' | 'settled';
  run: EscortState;
  initialHp: number;
  createdTurn: number;
  outcome?: EscortStatus;
}

export interface EscortChoice {
  action: EscortAction;
  label: string;
  hint: string;
  disabledReason?: string;
}

export interface EscortOrderCard {
  id: string;
  title: string;
  buyer: string;
  buyerName: string;
  cargo: number;
  reward: number;
  status: 'available' | 'ongoing' | 'settled';
  statusLabel: string;
  acceptReason: string;
  canAccept: boolean;
  run: EscortState | null;
  nextThreatLabel: string;
  choices: EscortChoice[];
  outcome: EscortStatus | '';
  summary: string;
}

function npcNameOf(content: Readonly<Record<string, unknown>>, id: string): string {
  for (const pool of [content.NPC_POOL, content.NPC_EXT]) {
    const row = arr(pool)
      .map(rec)
      .find((item) => item.id === id);
    if (row) return String(row.name ?? id);
  }
  return id;
}

export function escortOrderRecordOf(view: Record<string, unknown>): EscortOrderRecord | null {
  const raw = rec(view.flags).escortOrder;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = rec(raw);
  const run = rec(row.run);
  if (!Array.isArray(run.threats) || !Array.isArray(run.history)) return null;
  const status = row.status === 'ongoing' || row.status === 'settled' ? row.status : 'settled';
  const state: EscortState = {
    initialCargo: num(run.initialCargo),
    cargo: num(run.cargo),
    lost: num(run.lost),
    durability: num(run.durability, 2),
    wardLayers: num(run.wardLayers),
    playerHp: num(run.playerHp),
    safeAt: num(run.safeAt),
    clock: num(run.clock),
    threats: arr(run.threats).map((item) => {
      const t = rec(item);
      return { at: num(t.at), damage: num(t.damage), label: String(t.label ?? '') };
    }),
    threatIndex: num(run.threatIndex),
    status: String(run.status ?? 'ongoing') as EscortStatus,
    history: arr(run.history).map((item) => {
      const h = rec(item);
      return {
        at: num(h.at),
        action: String(h.action ?? 'wait') as EscortAction,
        note: String(h.note ?? ''),
      };
    }),
  };
  return {
    status,
    run: state,
    initialHp: num(row.initialHp),
    createdTurn: num(row.createdTurn),
    ...(row.outcome ? { outcome: String(row.outcome) as EscortStatus } : {}),
  };
}

function writeRecord(view: Record<string, unknown>, record: EscortOrderRecord | null): void {
  const flags = rec(view.flags);
  if (record) flags.escortOrder = record;
  else delete flags.escortOrder;
  view.flags = flags;
}

function threatSchedule() {
  return [
    { at: 10, damage: 12, label: '山道轻袭' },
    { at: 20, damage: 30, label: '峡口重袭' },
  ];
}

function createRun(playerHp: number): EscortState {
  return createEscortState({
    cargo: ESCORT_CARGO,
    durability: 2,
    wardLayers: 1,
    playerHp,
    safeAt: 24,
    threats: threatSchedule(),
  });
}

function acceptReasonOf(view: Record<string, unknown>, record: EscortOrderRecord | null): string {
  if (record?.status === 'ongoing') return '这笔护运还在途中';
  if (record?.status === 'settled') return '这笔护运已结案';
  const bag = rec(view.bagMat);
  if (num(bag[ESCORT_MATERIAL]) < ESCORT_CARGO) return `需补气草 ${ESCORT_CARGO}`;
  if (num(view.hp) <= 1) return '气血过弱，不宜护运';
  return '';
}

/** 坊市告示板只读视图：真实护运委托的状态、下一步威胁与三项决定。 */
export function escortOrderView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>> = {},
): EscortOrderCard {
  const record = escortOrderRecordOf(view);
  const buyerName = npcNameOf(content, ESCORT_BUYER);
  const acceptReason = acceptReasonOf(view, record);
  const run = record?.status === 'ongoing' ? record.run : null;
  const threat = run && run.status === 'ongoing' ? run.threats[run.threatIndex] : null;
  const status = !record ? 'available' : record.status === 'ongoing' ? 'ongoing' : 'settled';
  const outcome = record?.outcome ?? '';
  const statusLabel =
    status === 'available'
      ? '可接单'
      : status === 'ongoing'
        ? `途中 · 货 ${run?.cargo ?? 0}/${run?.initialCargo ?? ESCORT_CARGO}`
        : outcome === 'arrived_full'
          ? '完满抵达'
          : outcome === 'arrived_partial'
            ? '部分抵达'
            : outcome === 'dead'
              ? '力竭未达'
              : '货失未达';
  const hp = num(view.hp);
  const choices: EscortChoice[] = run
    ? [
        {
          action: 'ward',
          label: '启用护印',
          hint:
            run.wardLayers >= 1
              ? `挡下「${threat?.label ?? ''}」，保住药箱`
              : '护印已尽，启用将舍去一半药材',
        },
        {
          action: 'bodyguard',
          label: '替箱承击',
          hint: `自承 ${threat?.damage ?? 0} 点伤害，护住药材`,
          ...(threat && threat.damage >= hp
            ? { disabledReason: '气血不足，替挡恐有性命之忧' }
            : {}),
        },
        {
          action: 'wait',
          label: '舍货避锋',
          hint: '放弃保护，损失一半在途药材',
        },
      ]
    : [];
  const summary =
    status === 'available'
      ? `送 ${ESCORT_CARGO} 株补气草至${buyerName}处，酬 ${ESCORT_REWARD} 石；接单先扣药材，途中可启用护印、替箱承击或舍货。`
      : status === 'ongoing'
        ? `第 ${run?.clock ?? 0}/${run?.safeAt ?? 24} 拍 · 气血 ${run?.playerHp ?? 0} · 货 ${run?.cargo ?? 0}/${run?.initialCargo ?? ESCORT_CARGO}${threat ? ` · 下一险「${threat.label}」` : ''}`
        : '本笔护运已结案，因果簿留有记录。';
  return {
    id: ESCORT_ORDER_ID,
    title: '青岳护运',
    buyer: ESCORT_BUYER,
    buyerName,
    cargo: ESCORT_CARGO,
    reward: ESCORT_REWARD,
    status,
    statusLabel,
    acceptReason,
    canAccept: !acceptReason,
    run,
    nextThreatLabel: threat?.label ?? '',
    choices,
    outcome,
    summary,
  };
}

function logOf(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'trade' });
}

/** 接单：实扣补气草，建立真实护运状态；不推进时间、不发报酬。 */
export function acceptEscortOrder(ctx: CmdCtx): boolean {
  const view = gameView(ctx.s);
  const record = escortOrderRecordOf(view);
  const reason = acceptReasonOf(view, record);
  if (reason) {
    notice(ctx, reason);
    return false;
  }
  const bag = rec(view.bagMat);
  bag[ESCORT_MATERIAL] = num(bag[ESCORT_MATERIAL]) - ESCORT_CARGO;
  view.bagMat = bag;
  const hp = num(view.hp);
  writeRecord(view, {
    status: 'ongoing',
    run: createRun(hp),
    initialHp: hp,
    createdTurn: ctx.s.meta.turn,
  });
  const buyerName = npcNameOf(ctx.c, ESCORT_BUYER);
  logOf(
    ctx,
    `你接下「青岳护运」，携${ESCORT_CARGO}株补气草送往${buyerName}处，酬 ${ESCORT_REWARD} 石。`,
  );
  return true;
}

/** 按纯规则推进一步并结算；结算只发生一次，后续重复调用直接拒绝。 */
export function actEscortOrder(ctx: CmdCtx, action: EscortAction): boolean {
  const view = gameView(ctx.s);
  const record = escortOrderRecordOf(view);
  if (!record || record.status !== 'ongoing') {
    notice(ctx, '没有在途的护运');
    return false;
  }
  if (!['ward', 'bodyguard', 'wait'].includes(action)) {
    notice(ctx, '未知护运决定');
    return false;
  }
  const next = stepEscort(record.run, action);
  const last = next.history[next.history.length - 1];
  if (last) logOf(ctx, last.note, '');
  if (next.status === 'ongoing') {
    writeRecord(view, { ...record, run: next });
    advance(ctx, 1);
    return true;
  }

  // 一次性结算：先落 settled，再写真实后果。
  writeRecord(view, { ...record, status: 'settled', outcome: next.status });
  const hpLoss = Math.max(0, record.initialHp - next.playerHp);
  const currentHp = num(view.hp);
  view.hp = Math.max(1, currentHp - hpLoss);

  const reward =
    next.status === 'arrived_full'
      ? ESCORT_REWARD
      : next.status === 'arrived_partial'
        ? Math.round((ESCORT_REWARD * next.cargo) / Math.max(1, next.initialCargo))
        : 0;
  if (reward > 0) {
    view.stones = num(view.stones) + reward;
    const npcs = rec(view.npcs);
    const npc = rec(npcs[ESCORT_BUYER]);
    npc.fav = Math.max(0, Math.min(120, num(npc.fav) + (next.status === 'arrived_full' ? 6 : 3)));
    npcs[ESCORT_BUYER] = npc;
    view.npcs = npcs;
  }
  const buyerName = npcNameOf(ctx.c, ESCORT_BUYER);
  const outcomeText =
    next.status === 'arrived_full'
      ? `药箱完好送达${buyerName}手上，得 ${reward} 灵石。`
      : next.status === 'arrived_partial'
        ? `药箱仅余 ${next.cargo} 份送达${buyerName}手上，得 ${reward} 灵石；途中失 ${next.lost} 份。`
        : next.status === 'dead'
          ? '替箱承击力竭，护运未达，药材尽失且无酬。'
          : '药箱尽失，护运未达，无酬。';
  logOf(ctx, `青岳护运结案：${outcomeText}`, reward > 0 ? 'good' : 'danger');
  appendLedger(ctx, {
    id: `ledger:escort:${ESCORT_ORDER_ID}:${ctx.s.meta.turn}`,
    kind: 'escort_settled',
    region: ESCORT_REGION,
    place: ESCORT_PLACE,
    actorIds: ['self', ESCORT_BUYER],
    summary: `青岳护运：${outcomeText}`,
    data: {
      outcome: next.status,
      cargo: next.cargo,
      lost: next.lost,
      hpLoss,
      reward,
    },
  });
  advance(ctx, 1);
  return true;
}
