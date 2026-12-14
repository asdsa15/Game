import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { migrateState, type GameState } from '../src/index.ts';
import { shenBreakTribKind } from '../src/rules/shenfaith-trib.ts';

interface Overrides {
  cultivation?: string;
  resentment?: number;
  shenxing?: number;
  vowDebt?: number;
}

function stateWith(over: Overrides): GameState {
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>) },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
  const cultivate = state.domains.cultivate as Record<string, unknown>;
  const shinto = state.domains.shinto as Record<string, unknown>;
  cultivate.cultivation = over.cultivation ?? 'shen';
  if (over.resentment !== undefined) shinto.resentment = over.resentment;
  if (over.shenxing !== undefined) shinto.shenxing = over.shenxing;
  if (over.vowDebt !== undefined) shinto.vowDebt = over.vowDebt;
  return state;
}

const ctxOf = (over: Overrides) => ({ s: stateWith(over), c: CONTENT }) as never;

describe('信仰天劫并入 break-xian', () => {
  it('仙道玩家不接神道天劫，哪怕怨念满额', () => {
    expect(shenBreakTribKind(ctxOf({ cultivation: 'xian', resentment: 12 }))).toBeNull();
  });

  it('神道怨念满额 → 怨念天劫接管本次破境', () => {
    expect(shenBreakTribKind(ctxOf({ resentment: 10 }))).toBe('resentment');
  });

  it('神道有执念但未满额 → 斩念天劫', () => {
    expect(shenBreakTribKind(ctxOf({ resentment: 3 }))).toBe('heart');
    expect(shenBreakTribKind(ctxOf({ resentment: 0, vowDebt: 5 }))).toBe('heart');
  });

  it('无执念不请劫；神性满档也不并入（飞升仍走 do_shentrib）', () => {
    expect(shenBreakTribKind(ctxOf({ resentment: 0, vowDebt: 0 }))).toBeNull();
    expect(shenBreakTribKind(ctxOf({ resentment: 0, shenxing: 99 }))).toBeNull();
  });
});
