import { describe, expect, it } from 'vitest';
import {
  MOTION_DURATION,
  combatCueResult,
  natalTierVariant,
  type CombatCueState,
} from './motion-model';

const combat: CombatCueState = { phase: 'combat', hp: 80, warWins: 2 };

describe('motion cue model', () => {
  it('derives victory and defeat only from structured combat state', () => {
    expect(combatCueResult(combat, { phase: 'play', hp: 60, warWins: 3 })).toBe('victory');
    expect(combatCueResult(combat, { phase: 'play', hp: 1, warWins: 2 })).toBe('defeat');
    expect(combatCueResult(combat, { phase: 'dying', hp: 0, warWins: 2 })).toBe('defeat');
    expect(combatCueResult(combat, { phase: 'over', hp: 0, warWins: 2 })).toBe('defeat');
  });

  it('does not mislabel an escape, negotiation, load, or ordinary phase as a result', () => {
    expect(combatCueResult(combat, { phase: 'play', hp: 70, warWins: 2 })).toBeNull();
    expect(combatCueResult({ phase: 'play', hp: 80, warWins: 3 }, combat)).toBeNull();
    expect(combatCueResult(combat, { ...combat, hp: 60 })).toBeNull();
  });

  it('keeps every one-shot animation between 0.3 and 1.2 seconds', () => {
    for (const duration of Object.values(MOTION_DURATION)) {
      expect(duration).toBeGreaterThanOrEqual(300);
      expect(duration).toBeLessThanOrEqual(1200);
    }
    expect([1, 2, 3, 4].map(natalTierVariant)).toEqual([
      'natal-tier-1',
      'natal-tier-2',
      'natal-tier-3',
      'natal-tier-4',
    ]);
    expect(natalTierVariant(99)).toBe('natal-tier-4');
  });
});
