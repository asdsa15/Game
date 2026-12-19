import type { CmdCtx } from '../engine/ctx.ts';
import { rec, set, v } from './base.ts';
import { appendLedger } from './world-ledger.ts';

/**
 * NPC 自主生命线（Feat-5 · 方向四）。
 *
 * 不按月抽随机数、不写新域键：状态由「NPC id + 半年周期」确定性推演，
 * 因此在任意存档、任意端上读到的是同一个世界；只有玩家主动「探听近况」时
 * 才把观察结果落到 `npcs[id].life`（复用既有 npc 记录，不改存档契约）。
 * 这样黄金样本的 RNG 序列与 stateHash 都不会因月度结算被改写。
 */

export type NpcLifeState = 'secluded' | 'traveling' | 'settled' | 'fallen';

export interface NpcLifeRow {
  id: NpcLifeState;
  label: string;
  tone: string;
  note: string;
  desc: string;
}

export interface NpcLifeView extends NpcLifeRow {
  npcId: string;
  state: NpcLifeState;
  name: string;
  role: string;
  alive: boolean;
  since: number;
  months: number;
}

const CYCLE_MONTHS = 6;
const FALLBACK: NpcLifeRow = {
  id: 'settled',
  label: '坐镇',
  tone: 'gold',
  note: '{name}仍在{role}的位置上，灯火如常。',
  desc: '故人安坐原位，诸事如常。',
};

function hash32(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function npcLifeRowsOf(content: Readonly<Record<string, unknown>>): NpcLifeRow[] {
  return Array.isArray(content.NPC_LIFE) ? (content.NPC_LIFE as NpcLifeRow[]) : [];
}

/** 半年一推演：闭关 / 远游 / 坐镇；每个 NPC 有固定的坐化周期，过此周期永久坐化。 */
export function npcLifeStateOf(npcId: string, turn: number): NpcLifeState {
  const cycle = Math.floor(Math.max(0, turn) / CYCLE_MONTHS);
  const fallCycle = 3 + (hash32(`${npcId}|fall`) % 30);
  if (cycle >= fallCycle) return 'fallen';
  const roll = hash32(`${npcId}|${cycle}`) % 100;
  if (roll < 14) return 'secluded';
  if (roll < 30) return 'traveling';
  return 'settled';
}

interface NpcIdentity {
  name: string;
  role: string;
}

function identityOf(
  content: Readonly<Record<string, unknown>>,
  npcId: string,
  saved: Record<string, unknown>,
): NpcIdentity {
  const pools = [content.NPC_POOL, content.NPC_EXT];
  for (const pool of pools) {
    if (!Array.isArray(pool)) continue;
    const row = (pool as Record<string, unknown>[]).find((item) => item.id === npcId);
    if (row) {
      return {
        name: String(saved.name ?? row.name ?? npcId),
        role: String(row.role ?? saved.role ?? '故人'),
      };
    }
  }
  return {
    name: String(saved.name ?? npcId),
    role: String(saved.role ?? '故人'),
  };
}

function renderNote(template: string, identity: NpcIdentity): string {
  return template.replaceAll('{name}', identity.name).replaceAll('{role}', identity.role);
}

/**
 * 单个 NPC 的当前生命状态。已记录为坐化者永久坐化；
 * 其余状态每半年推演一次，但只有玩家探听时才落盘。
 */
export function npcLifeViewOf(
  content: Readonly<Record<string, unknown>>,
  npcId: string,
  turn: number,
  saved: Record<string, unknown> = {},
): NpcLifeView {
  const identity = identityOf(content, npcId, saved);
  const persisted = rec(saved.life);
  const dead = saved.alive === false || persisted.state === 'fallen';
  const cycle = Math.floor(Math.max(0, turn) / CYCLE_MONTHS);
  const state: NpcLifeState = dead ? 'fallen' : npcLifeStateOf(npcId, turn);
  const row = npcLifeRowsOf(content).find((item) => item.id === state) ?? FALLBACK;
  return {
    ...row,
    id: state,
    npcId,
    state,
    name: identity.name,
    role: identity.role,
    note: renderNote(row.note, identity),
    alive: state !== 'fallen',
    since: cycle * CYCLE_MONTHS,
    months: Math.max(1, Math.max(0, turn) - cycle * CYCLE_MONTHS + 1),
  };
}

/** 探听近况：把推演结果落盘；坐化者标记 alive=false。 */
export function syncNpcLives(ctx: CmdCtx): { changed: number; notes: string[] } {
  const view = v(ctx);
  const npcs = rec(view.npcs);
  const turn = Math.max(0, ctx.s.meta.turn);
  const notes: string[] = [];
  let changed = 0;
  for (const [id, value] of Object.entries(npcs)) {
    const npc = rec(value);
    if (npc.met !== true || npc.alive === false) continue;
    const life = npcLifeViewOf(ctx.c, id, turn, npc);
    const previous = String(rec(npc.life).state ?? '');
    if (previous === life.state) continue;
    npc.life = { state: life.state, at: turn };
    if (life.state === 'fallen') npc.alive = false;
    npcs[id] = npc;
    changed += 1;
    notes.push(life.note);
  }
  if (changed > 0) set(ctx, 'npcs', npcs);
  return { changed, notes };
}

/** 月结口径留空：生命线按月推演，但不写状态、不消耗 RNG（避免黄金漂移）。 */
export function npcLifeOf(ctx: CmdCtx, npcId: string): NpcLifeView {
  return npcLifeViewOf(ctx.c, npcId, Math.max(0, ctx.s.meta.turn), rec(rec(v(ctx).npcs)[npcId]));
}

/**
 * 年结：把背景层「这一年新坐化」的已结识人物写进世界因果簿（C1 / M2）。
 * 只记事实，不擅自把 `alive` 改成 false（那仍由玩家「探听近况」确认，见 syncNpcLives）；
 * 黄金对照（contentDraw:false）不写。
 */
export function settleNpcLedgerYear(ctx: CmdCtx): void {
  if (ctx.contentDraw === false) return;
  const meta = ctx.s.meta;
  if (meta.month !== 12) return;
  const turn = Math.max(0, meta.turn);
  const npcs = rec(v(ctx).npcs);
  for (const [id, value] of Object.entries(npcs)) {
    const npc = rec(value);
    if (npc.met !== true || npc.alive === false) continue;
    const before = npcLifeStateOf(id, Math.max(0, turn - 12));
    const now = npcLifeStateOf(id, turn);
    if (before === now || now !== 'fallen') continue;
    const life = npcLifeViewOf(ctx.c, id, turn, npc);
    const ext = (Array.isArray(ctx.c.NPC_EXT) ? ctx.c.NPC_EXT : []).find(
      (row) => rec(row).id === id,
    );
    const region = ext ? String(rec(ext).region ?? '') : '';
    appendLedger(ctx, {
      id: `ledger:npc_fallen:${id}:${meta.year}`,
      kind: 'npc_fallen',
      ...(region ? { region } : {}),
      actorIds: [id],
      summary: `${life.name}坐化了，${life.role}的位置空了出来。`,
      data: { npcId: id, role: life.role },
    });
  }
}

/** 交互前守卫：坐化者不可见，闭关者不见外客。 */
export function npcLifeBlockReason(ctx: CmdCtx, npcId: string): string | null {
  const life = npcLifeOf(ctx, npcId);
  if (life.state === 'fallen') return `${life.name}已经不在了`;
  if (life.state === 'secluded') return `${life.name}闭门谢客，改月再来`;
  return null;
}
