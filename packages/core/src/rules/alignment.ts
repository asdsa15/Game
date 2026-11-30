import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';

export type Alignment = 'zheng' | 'neutral' | 'mo';
export type AlignmentPreference = Alignment | 'none';

function finiteNum(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function alignmentAxis(merit: number, karma: number): number {
  const value = merit - karma;
  return Number.isFinite(value) ? Math.max(-999, Math.min(999, value)) : 0;
}

export function alignmentOf(axis: number): Alignment {
  if (axis >= 100) return 'zheng';
  if (axis <= -100) return 'mo';
  return 'neutral';
}

export function alignmentLabel(axis: number): string {
  return { zheng: '正道', neutral: '中立', mo: '魔道' }[alignmentOf(axis)];
}

export function alignmentFavorMultiplier(axis: number, preference: AlignmentPreference): number {
  const alignment = alignmentOf(axis);
  if (preference === 'none' || preference === 'neutral' || alignment === 'neutral') return 1;
  return alignment === preference ? 1.2 : 0.8;
}

export function alignmentShopMultiplier(axis: number): number {
  const alignment = alignmentOf(axis);
  return alignment === 'zheng' ? 0.95 : alignment === 'mo' ? 1.05 : 1;
}

export function alignedFavorDelta(
  axis: number,
  preference: AlignmentPreference,
  amount: number,
): number {
  return amount > 0 ? amount * alignmentFavorMultiplier(axis, preference) : amount;
}

export function alignedShopPrice(axis: number, basePrice: number): number {
  return Math.max(0, Math.round(basePrice * alignmentShopMultiplier(axis)));
}

export function alignmentEndingId(
  axis: number,
  merit: number,
  karma: number,
): 'zhengjue' | 'mojue' | null {
  if (axis >= 300 && merit >= 300) return 'zhengjue';
  if (axis <= -300 && karma >= 300) return 'mojue';
  return null;
}

function alignmentAxisOfState(state: GameState): number {
  const view = gameView(state);
  return alignmentAxis(finiteNum(view.merit), finiteNum(view.karma));
}

export function alignmentOfState(state: GameState): Alignment {
  return alignmentOf(alignmentAxisOfState(state));
}

export function alignmentEndingForState(state: GameState): 'zhengjue' | 'mojue' | null {
  const view = gameView(state);
  const merit = finiteNum(view.merit);
  const karma = finiteNum(view.karma);
  return alignmentEndingId(alignmentAxisOfState(state), merit, karma);
}

export function npcPreferenceOf(
  content: Readonly<Record<string, unknown>>,
  id: string,
): AlignmentPreference {
  const pool = Array.isArray(content.NPC_POOL) ? content.NPC_POOL : [];
  const preference = record(pool.find((value) => record(value).id === id)).pref;
  return preference === 'zheng' || preference === 'mo' || preference === 'neutral'
    ? preference
    : 'none';
}

export function alignedNpcFavor(
  ctx: {
    readonly s: GameState;
    readonly c: Readonly<Record<string, unknown>>;
  },
  npcId: string,
  amount: number,
): number {
  return alignedFavorDelta(alignmentAxisOfState(ctx.s), npcPreferenceOf(ctx.c, npcId), amount);
}
