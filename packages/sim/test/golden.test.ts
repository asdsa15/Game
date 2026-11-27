import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/xian-early.json' with { type: 'json' };
import golden from '../golden/xian-early.json' with { type: 'json' };
import { stableStringify } from '@wendao/core';
import {
  compareGoldenRuns,
  runLegacyGolden,
  runNewFixture,
  verifyGoldenFile,
  type GoldenFile,
} from '../src/golden.ts';
import type { LegacyFixture } from '../src/legacy.ts';

const legacyFixture = fixture as LegacyFixture;
const baseline = golden as GoldenFile;

describe('P2a xian-early 黄金样本', () => {
  it('基线固定为 200 帧', () => {
    expect(baseline.frames).toHaveLength(200);
  });

  it('新内核与旧引擎逐帧状态、日志尾部一致，且基线未漂移', () => {
    const mismatches = verifyGoldenFile(legacyFixture, baseline);
    if (mismatches.length) {
      throw new Error(`黄金样本不一致：${stableStringify(mismatches.slice(0, 3))}`);
    }
    expect(mismatches).toEqual([]);
  });

  it('新内核双跑：状态、事件日志与随机游标完全一致', () => {
    const a = runNewFixture(legacyFixture);
    const b = runNewFixture(legacyFixture);
    expect(compareGoldenRuns(a, b)).toEqual([]);
  });

  it('旧引擎基线双跑稳定，rngState 单独记录供诊断', () => {
    const a = runLegacyGolden(legacyFixture);
    const b = runLegacyGolden(legacyFixture);
    expect(compareGoldenRuns(a, b)).toEqual([]);
    expect(a.frames.every((frame) => Number.isInteger(frame.rngState))).toBe(true);
  });
});
