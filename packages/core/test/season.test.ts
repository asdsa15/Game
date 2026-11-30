import { describe, expect, it } from 'vitest';
import { createGame } from '../src/create.ts';
import { calendarLabel, seasonFactors, seasonOf } from '../src/rules/season.ts';

const meta = (month: number) => ({
  ...createGame({ seed: 'season', contentVersion: 'test' }).meta,
  month,
});

describe('季节循环', () => {
  it('按每三月推导春夏秋冬且跨年循环', () => {
    expect([1, 4, 7, 10, 13].map((month) => seasonOf({ ...meta(1), month }))).toEqual([
      '春',
      '夏',
      '秋',
      '冬',
      '春',
    ]);
  });

  it('春提高采集并降低材料价', () => {
    expect(seasonFactors(meta(3))).toMatchObject({ gather: 1.05, materialPrice: 0.95 });
  });

  it('夏提高疗伤，秋提高遇敌与掉落，冬改变外出与闭关', () => {
    expect(seasonFactors(meta(6))).toMatchObject({ heal: 1.1 });
    expect(seasonFactors(meta(9))).toMatchObject({ encounter: 1.05, drop: 1.05 });
    expect(seasonFactors(meta(12))).toMatchObject({ encounter: 0.95, secludedCultivation: 1.05 });
  });

  it('历法显示年·月·旬·季', () => {
    expect(calendarLabel({ ...meta(4), year: 388, xun: 2 })).toBe('388年·4月·3旬·夏');
  });

  it('季节纯推导且不写入存档', () => {
    const state = createGame({ seed: 'season', contentVersion: 'test' });
    const before = structuredClone(state);
    seasonFactors(state.meta);
    calendarLabel(state.meta);
    expect(state).toEqual(before);
    expect(state.domains).not.toHaveProperty('season');
  });
});
