import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import { localNewsCountOf, localNewsOf, storyNewsRows } from '../src/index.ts';

describe('C2 地方短闻（只读 / 确定性）', () => {
  it('首批 12 条落在真实地点与真实人物上', () => {
    const rows = storyNewsRows(CONTENT);
    expect(rows).toHaveLength(12);
    expect(new Set(rows.map((row) => row.id)).size).toBe(12);
    expect(localNewsCountOf(CONTENT, 'qingyue')).toBe(12);
    const locations = new Set((CONTENT.LOCATIONS as { id: string }[]).map((row) => row.id));
    const npcs = new Set(
      [...(CONTENT.NPC_POOL as { id: string }[]), ...(CONTENT.NPC_EXT as { id: string }[])].map(
        (row) => row.id,
      ),
    );
    for (const row of rows) {
      expect(locations.has(row.place)).toBe(true);
      if (row.npcId) expect(npcs.has(row.npcId)).toBe(true);
      expect(row.text.length).toBeGreaterThan(10);
    }
  });

  it('同一年月地点取同一条，换月才可能换；无登记地点返回 null', () => {
    const view = { year: 388, month: 9 };
    const first = localNewsOf(view, CONTENT, 'tianji_market');
    const again = localNewsOf(view, CONTENT, 'tianji_market');
    expect(first).toEqual(again);
    expect(first?.place).toBe('tianji_market');
    expect(localNewsOf(view, CONTENT, 'not_a_place')).toBeNull();
    const different = Array.from(
      { length: 12 },
      (_, index) => localNewsOf({ year: 388, month: index + 1 }, CONTENT, 'tianji_market')?.id,
    );
    expect(new Set(different).size).toBeGreaterThan(1);
  });
});
