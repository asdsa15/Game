import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import { advanceCultivationTime } from '../src/rules/cultivate.ts';
import { XUN_PER_MONTH } from '../src/state/types.ts';
import {
  apply,
  cmdCreate,
  cmdStart,
  createGame,
  hashState,
  requireCultivate,
  type GameState,
} from '../src/index.ts';

function fresh(): GameState {
  let state = createGame({ seed: 'plan-b-100-years', contentVersion: CONTENT_VERSION, now: 0 });
  state = apply(state, cmdCreate, { age: 16, cultivation: 'xian' }, { content: CONTENT }).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  requireCultivate(state).lifeMax = 10_000;
  return state;
}

describe('方案 B 长局稳定性', () => {
  it('连续推进 100 年不崩溃、不破坏存档信封', () => {
    let state = fresh();
    const startYear = state.meta.year;
    state = apply(state, (ctx) => advanceCultivationTime(ctx, 3600), undefined, {
      content: CONTENT,
      now: () => 0,
    }).state;
    expect(state.meta.year - startYear).toBe(100);
    expect(state.meta.stateVersion).toBe(4);
    expect(state.meta.phase).toBe('play');
    expect(() => hashState(state)).not.toThrow();
    expect(state.domains).toHaveProperty('cave.disaster.activeId');
    expect(Number.isFinite((state.domains.cave as { foundation: number }).foundation)).toBe(true);
  });

  it('month=1 跨年触发年结与闭关年倍率，isolateWorld 不结算', () => {
    const cave = CONTENT.CAVE as {
      FOUNDATION_OUT: { id: string; per_year: number }[];
      PLANTS: { id: string; per_year?: number; monthlyYield?: number; output?: number }[];
    };
    const facility = cave.FOUNDATION_OUT[0]!;
    const plant = cave.PLANTS[0]!;
    const plantYear = plant.per_year ?? plant.monthlyYield ?? plant.output ?? 0;

    const prepare = (): GameState => {
      const state = fresh();
      state.meta.month = 12;
      state.meta.xun = XUN_PER_MONTH - 1;
      state.domains.cave = {
        ...(state.domains.cave as object),
        foundation: 100,
        facilities: { [facility.id]: { level: 2 } },
        plants: { [plant.id]: 1 },
      };
      requireCultivate(state).meditate = true;
      return state;
    };

    const settled = apply(prepare(), (ctx) => advanceCultivationTime(ctx, 1), undefined, {
      content: CONTENT,
      now: () => 0,
    });
    const expected = Math.round((facility.per_year * 2 + plantYear) * 1.2);
    expect(settled.state.meta.month).toBe(1);
    expect((settled.state.domains.cave as { foundation: number }).foundation).toBe(100 + expected);
    expect(
      settled.events.some((event) => event.type === 'log' && event.text.includes('仙窍年结')),
    ).toBe(true);

    const isolated = apply(
      prepare(),
      (ctx) => {
        ctx.isolateWorld = true;
        advanceCultivationTime(ctx, 1);
      },
      undefined,
      { content: CONTENT, now: () => 0 },
    );
    expect((isolated.state.domains.cave as { foundation: number }).foundation).toBe(100);
    expect(
      isolated.events.some((event) => event.type === 'log' && event.text.includes('仙窍年结')),
    ).toBe(false);
  });
});
