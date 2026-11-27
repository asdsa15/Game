import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/combat-heavy.json' with { type: 'json' };
import golden from '../golden/combat-heavy.json' with { type: 'json' };
import { stableStringify } from '@wendao/core';
import { verifyGoldenFile, type GoldenFile } from '../src/golden.ts';
import type { LegacyFixture } from '../src/legacy.ts';

describe('P2b combat-heavy 黄金样本', () => {
  it('60 帧战斗投影、日志与随机游标逐帧对齐', () => {
    const mismatches = verifyGoldenFile(fixture as LegacyFixture, golden as GoldenFile);
    if (mismatches.length) throw new Error(stableStringify(mismatches.slice(0, 5)));
    expect(mismatches).toHaveLength(0);
  });
});
