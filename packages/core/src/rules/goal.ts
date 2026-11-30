import { cultivateOf } from '../state/cultivate.ts';
import type { GameState } from '../state/types.ts';

export interface GoalCta {
  kind: 'modal' | 'tab' | 'dispatch';
  ref: string;
}

export interface Goal {
  text: string;
  cta: GoalCta;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function realmNeed(state: GameState, content: Readonly<Record<string, unknown>>): number {
  const cultivate = cultivateOf(state);
  if (!cultivate) return 0;
  const raw = content.XIAN_REALMS;
  let row: unknown;
  if (Array.isArray(raw)) row = raw[cultivate.xRealm];
  else if (raw && typeof raw === 'object') row = record(raw)[String(cultivate.xRealm)];
  return Math.max(0, number(record(row).need));
}

/** G9：只读派生当前最值得做的一件事，不写存档、不掷随机数。 */
export function deriveGoal(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): Goal {
  const cultivate = cultivateOf(state);
  if (cultivate?.trib) return { text: '备劫', cta: { kind: 'modal', ref: 'break' } };
  if (cultivate?.prep) return { text: '可破境', cta: { kind: 'modal', ref: 'break' } };

  const need = realmNeed(state, content);
  const xiuwei = cultivate?.xiuwei ?? 0;
  if (need > 0 && xiuwei >= need) {
    return { text: '备破境', cta: { kind: 'modal', ref: 'break' } };
  }

  const windows = record(state.domains.encounter).dungeonWindow;
  if (Object.values(record(windows)).some((turn) => number(turn) > state.meta.turn)) {
    return { text: '秘境', cta: { kind: 'tab', ref: 'trial·dungeon' } };
  }

  const timed = record(record(state.domains.event).timed);
  if (timed.id && state.meta.turn <= number(timed.exp, state.meta.turn)) {
    return { text: '时限', cta: { kind: 'tab', ref: 'trial·timed' } };
  }

  return {
    text: `闭关 ${Math.round(xiuwei)}/${need > 0 ? Math.round(need) : '—'}`,
    cta: { kind: 'tab', ref: 'trial·actions' },
  };
}
