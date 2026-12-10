import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import {
  HIGH_COMBAT_MIN_REALM,
  highCombatCategoryFor,
} from '../src/rules/high-combat-text.ts';

const rows = (): Record<string, unknown>[] => CONTENT.HIGH_COMBAT_TEXT as Record<string, unknown>[];

describe('高阶战斗描述池（增量文本第二批）', () => {
  it('表结构：24 条 = 四类 × 六条，境界只挂金丹及以上', () => {
    expect(rows()).toHaveLength(24);
    const byCat = new Map<string, number>();
    for (const row of rows()) {
      const cat = String(row.category);
      byCat.set(cat, (byCat.get(cat) ?? 0) + 1);
      expect(Number(row.realm)).toBeGreaterThanOrEqual(4);
      expect(Number(row.realm)).toBeLessThanOrEqual(6);
      expect(String(row.text).length).toBeGreaterThan(12);
      expect(String(row.id)).toMatch(/^hct_[a-z]+_\d+$/);
    }
    expect([...byCat.keys()].sort()).toEqual(['break', 'guard', 'press', 'slay']);
    for (const count of byCat.values()) expect(count).toBe(6);
  });

  it('每类每境各两条，金丹 8 / 道胎 8 / 真君 8', () => {
    const per = new Map<string, number>();
    for (const row of rows()) {
      const key = `${String(row.category)}:${String(row.realm)}`;
      per.set(key, (per.get(key) ?? 0) + 1);
    }
    for (const cat of ['press', 'break', 'guard', 'slay']) {
      for (const realm of [4, 5, 6]) expect(per.get(`${cat}:${realm}`)).toBe(2);
    }
  });

  it('类别判定：斩敌 > 破防 > 先手压制，无伤不出句', () => {
    expect(HIGH_COMBAT_MIN_REALM).toBe(4);
    expect(highCombatCategoryFor({ foeHp: 0, damage: 30, foeHpMax: 100, gap: 0 })).toBe('slay');
    expect(highCombatCategoryFor({ foeHp: 60, damage: 40, foeHpMax: 100, gap: 0 })).toBe('break');
    expect(highCombatCategoryFor({ foeHp: 60, damage: 5, foeHpMax: 100, gap: 1 })).toBe('press');
    expect(highCombatCategoryFor({ foeHp: 60, damage: 5, foeHpMax: 100, gap: 0 })).toBeNull();
    expect(highCombatCategoryFor({ foeHp: 60, damage: 0, foeHpMax: 100, gap: 2 })).toBeNull();
  });
});