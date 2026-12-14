import { describe, expect, it } from 'vitest';
import { runCohortComparison } from '../src/index.ts';

describe('Feat-4 · 100 世四流派对照数值校准', () => {
  it('100 世四流派对照：纯堆修为在筑基/紫府/金丹三关前明确卡住，均衡路线突破显著更高', () => {
    const report = runCohortComparison({ livesPerPath: 25, maxSteps: 240 });
    expect(report.totalLives).toBe(100);

    const pureXiuwei = report.aggregates['pure-xiuwei'];
    const balancedXian = report.aggregates['balanced-xian'];
    const pureShen = report.aggregates['pure-shen'];
    const both = report.aggregates.both;

    // 1. 纯堆修为对照组：不读道书、不买功法、不走横向系统，必须被卡在金丹之前（甚至紫府之前）
    expect(pureXiuwei.jindanOrHigherRate).toBe(0);
    expect(pureXiuwei.maxXRealmSeen).toBeLessThanOrEqual(3);

    // 2. 均衡仙道：能突破并稳定高于纯堆修为对照组
    expect(balancedXian.avgMaxXRealm).toBeGreaterThan(pureXiuwei.avgMaxXRealm);
    expect(balancedXian.zifuOrHigherRate).toBeGreaterThan(pureXiuwei.zifuOrHigherRate);

    // 3. 纯神道：能推进神道柱位与神性点数
    expect(pureShen.avgMaxPillar).toBeGreaterThan(0);
    expect(pureShen.avgShenxingPoints).toBeGreaterThan(0);

    // 4. 仙神双修：既推进仙道境界，也在三关中累积神性
    expect(both.avgMaxXRealm).toBeGreaterThanOrEqual(1);
    expect(both.avgShenxingPoints).toBeGreaterThan(0);
  }, 120_000);
});
