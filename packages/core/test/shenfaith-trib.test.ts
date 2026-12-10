import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

const FULL_SHENXING = Math.max(
  0,
  Array.isArray(CONTENT.SHENXING_TIERS) ? (CONTENT.SHENXING_TIERS as unknown[]).length - 1 : 0,
);

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), cultivation: 'shen', ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, kind: string) {
  return apply(state, cmdWorldAction, { name: 'do_shentrib', args: [kind] }, options);
}

const v = (state: GameState, key: string): number => Number(toLegacyView(state)[key] ?? 0);

describe('W7-2 信仰天劫三型', () => {
  it('未到劫数一律拒绝：神性未满 / 无执念 / 怨念未满', () => {
    expect(() => run(fresh({ shenxing: 0, xianghuo: 900 }), 'ascend')).toThrow(/神性未满/);
    expect(() => run(fresh({ resentment: 0, vowDebt: 0 }), 'heart')).toThrow(/心无执念/);
    expect(() => run(fresh({ resentment: 3 }), 'resentment')).toThrow(/怨念未满/);
  });

  it('怨念天劫：庙宇连环受损、香火散一成五、业力浮起、怨念压半', () => {
    const result = run(
      fresh({ resentment: 10, xianghuo: 1000, karma: 0, templeBroken: 0, piety: 1 }),
      'resentment',
    );
    expect(v(result.state, 'templeBroken')).toBeGreaterThanOrEqual(1);
    expect(v(result.state, 'karma')).toBeGreaterThan(0);
    expect(v(result.state, 'resentment')).toBe(5);
    expect(v(result.state, 'xianghuo')).toBe(850);
  });

  it('斩念天劫：过则庙址 +1，败则香火散三成（胜负自洽）', () => {
    const before = { resentment: 4, xianghuo: 1000, miaoSites: 3, merit: 0 };
    const result = run(fresh(before), 'heart');
    const sites = v(result.state, 'miaoSites');
    const incense = v(result.state, 'xianghuo');
    const won = sites === 4 && incense === 1000;
    const lost = sites === 3 && incense === 700;
    expect(won || lost).toBe(true);
  });

  it('飞升天劫：满档才降劫；渡则神格飞升，败则神性清空、香火散三成', () => {
    const result = run(
      fresh({ shenxing: FULL_SHENXING, xianghuo: 1000, merit: 300, piety: 1.3 }),
      'ascend',
    );
    const ending = String(toLegacyView(result.state).endingId ?? '');
    const shenxing = v(result.state, 'shenxing');
    if (ending === 'shenge') expect(result.state.meta.phase).toBe('over');
    else expect(shenxing).toBe(0);
    expect(ending === 'shenge' || shenxing === 0).toBe(true);
  });
});