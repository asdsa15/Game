import { describe, expect, it } from 'vitest';
import { runAutoplayBatch } from '../src/autoplay.ts';

/**
 * 自动对局的分布冒烟测试（第 4 周 100 世模拟的先行版本）。
 *
 * 这里**不**断言胜率或 TTK 落在某个区间：那需要先定死口径、再由 check:balance 守，
 * 否则只会写出一条「今天能过、明天调个数值就红」的脆弱断言。
 * 本测试只守三件不会因调参而变的事：能跑、可复现、结果有区分度。
 */
describe('自动对局分布', () => {
  it('20 局都能跑起来并产出统计', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => 'dist-' + i);
    const results = runAutoplayBatch(seeds, { maxSteps: 300 });
    expect(results).toHaveLength(20);
    for (const r of results) {
      expect(r.stats.steps).toBeGreaterThan(0);
      expect(r.stats.hash).toMatch(/^[0-9a-f]+$/);
      expect(r.state.meta.phase).not.toBe('create');
    }
  });

  it('同 seed 批量重跑得到完全相同的指纹序列', () => {
    const seeds = ['repro-1', 'repro-2', 'repro-3'];
    const a = runAutoplayBatch(seeds, { maxSteps: 80 }).map((r) => r.stats.hash);
    const b = runAutoplayBatch(seeds, { maxSteps: 80 }).map((r) => r.stats.hash);
    expect(a).toEqual(b);
  });

  it('不同种子走出不同结局（否则批量统计没有区分度）', () => {
    const seeds = Array.from({ length: 10 }, (_, i) => 'vary-' + i);
    const hashes = new Set(runAutoplayBatch(seeds, { maxSteps: 120 }).map((r) => r.stats.hash));
    expect(hashes.size).toBeGreaterThan(1);
  });

  it('战斗统计自洽：胜场不超过场次，平均动作数为非负数', () => {
    const results = runAutoplayBatch(['self-1', 'self-2'], { maxSteps: 200 });
    for (const r of results) {
      expect(r.stats.combatWins).toBeLessThanOrEqual(r.stats.combats);
      expect(r.stats.avgCombatActions).toBeGreaterThanOrEqual(0);
    }
  });
});
