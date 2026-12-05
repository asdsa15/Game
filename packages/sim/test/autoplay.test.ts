import { describe, expect, it } from 'vitest';
import { decide, makeRng, runAutoplay, runAutoplayBatch } from '../src/autoplay.ts';

describe('自动决策引擎', () => {
  it('同 seed 两次运行得到同一指纹（可复现是长局统计的前提）', () => {
    const a = runAutoplay({ seed: 'repro', maxSteps: 120 });
    const b = runAutoplay({ seed: 'repro', maxSteps: 120 });
    expect(a.stats.hash).toBe(b.stats.hash);
    expect(a.stats.steps).toBe(b.stats.steps);
  });

  it('不同 seed 会走出不同对局（否则批量统计无意义）', () => {
    const a = runAutoplay({ seed: 'seed-a', maxSteps: 120 });
    const b = runAutoplay({ seed: 'seed-b', maxSteps: 120 });
    expect(a.stats.hash).not.toBe(b.stats.hash);
  });

  it('会自动推进并产生可统计的结果', () => {
    const result = runAutoplay({ seed: 'progress', maxSteps: 200 });
    expect(result.stats.steps).toBeGreaterThan(0);
    expect(result.stats.xun).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(result.stats.realm)).toBe(true);
    expect(result.state.meta.phase).not.toBe('create');
  });

  it('批量入口返回与种子数等长的结果', () => {
    const results = runAutoplayBatch(['p1', 'p2', 'p3'], { maxSteps: 60 });
    expect(results).toHaveLength(3);
  });

  it('makeRng 是确定性的', () => {
    const a = makeRng('x');
    const b = makeRng('x');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('结局或垂死状态不再产生决策（避免死局空转）', () => {
    const result = runAutoplay({ seed: 'stop', maxSteps: 3 });
    const rng = makeRng('stop');
    if (result.state.meta.phase === 'over' || result.state.meta.phase === 'dying') {
      expect(decide(result.state, rng)).toBeNull();
    }
  });
});
