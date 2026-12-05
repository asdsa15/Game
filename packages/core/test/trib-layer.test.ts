import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, type GameState } from '../src/index.ts';
import {
  TRIB_LAYER_MAX,
  currentLayerRank,
  getTribLayerInfo,
  type TribLayer,
} from '../src/rules/trib-layer.ts';

const LAYERS = CONTENT.TRIB_LAYERS as TribLayer[];

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('F20 劫层', () => {
  it('内容表 10 层，覆盖五种天劫，rank 从 1 连续', () => {
    expect(LAYERS).toHaveLength(10);
    expect(new Set(LAYERS.map((row) => row.trib))).toEqual(
      new Set(['lei', 'shui', 'huo', 'feng', 'gu']),
    );
    const byTrib = new Map<string, number[]>();
    for (const row of LAYERS) {
      if (!byTrib.has(row.trib)) byTrib.set(row.trib, []);
      byTrib.get(row.trib)!.push(row.rank);
    }
    for (const ranks of byTrib.values()) {
      ranks.sort((a, b) => a - b);
      expect(ranks).toEqual(ranks.map((_, index) => index + 1));
    }
  });

  it('层数按已完成破境次数推进，且永远不超过上限', () => {
    expect(currentLayerRank(0, 3)).toBe(1);
    expect(currentLayerRank(1, 3)).toBe(2);
    expect(currentLayerRank(2, 3)).toBe(3);
    // 第 4 次回到第 1 层：三层循环，不会越界
    expect(currentLayerRank(3, 3)).toBe(1);
    expect(currentLayerRank(999, 3)).toBe(1); // 999 % 3 = 0 → 第 1 层
    expect(currentLayerRank(0, 0)).toBe(0);
  });

  it('单层天劫（故人关）只有一层，怎么算都在第 1 层', () => {
    for (const completed of [0, 1, 5, 99]) {
      expect(currentLayerRank(completed, 1)).toBe(1);
    }
  });

  it('getTribLayerInfo 只取该天劫下的层，且当前层与层数一致', () => {
    const state = fresh();
    const info = getTribLayerInfo(state, 'lei', CONTENT);
    expect(info.total).toBe(3);
    expect(info.current).toBe(1);
    expect(info.layer?.rank).toBe(1);
    expect(info.layers.every((row) => row.trib === 'lei')).toBe(true);

    const gu = getTribLayerInfo(state, 'gu', CONTENT);
    expect(gu.total).toBe(1);
    expect(gu.current).toBe(1);
  });

  it('未知天劫返回空视图，不抛错也不猜层', () => {
    const info = getTribLayerInfo(fresh(), 'not-a-trib', CONTENT);
    expect(info).toMatchObject({ trib: 'not-a-trib', total: 0, current: 0, layer: null });
  });

  it('劫层上限写死为 3，内容表多写也不会被采用', () => {
    expect(TRIB_LAYER_MAX).toBe(3);
    const padded = [
      ...LAYERS,
      ...Array.from({ length: 4 }, (_, index) => ({
        ...LAYERS[0]!,
        id: `extra_${index}`,
        rank: index + 4,
      })),
    ];
    const state = fresh();
    const info = getTribLayerInfo(state, 'lei', { ...CONTENT, TRIB_LAYERS: padded });
    expect(info.total).toBe(3);
    expect(info.layers.every((row) => row.rank <= TRIB_LAYER_MAX)).toBe(true);
  });

  it('每层的额外修为扣除都在 (0, 0.5]，叠上既有两档折扣也不会把修为清零', () => {
    for (const row of LAYERS) {
      expect(row.failMul).toBeGreaterThan(0);
      expect(row.failMul).toBeLessThanOrEqual(0.5);
    }
  });

  it('当前层的额外扣除系数为正：叠加后才真的多扣一档', () => {
    for (const completed of [0, 1, 2]) {
      const state = fresh();
      (state.domains.meta as Record<string, unknown>).tally = { breakCount: completed };
      const info = getTribLayerInfo(state, 'lei', CONTENT);
      expect(info.layer?.failMul ?? 0).toBeGreaterThan(0);
    }
  });
});
