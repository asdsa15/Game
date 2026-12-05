import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import type { GameState } from '../state/types.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { daotraceOf, requireDaotrace, type DaotraceState } from '../state/daotrace.ts';
import { XUN_PER_MONTH } from '../state/types.ts';
import { num } from './base.ts';

export const DAOTRACE_SWITCH_COOLDOWN_XUN = 3;

export function currentXun(ctx: CmdCtx): number {
  return ctx.s.meta.turn * XUN_PER_MONTH + ctx.s.meta.xun;
}

export function daotraceCap(ctx: CmdCtx): number {
  const c = requireCultivate(ctx.s);
  const realms = Array.isArray(ctx.c.XIAN_REALMS)
    ? (ctx.c.XIAN_REALMS as Record<string, unknown>[])
    : [];
  const realm = realms[c.xRealm] ?? {};
  const caps =
    ctx.c.DAOTRACE_CAP && typeof ctx.c.DAOTRACE_CAP === 'object'
      ? (ctx.c.DAOTRACE_CAP as Record<string, number>)
      : {};
  const cap = num(caps[String(realm.id)], num(caps[String(c.xRealm)], 1000));
  return Math.max(100, cap);
}

export function effectiveDaotrace(ctx: CmdCtx, id: string): number {
  return Math.min(num(requireDaotrace(ctx.s).traces[id]), daotraceCap(ctx));
}

export function daotraceMultiplier(ctx: CmdCtx, id: string): number {
  const state = requireDaotrace(ctx.s);
  const share = id === state.main ? 1 : id === state.sub ? 0.6 : 0;
  if (!share) return 1;
  return 1 + Math.floor(effectiveDaotrace(ctx, id) / 100) * 0.1 * share;
}

export function gainDaotrace(
  ctx: CmdCtx,
  id: string,
  amount: number,
  limit = Number.POSITIVE_INFINITY,
): number {
  if (!id || !(amount > 0)) return 0;
  const state = requireDaotrace(ctx.s);
  const before = num(state.traces[id]);
  const gained = Math.min(amount, Math.max(0, limit - before));
  state.traces[id] = before + gained;
  ctx.s.domains.daotrace = state;
  return gained;
}

export function gainCombatDaotrace(ctx: CmdCtx, id: string, alreadyGained = 0): number {
  const amount = requireCultivate(ctx.s).xRealm >= 5 ? 2 : 1;
  return gainDaotrace(ctx, id, Math.min(amount, Math.max(0, 5 - alreadyGained)));
}

export function gainCombatDaotraceTracked(ctx: CmdCtx, combat: CombatState, id: string): number {
  const gains =
    combat.daotraceGain && typeof combat.daotraceGain === 'object'
      ? (combat.daotraceGain as Record<string, number>)
      : (combat.daotraceGain = {});
  const gained = gainCombatDaotrace(ctx, id, num(gains[id]));
  gains[id] = num(gains[id]) + gained;
  return gained;
}

export function gainCraftDaotrace(ctx: CmdCtx, id: string): number {
  return gainDaotrace(ctx, id, 5);
}

export function gainDungeonDaotrace(ctx: CmdCtx, id: string): number {
  return gainDaotrace(ctx, id, 10);
}

/** 道痕概览只读视图（前端直接读 state + content，不经 CmdCtx）。对标 getTrialInfo。 */
export function getDaotraceOverview(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): {
  mainId: string | null;
  subId: string | null;
  mainTrace: number;
  mainEffective: number;
  cap: number;
  mainMultiplier: number;
  cooldownXun: number;
} {
  const dt = daotraceOf(state);
  const cultivate = requireCultivate(state);
  const realms = Array.isArray(content.XIAN_REALMS)
    ? (content.XIAN_REALMS as Record<string, unknown>[])
    : [];
  const realm = realms[cultivate.xRealm] ?? {};
  const caps =
    content.DAOTRACE_CAP && typeof content.DAOTRACE_CAP === 'object'
      ? (content.DAOTRACE_CAP as Record<string, number>)
      : {};
  const capRaw =
    num(caps[String(realm.id)], num(caps[String(cultivate.xRealm)], 1000)) || 1000;
  const cap = Math.max(100, capRaw);
  const mainId = dt.main;
  const mainTrace = mainId ? num(dt.traces[mainId]) : 0;
  const mainEffective = Math.min(mainTrace, cap);
  const mainMultiplier = mainId
    ? 1 + Math.floor(mainEffective / 100) * 0.1
    : 1;
  // 改修冷却：需当前 turn（meta），用 turn 计算已过旬数。
  const currentTurn = num(state.meta.turn);
  const cooldown = Math.max(0, dt.mainReadyTurn - currentTurn);
  return {
    mainId,
    subId: dt.sub,
    mainTrace,
    mainEffective,
    cap,
    mainMultiplier,
    cooldownXun: cooldown,
  };
}

export function gainCultivationYearDaotrace(ctx: CmdCtx): void {
  const state = requireDaotrace(ctx.s);
  if (state.main) gainDaotrace(ctx, state.main, 2);
  if (state.sub) gainDaotrace(ctx, state.sub, 1);
}

export function setDaotraceMain(ctx: CmdCtx, id: string): void {
  setDaotrace(ctx, 'main', id);
}

export function setDaotraceSub(ctx: CmdCtx, id: string): void {
  setDaotrace(ctx, 'sub', id);
}

function setDaotrace(ctx: CmdCtx, slot: 'main' | 'sub', id: string): void {
  const state = requireDaotrace(ctx.s);
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '道脉不能为空');
  if (slot === 'main' && num(state.traces[id]) < 100)
    throw new CoreError('COMMAND_PRECONDITION', '主修道脉需累计 100 道痕');
  const readyKey = slot === 'main' ? 'mainReadyTurn' : 'subReadyTurn';
  if (currentXun(ctx) < state[readyKey])
    throw new CoreError('COMMAND_PRECONDITION', '改修道脉尚在 30 日冷却');
  const other: keyof Pick<DaotraceState, 'main' | 'sub'> = slot === 'main' ? 'sub' : 'main';
  if (state[other] === id) state[other] = null;
  state[slot] = id;
  state.mainReadyTurn = currentXun(ctx) + DAOTRACE_SWITCH_COOLDOWN_XUN;
  state.subReadyTurn = state.mainReadyTurn;
  ctx.s.domains.daotrace = state;
}
