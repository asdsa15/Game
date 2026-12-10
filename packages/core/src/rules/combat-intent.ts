import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState, IntentState } from '../state/combat.ts';
import { arr, n, rec } from './base.ts';

export const INTENT_BURST_DELAY = 4;
export const INTERRUPT_DELAY = 2;

export function intentFromRow(
  row: Record<string, unknown>,
  at: number,
  fallback: Record<string, unknown> = { name: '攻击', type: 'attack', mul: 1 },
): IntentState {
  const source = Object.keys(row).length ? row : fallback;
  const type = String(source.type ?? 'attack');
  const name = String(source.name ?? '攻击');
  return {
    id: String(source.id ?? `${type}:${at}`),
    at,
    type,
    name,
    tell: String(source.tell ?? source.intent ?? `${name}将出`),
    interruptible: type === 'charge' ? source.interruptible !== false : !!source.interruptible,
    mul: n(source.mul, 1),
    hits: n(source.hits, 1),
    v: source.v === undefined ? undefined : n(source.v),
    effects: Array.isArray(source.effects) ? (source.effects as IntentState['effects']) : undefined,
    srcId: String(source.srcId ?? source.id ?? type),
    ...(source.targetPosition === 'near' ||
    source.targetPosition === 'mid' ||
    source.targetPosition === 'far'
      ? { targetPosition: source.targetPosition }
      : {}),
  };
}

export function burstOf(charge: IntentState): IntentState {
  return {
    id: `${charge.srcId}_burst`,
    at: charge.at + INTENT_BURST_DELAY,
    type: 'burst',
    name: `${charge.name}·释放`,
    tell: `${charge.name}劈落——重击将至！`,
    interruptible: false,
    mul: charge.mul ?? 1,
    hits: charge.hits ?? 1,
    srcId: charge.srcId,
    targetPosition: charge.targetPosition,
  };
}

function intentBudget(ctx: CmdCtx, c: CombatState, style: Record<string, unknown>): number {
  const foe = rec(c.foe);
  const configured = n(style.intentBeats, n(foe.intentBeats, 0));
  if (configured > 0) return Math.max(1, Math.min(3, Math.round(configured)));
  const elite = !!style.elite || !!style.boss || foe.elite === true || foe.boss === true;
  if (elite) return style.boss || foe.boss ? 3 : 2;
  void ctx;
  return ctx.rng.next() < 0.45 ? 2 : 1;
}

/** Generate one intent cycle from structured style rows; RNG is supplied by the command context. */
export function scheduleIntentCycle(ctx: CmdCtx, c: CombatState, startAt: number): IntentState[] {
  const foe = rec(c.foe) as unknown as FoeState;
  const styles = arr(ctx.c.FOE_STYLES).map(rec);
  const style = styles.find((row) => row.id === foe.style) ?? styles[0] ?? {};
  const actions = arr(style.actions).map(rec);
  if (!actions.length)
    return [intentFromRow({}, startAt, { name: '攻击', type: 'attack', mul: 1 })];
  const cooldowns: Record<string, number> = Object.fromEntries(
    Object.entries(rec(c.cooldowns)).map(([key, value]) => [key, n(value)]),
  );
  const low = foe.hp <= foe.hpMax * 0.35;
  const queue: IntentState[] = [];
  let cursor = startAt;
  const budget = intentBudget(ctx, c, style);
  for (let index = 0; index < budget; index++) {
    const usable = actions.filter((action) => {
      if (action.type === 'flee' && !low) return false;
      if (action.cond === 'lowHp' && !low) return false;
      return n(cooldowns[`foe:${String(action.id)}`]) <= cursor;
    });
    const pool = usable.length ? usable : actions.filter((action) => action.type === 'attack');
    const fallback = pool[0] ?? actions[0] ?? {};
    const weight = (action: Record<string, unknown>): number =>
      n(action.weight, 1) * (action.cond === 'lowHp' && low ? 2 : 1);
    let roll = ctx.rng.next() * pool.reduce((sum, action) => sum + weight(action), 0);
    let chosen = fallback;
    for (const action of pool) {
      roll -= weight(action);
      if (roll <= 0) {
        chosen = action;
        break;
      }
    }
    const intent = intentFromRow(chosen, cursor, { name: '攻击', type: 'attack', mul: 1 });
    if (!intent.targetPosition) {
      if (intent.type === 'charge' || intent.type === 'counter' || intent.type === 'guard')
        intent.targetPosition = 'near';
      else if (intent.type === 'gather') intent.targetPosition = 'far';
    }
    queue.push(intent);
    if (chosen.cd) cooldowns[`foe:${String(chosen.id)}`] = cursor + n(chosen.cd) * 10;
    cursor += 10;
    if (intent.type === 'charge') {
      const burst = burstOf(intent);
      queue.push(burst);
      cursor = burst.at + 10;
    }
  }
  c.cooldowns = cooldowns;
  return queue.sort((a, b) => a.at - b.at);
}

export function intentQueue(c: CombatState): IntentState[] {
  return arr(c.intentQueue) as IntentState[];
}

export function nextIntent(c: CombatState): IntentState | null {
  return intentQueue(c)[0] ?? null;
}

export function syncFoeNextAt(c: CombatState): void {
  c.foeNextAt = nextIntent(c)?.at ?? null;
}

export function takeIntent(c: CombatState): IntentState | null {
  const queue = intentQueue(c);
  const intent = queue.shift() ?? null;
  c.intentQueue = queue;
  syncFoeNextAt(c);
  return intent;
}

export function ensureIntentQueue(ctx: CmdCtx, c: CombatState, leadTicks = 0): void {
  // leadTicks：雷羽「先手 +1」在战斗开局把敌方首个意图推后 1 拍（只由开局调用传入）。
  const lead = Math.max(0, Math.trunc(leadTicks));
  if (!nextIntent(c)) c.intentQueue = scheduleIntentCycle(ctx, c, n(c.clock) + 10 + lead);
  const queue = intentQueue(c);
  c.intentQueue = queue;
  syncFoeNextAt(c);
}

/** Remove a charge and its linked release, then delay the remainder by two beats. */
export function interruptCurrentIntent(ctx: CmdCtx, c: CombatState): IntentState | null {
  const current = nextIntent(c);
  if (!current || current.type !== 'charge' || !current.interruptible) return null;
  const delayedAt = current.at + INTERRUPT_DELAY;
  const rest = intentQueue(c)
    .filter(
      (intent) =>
        intent !== current && !(intent.type === 'burst' && intent.srcId === current.srcId),
    )
    .map((intent) => ({ ...intent, at: intent.at + INTERRUPT_DELAY }));
  c.intentQueue = rest;
  if (!rest.length) c.intentQueue = scheduleIntentCycle(ctx, c, delayedAt);
  syncFoeNextAt(c);
  return current;
}
