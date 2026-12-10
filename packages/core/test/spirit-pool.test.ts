import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import {
  pickWeightedSpirit,
  spiritDefinitions,
  spiritSourceWeight,
  type SpiritSource,
} from '../src/rules/spirits.ts';

const SOURCES: SpiritSource[] = ['drop', 'shop', 'auction', 'dungeon', 'refine'];
const NEW_IDS = [
  'sp_crimson_blue_otter',
  'sp_ink_red_lizard',
  'sp_snow_golden_mantis',
  'sp_star_moth',
  'sp_violet_white_deer',
  'sp_yinyang_fish',
];

const ctx = { c: CONTENT } as never;
const rows = spiritDefinitions(ctx);

/** 固定步长扫满 [0,1)：累加边界归下一行的实现也能被覆盖。 */
function sweep(source: SpiritSource): string[] {
  // 与 drawSpirit 同口径：refine 只从「可炼制（有 recipe）或本命」的池子里抽。
  const pool =
    source === 'refine' ? rows.filter((row) => !!row.recipe || row.natal) : rows;
  const ids = new Set<string>();
  for (let i = 0; i < 2000; i += 1) {
    const picked = pickWeightedSpirit(pool, source, i / 2000);
    if (picked) ids.add(picked.id);
  }
  return [...ids];
}

describe('W6-2 灵虫刷新池权重', () => {
  it('66 只全部在抽取池内：五源并集覆盖整张表', () => {
    expect(rows).toHaveLength(66);
    const union = new Set<string>();
    for (const source of SOURCES) for (const id of sweep(source)) union.add(id);
    expect(union.size).toBe(66);
    const missing = rows.filter((row) => !union.has(row.id)).map((row) => row.id);
    expect(missing).toEqual([]);
  });

  it('每个来源池总权重为正，且 refine 只含可炼制灵虫', () => {
    for (const source of SOURCES) {
      const total = rows.reduce((sum, row) => sum + spiritSourceWeight(row, source), 0);
      expect(total, `${source} 池总权重`).toBeGreaterThan(0);
      expect(sweep(source).length, `${source} 可抽出种类`).toBeGreaterThan(0);
    }
    const refineIds = new Set(sweep('refine'));
    const recipeIds = rows.filter((row) => row.recipe || row.natal).map((row) => row.id);
    for (const id of refineIds) expect(recipeIds).toContain(id);
  });

  it('新增 6 只：四源权重归一到 1，且至少在两个来源可抽到', () => {
    for (const id of NEW_IDS) {
      const row = rows.find((item) => item.id === id);
      expect(row, `${id} 未进入 SPIRITS`).toBeTruthy();
      const sources = row!.spirit_sources ?? {};
      const sum =
        Number(sources.cave ?? 0) +
        Number(sources.market ?? 0) +
        Number(sources.expedition ?? 0) +
        Number(sources.ritual ?? 0);
      expect(sum, `${id} 四源权重和`).toBeCloseTo(1, 5);
      const reachable = SOURCES.filter((source) => spiritSourceWeight(row!, source) > 0).length;
      expect(reachable, `${id} 可达来源数`).toBeGreaterThanOrEqual(2);
      expect(sweep('drop').includes(id) || sweep('shop').includes(id)).toBe(true);
    }
  });
});