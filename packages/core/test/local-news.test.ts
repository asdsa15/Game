import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content/src/index.ts';
import { localNewsCountOf, localNewsOf, storyNewsRows } from '../src/index.ts';

describe('C2 地方短闻（只读 / 确定性）', () => {
  it('60 条分布在坊市 / 宗门庙宇 / 野外三类各 20，且都落在真实地点与真实人物上', () => {
    const rows = storyNewsRows(CONTENT);
    expect(rows).toHaveLength(60);
    expect(new Set(rows.map((row) => row.id)).size).toBe(60);
    expect(localNewsCountOf(CONTENT, 'qingyue')).toBe(29);
    const locations = CONTENT.LOCATIONS as { id: string; region: string; kind: string }[];
    const locationById = new Map(locations.map((row) => [row.id, row]));
    const npcs = new Set(
      [...(CONTENT.NPC_POOL as { id: string }[]), ...(CONTENT.NPC_EXT as { id: string }[])].map(
        (row) => row.id,
      ),
    );
    const outdoorKinds = new Set(['danger', 'spirit_land', 'cave', 'ruin']);
    const counts = { market: 0, sectTemple: 0, outdoor: 0 };
    for (const row of rows) {
      const location = locationById.get(row.place);
      expect(location).toBeDefined();
      expect(row.region).toBe(location?.region);
      if (row.npcId) expect(npcs.has(row.npcId)).toBe(true);
      expect(row.text.length).toBeGreaterThan(10);
      if (location?.kind === 'market') counts.market += 1;
      else if (location?.kind === 'sect' || location?.kind === 'temple') counts.sectTemple += 1;
      else if (location && outdoorKinds.has(location.kind)) counts.outdoor += 1;
    }
    expect(counts).toEqual({ market: 20, sectTemple: 20, outdoor: 20 });
    // 至少一半见闻不以玩家为中心（不出现第二人称）
    expect(rows.filter((row) => !row.text.includes('你')).length).toBeGreaterThanOrEqual(30);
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
