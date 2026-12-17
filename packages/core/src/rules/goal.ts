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

export interface UrgentReminder {
  id: string;
  kind: 'dungeon' | 'timed';
  label: string;
  hint: string;
  expiresTurn: number;
  cta: GoalCta;
}

export interface GoalOverview {
  primary: Goal;
  urgent: UrgentReminder | null;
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

/**
 * 保留一个主目标和最多一条临期提醒。
 * 相同截止点按固定 id 排序；若唯一临期事项已为主目标，则不再重复展示。
 */
export function deriveGoalOverview(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): GoalOverview {
  const primary = deriveGoal(state, content);
  const candidates: UrgentReminder[] = [];

  const windows = record(record(state.domains.encounter).dungeonWindow);
  for (const [id, rawTurn] of Object.entries(windows)) {
    const exp = number(rawTurn);
    if (exp > state.meta.turn) {
      const left = exp - state.meta.turn;
      candidates.push({
        id: `dungeon:${id}`,
        kind: 'dungeon',
        label: '秘境开启中',
        hint: left <= 1 ? '本回合结束后可能关闭' : `尚余 ${left} 回合`,
        expiresTurn: exp,
        cta: { kind: 'tab', ref: 'trial·dungeon' },
      });
    }
  }

  const timed = record(record(state.domains.event).timed);
  if (timed.id) {
    const exp = number(timed.exp, state.meta.turn);
    if (state.meta.turn <= exp) {
      const left = exp - state.meta.turn;
      candidates.push({
        id: `timed:${String(timed.id)}`,
        kind: 'timed',
        label: String(timed.name ?? '时限机缘'),
        hint: left <= 0 ? '本回合结束后可能错过' : `尚余 ${left + 1} 回合`,
        expiresTurn: exp,
        cta: { kind: 'tab', ref: 'trial·timed' },
      });
    }
  }

  candidates.sort((a, b) => a.expiresTurn - b.expiresTurn || a.id.localeCompare(b.id));
  const urgent = candidates.find((item) => item.cta.ref !== primary.cta.ref) ?? null;

  return { primary, urgent };
}
