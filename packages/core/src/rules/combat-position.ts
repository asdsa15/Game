import type { CombatState } from '../state/combat.ts';
import { rec } from './combat-model.ts';

export type CombatPosition = 'near' | 'mid' | 'far';
export type CombatRange = CombatPosition | 'any';

const ORDER: Record<CombatPosition, number> = { near: 0, mid: 1, far: 2 };

export function combatPosition(c: CombatState): { me: CombatPosition; foe: CombatPosition } {
  const position = rec(c.position);
  const valid = (value: unknown): value is CombatPosition =>
    value === 'near' || value === 'mid' || value === 'far';
  return {
    me: valid(position.me) ? position.me : 'mid',
    foe: valid(position.foe) ? position.foe : 'mid',
  };
}

export function currentCombatRange(c: CombatState): CombatPosition {
  const position = combatPosition(c);
  if (position.foe === 'far' || position.me === 'far') return 'far';
  return position.me;
}

export function nextCombatPosition(c: CombatState): CombatPosition {
  const order: CombatPosition[] = ['near', 'mid', 'far'];
  return order[(ORDER[combatPosition(c).me] + 1) % order.length] ?? 'mid';
}

export function positionForRange(c: CombatState, requiredRange: CombatRange): CombatPosition {
  if (requiredRange === 'any') return combatPosition(c).me;
  if (requiredRange === 'far') return 'far';
  return requiredRange;
}

export function inferCombatRange(input: {
  sub: string;
  arg?: string | null;
  source?: string;
  tags?: string[];
  kind?: string;
  range?: unknown;
}): CombatRange {
  if (input.sub === 'attack') return 'any';
  if (!['skill', 'shentong', 'tal', 'cast', 'ext', 'quanbing', 'shi'].includes(input.sub))
    return 'any';
  const explicit = input.range;
  if (explicit === 'any' || explicit === 'near' || explicit === 'mid' || explicit === 'far')
    return explicit;
  const tags = input.tags ?? [];
  const kind = String(input.kind ?? '');
  const name = String(input.arg ?? '');
  if (input.sub === 'tal') return 'mid';
  if (tags.includes('guard') || input.arg === 'beast_guard' || input.arg === 'bm_pre') return 'any';
  if (input.arg === 'beast_atk') return 'near';
  if (
    kind === 'sword' ||
    kind === 'fist' ||
    kind === 'melee' ||
    tags.includes('melee') ||
    tags.includes('sword') ||
    (input.arg === 'bm_skill' && input.source === 'natal' && /剑/.test(name))
  )
    return 'near';
  if (
    kind === 'thunder' ||
    tags.includes('ranged') ||
    tags.includes('thunder') ||
    (input.sub === 'shentong' && /雷|飞剑|弓|远/.test(name))
  )
    return 'far';
  return 'mid';
}

export function combatRangeOk(c: CombatState, requiredRange: CombatRange): boolean {
  return requiredRange === 'any' || currentCombatRange(c) === requiredRange;
}

export function combatRangeBlockReason(c: CombatState, sub: string, arg?: unknown): string | null {
  const action = (c.actions ?? []).find((item) => {
    const row = rec(item);
    return row.sub === sub && String(row.arg ?? '') === String(arg ?? '');
  });
  const requiredRange = rec(action).requiredRange;
  if (requiredRange !== 'near' && requiredRange !== 'mid' && requiredRange !== 'far') return null;
  if (combatRangeOk(c, requiredRange)) return null;
  const labels = { near: '近', mid: '中', far: '远' };
  return `距离不够（需${labels[requiredRange]}，当前${labels[currentCombatRange(c)]}）`;
}

export function setCombatPosition(
  c: CombatState,
  side: 'me' | 'foe',
  target: CombatPosition,
): boolean {
  const position = combatPosition(c);
  if (position[side] === target) return false;
  position[side] = target;
  c.position = position;
  return true;
}
