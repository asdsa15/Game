import { cultivateOf } from '../state/cultivate.ts';
import type { GameState } from '../state/types.ts';
import { breakStatusOf, cultivateProgressOf, journeyView } from './journey.ts';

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

export interface GoalOptions {
  /** 客户端已点过「继续行事」的结果序号：只影响故事目标是否继续占位，不改状态。 */
  resultDismissedSeq?: number | null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const ACTIONS_TAB: GoalCta = { kind: 'tab', ref: 'trial·actions' };

function isStoryRulesV2(state: GameState): boolean {
  const v = record(record(record(state.domains.meta).storyRules)).version;
  return typeof v === 'number' && v === 2;
}

/** 无规则版本标记的旧档：一字不改地保留大改版前的 G9 口径。 */
function deriveLegacyGoal(state: GameState, content: Readonly<Record<string, unknown>>): Goal {
  const cultivate = cultivateOf(state);
  if (cultivate?.trib) return { text: '备劫', cta: { kind: 'modal', ref: 'break' } };
  if (cultivate?.prep) return { text: '可破境', cta: { kind: 'modal', ref: 'break' } };

  const raw = content.XIAN_REALMS;
  let row: unknown;
  if (Array.isArray(raw)) row = raw[cultivate?.xRealm ?? 0];
  else if (raw && typeof raw === 'object') row = record(raw)[String(cultivate?.xRealm ?? 0)];
  const need = Math.max(0, number(record(row).need));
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
    cta: ACTIONS_TAB,
  };
}

/**
 * G9（大改版 B1/B8）：只读派生当前最值得做的一件事，不写存档、不掷随机数。
 *
 * 优先级：当前故事幕 / 合法下一步 → 劫 → 破境（资源满 + gate 全过才说「可破境」；
 * 资源满但缺资格说「尚缺：…」；未满不提前说破境）→ 秘境 → 时限 → 修为/香火进度兜底。
 * 「已了 · 走到了头」的旧档摘要不是可行动目标，不占位（故事卡仍会展示）。
 * 纯神按香火/柱位门槛，双修两条真实资源并列，仙道才用修为分母。
 */
export function deriveGoal(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
  opts: GoalOptions = {},
): Goal {
  if (!isStoryRulesV2(state)) return deriveLegacyGoal(state, content);
  const cultivate = cultivateOf(state);

  // 1) 故事引导线：当前幕 / 仍需确认的结果 / 受邀的合法下一步
  const journey = journeyView(state, content, { resultDismissedSeq: opts.resultDismissedSeq });
  if (journey.stage === 'active' && journey.active) {
    const active = journey.active;
    if (journey.cost.shortfall > 0) {
      return { text: `${active.title} · 先攒 ${journey.cost.shortfall} 灵石`, cta: ACTIONS_TAB };
    }
    return { text: `${active.title} · ${active.objective}`, cta: ACTIONS_TAB };
  }
  if (journey.stage === 'result' && journey.result) {
    return { text: `${journey.result.title} · ${journey.result.kindLabel}`, cta: ACTIONS_TAB };
  }
  if (journey.stage === 'offer' && journey.offer) {
    const offer = journey.offer;
    if (offer.cost.shortfall > 0) {
      return { text: `${offer.title} · 先攒 ${offer.cost.shortfall} 灵石`, cta: ACTIONS_TAB };
    }
    const first = journey.actions.find((item) => item.id === 'start');
    return { text: `${offer.title} · ${first?.label ?? '应邀'}`, cta: ACTIONS_TAB };
  }

  // 2) 劫与破境（与内核同一口径）
  //    trib：已引动天劫、尚未渡——「备劫」属实。prep 只是玩家预设过丹药/护法/地点，
  //    并不代表资源已满或资格已过，不能拿来宣称「可破境」；一律交由 breakStatus 判定。
  if (cultivate?.trib) return { text: '备劫', cta: { kind: 'modal', ref: 'break' } };

  const breakStatus = breakStatusOf(state, content);
  if (breakStatus.known) {
    if (breakStatus.ready) {
      return { text: '可破境', cta: { kind: 'modal', ref: 'break' } };
    }
    if (breakStatus.resourceFull) {
      // 资源已满但资格未足：不谎称「备破境」，直接说缺什么，并引导到修行卡看来源与退路。
      return { text: breakStatus.text || '破境条件未足', cta: ACTIONS_TAB };
    }
  }

  // 3) 秘境窗口
  const windows = record(state.domains.encounter).dungeonWindow;
  if (Object.values(record(windows)).some((turn) => number(turn) > state.meta.turn)) {
    return { text: '秘境', cta: { kind: 'tab', ref: 'trial·dungeon' } };
  }

  // 4) 时限事件
  const timed = record(record(state.domains.event).timed);
  if (timed.id && state.meta.turn <= number(timed.exp, state.meta.turn)) {
    return { text: '时限', cta: { kind: 'tab', ref: 'trial·timed' } };
  }

  // 5) 修为 / 香火进度兜底（按真实资源线，不套仙道分母）
  const progress = cultivateProgressOf(state, content);
  return { text: progress.goalProgressText, cta: ACTIONS_TAB };
}

/**
 * 保留一个主目标和最多一条临期提醒。
 * 相同截止点按固定 id 排序；若唯一临期事项已为主目标，则不再重复展示。
 */
export function deriveGoalOverview(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
  opts: GoalOptions = {},
): GoalOverview {
  const primary = deriveGoal(state, content, opts);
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
