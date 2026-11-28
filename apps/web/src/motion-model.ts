export const NATAL_TIER_LABELS = ['认主', '通灵', '共命', '合道'] as const;

export const MOTION_DURATION = {
  'natal-tier-1': 760,
  'natal-tier-2': 840,
  'natal-tier-3': 920,
  'natal-tier-4': 1_080,
  'break-success': 1_040,
  'break-fail': 760,
  combo: 480,
  victory: 1_100,
  defeat: 920,
} as const;

export type MotionVariant = keyof typeof MOTION_DURATION;

export interface MotionCue {
  id: number;
  variant: MotionVariant;
  label: string;
  detail?: string;
}

export interface CombatCueState {
  phase: string;
  hp: number;
  warWins: number;
}

export type CombatCueResult = 'victory' | 'defeat' | null;

/** 只读结构化状态；不解析战报文本，也不把逃离、谈判或普通阶段变化误报成胜负。 */
export function combatCueResult(
  previous: CombatCueState,
  current: CombatCueState,
): CombatCueResult {
  if (previous.phase !== 'combat' || current.phase === 'combat') return null;
  if (current.warWins > previous.warWins) return 'victory';
  if (current.phase === 'dying' || current.phase === 'over' || current.hp <= 1) return 'defeat';
  return null;
}

export function natalTierVariant(tier: number): MotionVariant {
  const index = Math.min(3, Math.max(0, Math.trunc(tier) - 1));
  return `natal-tier-${index + 1}` as MotionVariant;
}
