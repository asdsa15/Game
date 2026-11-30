import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { requireDaotrace, type DaotraceState } from '../state/daotrace.ts';
import { XUN_PER_MONTH } from '../state/types.ts';
import { num } from './cultivate.ts';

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
