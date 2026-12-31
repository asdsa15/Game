import { describe, expect, it } from 'vitest';
import { createBreakTrial, stepBreakTrial } from '../src/rules/break-trial.ts';

describe('C4 · 大境界亲自过关试炼（§3.3）', () => {
  it('两次凶险连求进：4 进展 / 2 失稳，按「先败后成」判败', () => {
    let s = createBreakTrial({ risks: ['peril', 'peril', 'steady'] });
    s = stepBreakTrial(s, 'push');
    expect(s.status).toBe('ongoing');
    s = stepBreakTrial(s, 'push');
    expect(s.progress).toBe(4);
    expect(s.instability).toBe(2);
    expect(s.status).toBe('fail');
  });

  it('先求进后用准备稳行：3 进展 / 1 失稳，过关', () => {
    let s = createBreakTrial({ risks: ['peril', 'peril', 'steady'], prepCount: 1 });
    s = stepBreakTrial(s, 'push');
    s = stepBreakTrial(s, 'steady');
    expect(s.progress).toBe(3);
    expect(s.instability).toBe(1);
    expect(s.status).toBe('success');
  });

  it('有温养或照应护法时抵消 1 次失稳并过关', () => {
    let s = createBreakTrial({ risks: ['peril', 'peril', 'steady'], hasWarmthOrFavor: true });
    s = stepBreakTrial(s, 'push');
    s = stepBreakTrial(s, 'push');
    expect(s.mitigationLeft).toBe(0);
    expect(s.instability).toBe(1);
    expect(s.status).toBe('success');
  });

  it('主动收功保留九成修为', () => {
    let s = createBreakTrial({ risks: ['peril', 'peril', 'steady'] });
    s = stepBreakTrial(s, 'retreat');
    expect(s.status).toBe('retreat');
    expect(s.keepXiuweiRatio).toBe(0.9);
  });
});
