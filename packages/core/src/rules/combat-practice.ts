import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { log, n, rec, setv } from './combat-model.ts';

/** 演武快照跳过 meta 域，避免清空或重复克隆战斗日志。 */
const EXCLUDED_DOMAINS = new Set(['meta']);

/** 用 JSON 往返替代 structuredClone，兼容 Vue 响应式代理且与存档格式一致。 */
function clonePlain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

export function isPracticeCombat(c: CombatState | null | undefined): boolean {
  return rec(c?.origin).kind === 'practice';
}

export function capturePracticeSnapshot(ctx: CmdCtx): Record<string, unknown> {
  const snapshot: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ctx.s.domains)) {
    if (EXCLUDED_DOMAINS.has(key) || value === undefined) continue;
    snapshot[key] = clonePlain(value);
  }
  return snapshot;
}

export type PracticeOutcome = 'win' | 'lose' | 'exit';

export function finishPracticeCombat(
  ctx: CmdCtx,
  c: CombatState,
  outcome: PracticeOutcome,
  detail?: string,
): void {
  const foeName = String(rec(c.foe).name ?? '演武假想敌');
  const beats = n(c.clock);
  const rounds = n(c.round);
  const raw = c.practiceSnapshot;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const snapshot = raw as Record<string, unknown>;
    for (const key of Object.keys(ctx.s.domains)) {
      if (EXCLUDED_DOMAINS.has(key)) continue;
      if (!(key in snapshot)) delete ctx.s.domains[key];
    }
    for (const [key, value] of Object.entries(snapshot)) {
      if (EXCLUDED_DOMAINS.has(key)) continue;
      ctx.s.domains[key] = clonePlain(value);
    }
  }
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  ctx.emit({ type: 'phase', from: 'combat', to: 'play' });
  const tail = '气血、灵力、丹符、人情与寿元均已复原。';
  if (outcome === 'win') {
    log(ctx, `【演武胜出】击败${foeName}（历 ${beats} 拍 · ${rounds} 回合）；${tail}`, 'good');
    return;
  }
  if (outcome === 'lose') {
    log(ctx, `【演武止步】败于${foeName}（历 ${beats} 拍 · ${rounds} 回合），点到为止；${tail}`);
    return;
  }
  log(ctx, `【退出演武】${detail ?? `已退出与${foeName}的演武`}；${tail}`, 'good');
}
