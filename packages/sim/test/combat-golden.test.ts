import { stableStringify } from '@wendao/core';
import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/combat-heavy.json' with { type: 'json' };
import golden from '../golden/combat-heavy.json' with { type: 'json' };
import tacticalGolden from '../golden/combat-tactical-clock.json' with { type: 'json' };
import {
  firstFieldDiffs,
  generateTacticalCombatGoldenFile,
  runLegacyGolden,
  runTacticalCombatGolden,
  type TacticalCombatGoldenFile,
} from '../src/golden.ts';
import type { LegacyFixture } from '../src/legacy.ts';

describe('combat-heavy 历史战斗样本', () => {
  it('旧回合模型黄金基线保持可复现', () => {
    const legacy = runLegacyGolden(fixture as LegacyFixture);
    expect(firstFieldDiffs(golden.frames, legacy.frames)).toEqual([]);
  });
});

describe('动态战斗强黄金基线', () => {
  it('固定 seed 与真实 CONTENT 的 22 步命令逐帧匹配已提交基线', () => {
    const expected = tacticalGolden as unknown as TacticalCombatGoldenFile;
    const actual = generateTacticalCombatGoldenFile();
    expect(expected.frames).toHaveLength(22);
    expect(expected.commands).toHaveLength(22);
    const diffs = firstFieldDiffs(expected, actual);
    if (diffs.length) {
      throw new Error(`动态战斗黄金基线已漂移：${stableStringify(diffs.slice(0, 3))}`);
    }
    expect(diffs).toEqual([]);
  });

  it('脚本确实覆盖打断、命令拒绝、移动、符箓、持续伤害与敌方释放', () => {
    const { frames } = runTacticalCombatGolden();
    expect(frames[0]?.intentQueue).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'charge', at: 10 })]),
    );
    expect(frames[2]?.noticeTail).toEqual(['距离不够（需中，当前远）']);
    expect(frames[3]?.logTail.join('\n')).toContain('蓄力被打断');
    expect(frames.some((frame) => frame.logTail.some((line) => line.includes('灼伤')))).toBe(true);
    expect(
      frames.some((frame) => frame.logTail.some((line) => line.includes('蓄力重剑·释放'))),
    ).toBe(true);
    expect(
      frames.some(
        (frame) =>
          frame.args &&
          typeof frame.args === 'object' &&
          'sub' in frame.args &&
          frame.args.sub === 'move',
      ),
    ).toBe(true);
    expect(
      frames.some(
        (frame) =>
          frame.args &&
          typeof frame.args === 'object' &&
          'sub' in frame.args &&
          frame.args.sub === 'tal',
      ),
    ).toBe(true);
    expect(frames.at(-1)).toMatchObject({ gamePhase: 'combat', phase: 'player', clock: 51 });
    expect(frames.at(-1)?.foe.hp).toBeGreaterThan(0);
  });
});
