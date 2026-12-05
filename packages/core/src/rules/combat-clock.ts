import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, IntentState } from '../state/combat.ts';
import {
  foeTurn,
  hasEffect,
  migrateCombatEffects,
  nextEffectAt,
  tickCombatEffects,
} from './combat-effects.ts';
import { burstOf, intentFromRow, nextIntent, syncFoeNextAt } from './combat-intent.ts';
import { combatPosition } from './combat-position.ts';
import { log, n, rec, vnum } from './combat-model.ts';
import { combatCaps } from './combat-caps.ts';
import { settleLose, settleWin } from './combat-effects.ts';

export const COMBAT_CLOCK_VERSION = 2;
export const INITIAL_FOE_DELAY = 10;
export const FOE_INTENT_INTERVAL = 10;
/** 连招前招与守势都允许落在 [startAt, startAt + 10] 的逻辑拍闭窗口。 */
export const COMBO_WINDOW_TICKS = FOE_INTENT_INTERVAL;
export const GUARD_WINDOW_TICKS = FOE_INTENT_INTERVAL;
/** 同种丹药两次服用至少间隔 10 拍；到达第 10 拍即可再次使用。 */
export const PILL_REUSE_INTERVAL_TICKS = FOE_INTENT_INTERVAL;
export const COMBAT_PILL_LIMIT = 2;

export function withinClockWindow(at: number, startAt: unknown, ticks: number): boolean {
  return (
    Number.isFinite(at) &&
    typeof startAt === 'number' &&
    Number.isFinite(startAt) &&
    at >= startAt &&
    at - startAt <= ticks
  );
}

export function combatPillReuseBlockReason(c: CombatState, id: string): string | null {
  const lastAt = c.lastPillAt;
  if (!id || c.lastPillId !== id || typeof lastAt !== 'number' || !Number.isFinite(lastAt))
    return null;
  const elapsed = n(c.clock) - lastAt;
  if (elapsed < 0 || elapsed >= PILL_REUSE_INTERVAL_TICKS) return null;
  return `同种丹药需间隔 ${PILL_REUSE_INTERVAL_TICKS} 拍（尚需 ${PILL_REUSE_INTERVAL_TICKS - elapsed} 拍）`;
}

export interface CombatTiming {
  ticks: number;
  recovery: number;
  cooldown: number;
}

const TIMINGS: Record<string, CombatTiming> = {
  attack: { ticks: 3, recovery: 1, cooldown: 0 },
  move: { ticks: 2, recovery: 0, cooldown: 0 },
  skill: { ticks: 4, recovery: 2, cooldown: 2 },
  shentong: { ticks: 8, recovery: 4, cooldown: 0 },
  cast: { ticks: 5, recovery: 3, cooldown: 0 },
  tal: { ticks: 4, recovery: 2, cooldown: 2 },
  pill: { ticks: 5, recovery: 3, cooldown: 0 },
  defend: { ticks: 2, recovery: 0, cooldown: 0 },
  rest: { ticks: 5, recovery: 0, cooldown: 0 },
  observe: { ticks: 2, recovery: 0, cooldown: 8 },
  talk: { ticks: 4, recovery: 0, cooldown: 8 },
  bluff: { ticks: 4, recovery: 0, cooldown: 8 },
  flee: { ticks: 6, recovery: 0, cooldown: 8 },
  ext: { ticks: 4, recovery: 2, cooldown: 0 },
  quanbing: { ticks: 6, recovery: 3, cooldown: 0 },
  shi: { ticks: 5, recovery: 2, cooldown: 0 },
  favor: { ticks: 4, recovery: 2, cooldown: 0 },
};

export function combatActionKey(sub: string, arg?: unknown): string {
  return sub === 'skill' || sub === 'tal' || sub === 'pill' || sub === 'ext'
    ? `${sub}:${String(arg ?? '')}`
    : sub;
}

export function combatTiming(sub: string): CombatTiming {
  return TIMINGS[sub] ?? { ticks: 4, recovery: 2, cooldown: 0 };
}

function cooldownsOf(c: CombatState): Record<string, number> {
  return Object.fromEntries(
    Object.entries(rec(c.cooldowns)).map(([key, value]) => [key, Math.max(0, n(value))]),
  );
}

function migrateLegacyScheduling(c: CombatState): void {
  const at = n(c.clock);
  const cooldowns = cooldownsOf(c);
  for (const key of ['talCd', 'foeCd']) {
    const values = rec(c[key]);
    for (const [id, turns] of Object.entries(values))
      if (n(turns) > 0) cooldowns[key === 'talCd' ? `tal:${id}` : `foe:${id}`] = at + n(turns) * 10;
    delete c[key];
  }
  c.cooldowns = cooldowns;
  const hasLegacyIntent = 'foeIntent' in c || 'foeCharging' in c;
  if (!hasLegacyIntent) return;
  const at0 = typeof c.foeNextAt === 'number' ? c.foeNextAt : at + INITIAL_FOE_DELAY;
  const oldIntent = rec(c.foeIntent);
  const charging = rec(c.foeCharging);
  const queue: IntentState[] = [];
  if (oldIntent.type || charging.id) {
    const charge = intentFromRow(
      Object.keys(oldIntent).length ? oldIntent : { ...charging, type: 'charge' },
      at0,
    );
    if (!charge.srcId) charge.srcId = String(charging.id ?? charge.id ?? 'charge');
    queue.push(charge);
    if (charge.type === 'charge') queue.push(burstOf(charge));
  }
  c.intentQueue = queue;
  delete c.foeIntent;
  delete c.foeCharging;
}

function migrateLegacyActionWindows(c: CombatState, at: number): void {
  const round = n(c.round);
  const migrate = (field: string, legacyField: string): void => {
    if (c[field] === undefined && typeof c[legacyField] === 'number') {
      const legacyAt = n(c[legacyField], Number.NaN);
      const age = round - legacyAt;
      // 旧档没有逻辑拍：仍满足旧窗口的前招/守势/丹药锚定到当前拍，过期状态直接清理。
      if (Number.isFinite(legacyAt) && age >= 0 && age <= 1) c[field] = at;
    }
    delete c[legacyField];
  };
  migrate('prevSkillAt', 'prevSkillRound');
  migrate('lastGuardAt', 'lastGuardRound');
  migrate('lastPillAt', 'lastPillRound');
  if (!c.lastPillId) delete c.lastPillAt;
}

export function ensureCombatClock(c: CombatState): void {
  const clock = Math.max(0, n(c.clock));
  c.clock = clock;
  if (c.usedPill && n(c.pillCount) < 1) c.pillCount = 1;
  migrateCombatEffects(c);
  migrateLegacyScheduling(c);
  migrateLegacyActionWindows(c, clock);
  c.ver = COMBAT_CLOCK_VERSION;
  c.clock = clock;
  c.playerNextAt = Math.max(clock, n(c.playerNextAt));
  c.phase ??= 'player';
  c.actions ??= [];
  c.cooldowns = cooldownsOf(c);
  c.cast ??= null;
  c.queue ??= null;
  c.position = combatPosition(c);
  const effects = rec(c.effects);
  c.effects = {
    me: Array.isArray(effects.me) ? effects.me : [],
    foe: Array.isArray(effects.foe) ? effects.foe : [],
  };
  c.intentQueue = Array.isArray(c.intentQueue) ? c.intentQueue : [];
  c.foeNextAt = nextIntent(c)?.at ?? null;
}

export function combatActionBlockReason(c: CombatState, sub: string, arg?: unknown): string | null {
  ensureCombatClock(c);
  if (c.phase !== 'player')
    return c.phase === 'enemy' ? '敌方意图将至，请先等待' : '正在恢复，请先等待';
  if (n(c.clock) < n(c.playerNextAt)) return '正在恢复，请先等待';
  const key = combatActionKey(sub, arg);
  const readyAt = n(rec(c.cooldowns)[key]);
  if (readyAt > n(c.clock)) return `尚需 ${readyAt - n(c.clock)} 拍恢复`;
  if (sub === 'pill') {
    const pillReason = combatPillReuseBlockReason(c, String(arg ?? ''));
    if (pillReason) return pillReason;
  }
  if (sub === 'move' && hasEffect(c, 'me', 'moveUsed')) return '本轮意图已移动过';
  const timing = combatTiming(sub);
  if (typeof c.foeNextAt === 'number' && n(c.clock) + timing.ticks > c.foeNextAt)
    return `此行动需 ${timing.ticks} 拍，赶不及敌方意图`;
  return null;
}

export function completeCombatAction(
  ctx: CmdCtx,
  c: CombatState,
  sub: string,
  arg?: unknown,
): void {
  ensureCombatClock(c);
  const timing = combatTiming(sub);
  const startedAt = n(c.clock);
  const completedAt = startedAt + timing.ticks;
  c.playerNextAt = completedAt + timing.recovery;
  if (timing.cooldown > 0) {
    const cooldowns = cooldownsOf(c);
    cooldowns[combatActionKey(sub, arg)] = c.playerNextAt + timing.cooldown;
    c.cooldowns = cooldowns;
  }
  c.cast =
    timing.recovery > 0
      ? {
          actionId: combatActionKey(sub, arg),
          kind: 'recovery',
          startAt: completedAt,
          endAt: c.playerNextAt,
          target: 'foe',
        }
      : null;
  c.phase =
    typeof c.foeNextAt === 'number' && c.foeNextAt <= completedAt
      ? 'enemy'
      : timing.recovery > 0
        ? 'cast'
        : 'player';
  tickCombatEffects(ctx, c, completedAt);
}

function resolveFoeEvent(ctx: CmdCtx, c: CombatState, at: number): boolean {
  c.clock = Math.max(n(c.clock), at);
  c.phase = 'enemy';
  if (!foeTurn(ctx, c)) {
    c.phase = 'settle';
    return false;
  }
  syncFoeNextAt(c);
  return true;
}

/**
 * 按气血比例判定超时胜负。建在 `c.clock`（拍）而非 `c.round`：
 * schema 已声明 round「仅用于展示与旧接口」，且敌方无意图时 round 根本不涨
 * （`foeTurn` 在 `if (!intent) return true` 处提前返回），用它做超时会被绕过。
 */
function settleByTimeout(ctx: CmdCtx, c: CombatState): boolean {
  const foe = rec(c.foe);
  const foeRatio = n(foe.hpMax) > 0 ? n(foe.hp) / n(foe.hpMax) : 1;
  const meRatio = vnum(ctx, 'hpMax') > 0 ? vnum(ctx, 'hp') / vnum(ctx, 'hpMax') : 0;
  log(ctx, '久战不决，双方气机俱疲，各退一步。');
  if (foeRatio < meRatio) settleWin(ctx, c);
  else settleLose(ctx, c);
  return false;
}

export function advanceCombatClock(ctx: CmdCtx, c: CombatState): boolean {
  ensureCombatClock(c);
  if (c.phase === 'settle' || ctx.s.meta.phase !== 'combat') return false;
  if (!tickCombatEffects(ctx, c, n(c.clock))) return false;
  // 时间上限：超过 MAX_TICKS 逻辑拍必结束，避免无限防御/调息把战斗拖死。
  if (n(c.clock) >= combatCaps(ctx).maxTicks) return settleByTimeout(ctx, c);
  const waitingAtPlayer = c.phase === 'player';
  let crossedEvent = false;
  let guard = 0;
  while (ctx.s.meta.phase === 'combat' && guard++ < 1000) {
    const foeAt = typeof c.foeNextAt === 'number' ? c.foeNextAt : Number.POSITIVE_INFINITY;
    const playerAt = n(c.playerNextAt);
    if (foeAt <= n(c.clock)) {
      if (!resolveFoeEvent(ctx, c, foeAt)) return false;
      crossedEvent = true;
    }
    if (playerAt <= n(c.clock)) {
      c.phase = 'player';
      c.cast = null;
    }
    const currentFoeAt = typeof c.foeNextAt === 'number' ? c.foeNextAt : Number.POSITIVE_INFINITY;
    if (c.phase === 'player' && (!waitingAtPlayer || crossedEvent)) return true;
    const effectAt = nextEffectAt(c, n(c.clock));
    const nextAt = Math.min(
      currentFoeAt,
      waitingAtPlayer ? Number.POSITIVE_INFINITY : playerAt,
      effectAt,
    );
    if (!Number.isFinite(nextAt)) return true;
    if (!tickCombatEffects(ctx, c, nextAt)) return false;
    if (currentFoeAt === nextAt) {
      if (!resolveFoeEvent(ctx, c, currentFoeAt)) return false;
      crossedEvent = true;
    }
  }
  return false;
}
