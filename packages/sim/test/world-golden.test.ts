import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { stableStringify } from '@wendao/core';
import { verifyGoldenFile, type GoldenFile } from '../src/golden.ts';
import type { LegacyFixture } from '../src/legacy.ts';

const names = [
  'xian-mid',
  'xian-late',
  'shen',
  'both',
  'economy-heavy',
  'encounter-heavy',
  'ending',
];

describe('P2c 世界域黄金样本', () => {
  for (const name of names) {
    it(`${name} 逐帧状态、日志与随机游标对齐`, () => {
      const fixture = JSON.parse(
        fs.readFileSync(
          fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url)),
          'utf8',
        ),
      ) as LegacyFixture;
      const golden = JSON.parse(
        fs.readFileSync(fileURLToPath(new URL(`../golden/${name}.json`, import.meta.url)), 'utf8'),
      ) as GoldenFile;
      const mismatches = verifyGoldenFile(fixture, golden);
      if (mismatches.length) throw new Error(`${name}: ${stableStringify(mismatches.slice(0, 3))}`);
      expect(mismatches).toHaveLength(0);
    });
  }
});
