import { cultivateOf } from '../state/cultivate.ts';
import type { GameState } from '../state/types.ts';
import { eventChainView, type EventChainView } from './event-chain.ts';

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

export type GuidanceSource =
  | 'trib'
  | 'prep'
  | 'chain'
  | 'break'
  | 'dungeon'
  | 'timed'
  | 'cultivate'
  | 'shinto';

export interface GuidanceView {
  source: GuidanceSource;
  text: string;
  detail: string;
  cta: GoalCta;
  ctaLabel: string;
  blocker: string | null;
  cost: string | null;
  urgent: UrgentReminder | null;
  chain: Pick<
    EventChainView,
    'id' | 'title' | 'step' | 'stepsTotal' | 'active' | 'done' | 'sunkStones'
  > | null;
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

function pillarNeed(state: GameState, content: Readonly<Record<string, unknown>>): number {
  const cultivate = cultivateOf(state);
  if (!cultivate) return 0;
  const raw = content.PILLARS;
  let row: unknown;
  if (Array.isArray(raw)) row = raw[cultivate.pillar];
  else if (raw && typeof raw === 'object') row = record(raw)[String(cultivate.pillar)];
  return Math.max(0, number(record(row).need));
}

function collectUrgents(state: GameState): UrgentReminder[] {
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
  return candidates;
}

/**
 * 保留旧 `deriveGoal` 契约兼容现有测试；纯神道改示香火分母，避免错套仙道修为上限。
 */
export function deriveGoal(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): Goal {
  const cultivate = cultivateOf(state);
  if (cultivate?.trib) return { text: '备劫', cta: { kind: 'modal', ref: 'break' } };
  if (cultivate?.prep) return { text: '可破境', cta: { kind: 'modal', ref: 'break' } };

  const path = String(cultivate?.cultivation ?? 'xian');
  if (path === 'shen') {
    const sNeed = pillarNeed(state, content);
    const xh = Math.max(0, number(cultivate?.xianghuo));
    const windows = record(state.domains.encounter).dungeonWindow;
    if (Object.values(record(windows)).some((turn) => number(turn) > state.meta.turn)) {
      return { text: '秘境', cta: { kind: 'tab', ref: 'trial·dungeon' } };
    }
    const timed = record(record(state.domains.event).timed);
    if (timed.id && state.meta.turn <= number(timed.exp, state.meta.turn)) {
      return { text: '时限', cta: { kind: 'tab', ref: 'trial·timed' } };
    }
    return {
      text: `香火 ${Math.round(xh)}/${sNeed > 0 ? Math.round(sNeed) : '—'}`,
      cta: { kind: 'tab', ref: 'trial·actions' },
    };
  }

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
  const candidates = collectUrgents(state);
  const urgent = candidates.find((item) => item.cta.ref !== primary.cta.ref) ?? null;

  return { primary, urgent };
}

/**
 * 只读引导查询（大改版 B1）：
 * 优先读取在途故事幕、渡劫/破境准备、路线差异（仙/神/双修），不写状态、不掷随机数。
 */
export function deriveGuidance(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
  view?: Readonly<Record<string, unknown>>,
): GuidanceView {
  const cultivate = cultivateOf(state);
  const path = String(cultivate?.cultivation ?? 'xian');
  const candidates = collectUrgents(state);
  const urgentFor = (ref: string): UrgentReminder | null =>
    candidates.find((item) => item.cta.ref !== ref) ?? null;

  if (cultivate?.trib) {
    return {
      source: 'trib',
      text: '天劫将至 · 先备妥应对',
      detail: '已有在途劫数，前往破境面板核对准备与退路。',
      cta: { kind: 'modal', ref: 'break' },
      ctaLabel: '查看劫数',
      blocker: null,
      cost: null,
      urgent: urgentFor('break'),
      chain: null,
    };
  }
  if (cultivate?.prep) {
    return {
      source: 'prep',
      text: '破境已备 · 可择机入关',
      detail: '已做好入关准备，前往确认地点、护法与风险。',
      cta: { kind: 'modal', ref: 'break' },
      ctaLabel: '查看破境',
      blocker: null,
      cost: null,
      urgent: urgentFor('break'),
      chain: null,
    };
  }

  const safeView = (view ?? {
    flags: record(record(state.domains.meta).flags),
    stones: number(record(state.domains.economy).stones),
  }) as Record<string, unknown>;
  const chain = eventChainView(safeView, content);
  const chainSummary = chain
    ? {
        id: chain.id,
        title: chain.title,
        step: chain.step,
        stepsTotal: chain.stepsTotal,
        active: chain.active,
        done: chain.done,
        sunkStones: chain.sunkStones,
      }
    : null;

  if (chain?.active && chain.stepRow) {
    const stones = Math.max(0, number(safeView.stones));
    const costVal = Math.max(0, number(chain.stepRow.cost?.stones));
    const blocker =
      chain.step === 1 && costVal > 0 && stones < costVal
        ? `灵石不足 ${costVal}（现 ${Math.round(stones)}）`
        : null;
    const stepText =
      chain.step === 4
        ? `${chain.title} · 已至收束，等你决定`
        : chain.step === 3
          ? `${chain.title} · ${chain.stepRow.title}（实战风险）`
          : chain.sunkStones > 0
            ? `${chain.title} · 已垫 ${chain.sunkStones} 石，${chain.stepRow.title}`
            : `${chain.title} · ${chain.stepRow.title}`;
    return {
      source: 'chain',
      text: stepText,
      detail: chain.stepRow.hint || chain.stepRow.text,
      cta: { kind: 'tab', ref: 'trial·actions' },
      ctaLabel: chain.step === 4 ? '去决定' : '继续',
      blocker,
      cost: costVal > 0 && chain.step === 1 ? `需垫付 ${costVal} 灵石` : null,
      urgent: urgentFor('trial·actions'),
      chain: chainSummary,
    };
  }

  const need = realmNeed(state, content);
  const xiuwei = cultivate?.xiuwei ?? 0;
  if (path !== 'shen' && need > 0 && xiuwei >= need) {
    return {
      source: 'break',
      text: '修为已满 · 核对破境资格',
      detail: '前往查看仍缺哪些资格与可达来源。',
      cta: { kind: 'modal', ref: 'break' },
      ctaLabel: '查看资格',
      blocker: null,
      cost: null,
      urgent: urgentFor('break'),
      chain: chainSummary,
    };
  }

  if (candidates.length > 0) {
    const top = candidates[0]!;
    return {
      source: top.kind,
      text: `${top.label} · ${top.hint}`,
      detail: top.hint,
      cta: top.cta,
      ctaLabel: '前往',
      blocker: null,
      cost: null,
      urgent: candidates.find((item) => item.id !== top.id && item.cta.ref !== top.cta.ref) ?? null,
      chain: chainSummary,
    };
  }

  if (path === 'shen') {
    const sNeed = pillarNeed(state, content);
    const xh = Math.max(0, number(cultivate?.xianghuo));
    return {
      source: 'shinto',
      text: `香火 ${Math.round(xh)}/${sNeed > 0 ? Math.round(sNeed) : '—'}`,
      detail: '神道以香火与愿债为本，可前往行事或查看神道页。',
      cta: { kind: 'tab', ref: 'trial·actions' },
      ctaLabel: '前往',
      blocker: null,
      cost: null,
      urgent: null,
      chain: chainSummary,
    };
  }

  if (chain && !chain.done && chain.recommended) {
    return {
      source: 'chain',
      text: `${chain.title} · 待接差事`,
      detail: chain.intro,
      cta: { kind: 'tab', ref: 'trial·actions' },
      ctaLabel: '去看差事',
      blocker: null,
      cost: chain.entryCostStones > 0 ? `需垫付 ${chain.entryCostStones} 灵石` : null,
      urgent: null,
      chain: chainSummary,
    };
  }

  return {
    source: 'cultivate',
    text:
      path === 'both'
        ? `仙修 ${Math.round(xiuwei)}/${need > 0 ? Math.round(need) : '—'} · 仙神双修`
        : `闭关 ${Math.round(xiuwei)}/${need > 0 ? Math.round(need) : '—'}`,
    detail: '当前无急事，可自由打坐、演武或接一段因果。',
    cta: { kind: 'tab', ref: 'trial·actions' },
    ctaLabel: '去修炼',
    blocker: null,
    cost: null,
    urgent: null,
    chain: chainSummary,
  };
}
