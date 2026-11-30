import { describe, expect, it } from 'vitest';
import { createGame, makeRng, type CmdCtx } from '../src/index.ts';
import { applyEffect } from '../src/rules/world.ts';
import { gameView } from '../src/state/view.ts';
import {
  alignedFavorDelta,
  alignedShopPrice,
  alignmentAxis,
  alignmentEndingId,
  alignmentFavorMultiplier,
  alignmentLabel,
  alignmentOf,
  alignmentShopMultiplier,
} from '../src/rules/alignment.ts';

describe('正魔阵营轴', () => {
  it('按功德减业力推导并钳制在 ±999', () => {
    expect(alignmentAxis(120, 20)).toBe(100);
    expect(alignmentAxis(2000, 0)).toBe(999);
    expect(alignmentAxis(0, 2000)).toBe(-999);
    expect(alignmentAxis(Number.NaN, 0)).toBe(0);
  });

  it('以 ±100 划分正道、中立与魔道', () => {
    expect([alignmentOf(100), alignmentOf(99), alignmentOf(-100)]).toEqual([
      'zheng',
      'neutral',
      'mo',
    ]);
    expect([alignmentLabel(100), alignmentLabel(0), alignmentLabel(-100)]).toEqual([
      '正道',
      '中立',
      '魔道',
    ]);
  });

  it('同偏好好感增益 20%，相反偏好衰减 20%', () => {
    expect(alignmentFavorMultiplier(100, 'zheng')).toBe(1.2);
    expect(alignmentFavorMultiplier(100, 'mo')).toBe(0.8);
    expect(alignmentFavorMultiplier(-100, 'mo')).toBe(1.2);
    expect(alignmentFavorMultiplier(-100, 'zheng')).toBe(0.8);
  });

  it('无偏好、中立阵营与临界值使用中性系数', () => {
    expect(alignmentFavorMultiplier(100, 'none')).toBe(1);
    expect(alignmentFavorMultiplier(99, 'zheng')).toBe(1);
    expect(alignmentShopMultiplier(99)).toBe(1);
  });

  it('商铺价按阵营浮动 5%', () => {
    expect(alignmentShopMultiplier(100)).toBe(0.95);
    expect(alignmentShopMultiplier(-100)).toBe(1.05);
    expect(alignmentShopMultiplier(0)).toBe(1);
  });

  it('两条阵营结局要求轴值与对应功业同时达标', () => {
    expect(alignmentEndingId(300, 300, 0)).toBe('zhengjue');
    expect(alignmentEndingId(300, 299, 0)).toBeNull();
    expect(alignmentEndingId(-300, 0, 300)).toBe('mojue');
    expect(alignmentEndingId(-300, 0, 299)).toBeNull();
  });

  it('普通结局不会被阵营结局条件误触发', () => {
    expect(alignmentEndingId(100, 100, 0)).toBeNull();
    expect(alignmentEndingId(-100, 0, 100)).toBeNull();
  });

  it('实际好感增益按偏好缩放，损失不被反向放大', () => {
    expect(alignedFavorDelta(100, 'zheng', 10)).toBeCloseTo(12);
    expect(alignedFavorDelta(100, 'mo', 10)).toBeCloseTo(8);
    expect(alignedFavorDelta(100, 'mo', -10)).toBe(-10);
  });

  it('实际商铺成交价按阵营系数取整', () => {
    expect(alignedShopPrice(100, 101)).toBe(96);
    expect(alignedShopPrice(-100, 100)).toBe(105);
    expect(alignedShopPrice(0, 101)).toBe(101);
  });

  it('世界效果实际按 NPC 偏好缩放好感', () => {
    const state = createGame({ seed: 'alignment', contentVersion: 'test', now: 0 });
    state.domains.npc = { npcs: { mentor: { met: true, fav: 0 } } };
    state.domains.shinto = { merit: 100, karma: 0 };
    const ctx: CmdCtx = {
      s: state,
      c: { NPC_POOL: [{ id: 'mentor', pref: 'zheng' }] },
      rng: makeRng(1),
      emit: () => {},
      now: () => 0,
    };
    applyEffect(ctx, { fav: 10 });
    expect(gameView(state).npcs).toMatchObject({ mentor: { fav: 12 } });
  });

  it('纯派生不修改输入', () => {
    const input = { merit: 200, karma: 50 };
    const before = { ...input };
    alignmentAxis(input.merit, input.karma);
    alignmentEndingId(150, input.merit, input.karma);
    expect(input).toEqual(before);
  });
});
