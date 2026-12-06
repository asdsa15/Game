import { describe, expect, it } from 'vitest';
import { apply, commandOf, createGame, type GameState } from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';

/**
 * 战斗节奏回归（《战斗与经济优化方案》§6.1 的延伸）。
 *
 * 这里守的是**结构**而不是具体数值：
 * - 敌人单招伤害不应接近或超过玩家满血（那是秒杀，不是压力）
 * - 玩家在一个敌人间隔内应至少能出手一次（否则节奏塌成单向）
 * - 同境界敌人的 rank 不应触发位格压制（gapMul 的 gap>=1 档）
 *
 * 刻意不断言 TTK 落在某个区间：那要先定口径（§6.3），否则调个数值就红。
 */
describe('战斗节奏结构', () => {
  it('同境界敌人的 rank 不触发位格压制', () => {
    const rows = (CONTENT as Record<string, unknown>).FOE_BASE as Record<string, unknown>[];
    for (const row of rows) {
      // rank = 境界起始 rank，gap 才会落在 0；差 1 档就会让玩家伤害只剩 45%
      expect(Number(row.rank)).toBe(Number(row.realm) * 6);
    }
  });

  it('敌人战力与境界战力同量级（ratio 不贴 0.35 下限）', () => {
    const rows = (CONTENT as Record<string, unknown>).FOE_BASE as Record<string, unknown>[];
    const realms = (CONTENT as Record<string, unknown>).XIAN_REALMS as Record<string, unknown>[];
    for (const row of rows) {
      const realmPower = Number(realms[Number(row.realm)]?.power ?? 1);
      const foePower = Number(row.power);
      // ratio = sqrt(玩家/敌人)：敌人战力超过境界战力 2 倍时 ratio < 0.7，伤害被放大约 1.4 倍
      const ratio = Math.sqrt(realmPower / Math.max(1, foePower));
      expect(ratio).toBeGreaterThan(0.7);
    }
  });

  it('敌人单招伤害不秒杀玩家满血（抽象冒烟）', () => {
    const opts = { content: CONTENT, now: () => 0 };
    const metaOf = (state: GameState): Record<string, unknown> =>
      ((state.domains as Record<string, unknown>).meta as Record<string, unknown>) ?? {};
    let s: GameState = createGame({ seed: 'pace', contentVersion: '0.1.0', now: 0 });
    s = apply(s, commandOf('create')!, {}, opts).state;
    s = apply(s, commandOf('start')!, undefined, opts).state;
    s = apply(s, commandOf('start-combat')!, undefined, opts).state;
    const hp0 = Number(metaOf(s).hp ?? 100);
    let prev = hp0;
    let singleMax = 0;
    for (let k = 0; k < 12; k++) {
      const res = apply(s, commandOf('combat-wait')!, undefined, opts);
      s = res.state;
      const hp = Number(metaOf(s).hp ?? 0);
      if (hp < prev) singleMax = Math.max(singleMax, prev - hp);
      prev = hp;
      if (s.meta.phase !== 'combat') break;
    }
    // 单招超过满血 60% 意味着两下必死，玩家没有操作空间
    expect(singleMax).toBeLessThan(hp0 * 0.6);
  });
});
