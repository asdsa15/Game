import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/combat-heavy.json' with { type: 'json' };
import golden from '../golden/combat-heavy.json' with { type: 'json' };
import { firstFieldDiffs, runLegacyGolden, runNewFixture } from '../src/golden.ts';
import type { LegacyFixture } from '../src/legacy.ts';

describe('combat-heavy 战斗样本', () => {
  it('旧回合模型黄金基线保持可复现', () => {
    const legacy = runLegacyGolden(fixture as LegacyFixture);
    expect(firstFieldDiffs(golden.frames, legacy.frames)).toEqual([]);
  });

  it('新战术时钟脚本同 seed 重放结果一致', () => {
    const a = runNewFixture(fixture as LegacyFixture);
    const b = runNewFixture(fixture as LegacyFixture);
    expect(a).toEqual(b);
    expect(a.frames).toHaveLength(60);
  });
});
