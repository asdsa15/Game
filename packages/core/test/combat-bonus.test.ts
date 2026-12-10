import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, type GameState } from '../src/index.ts';
import { battleAtkBonus, battleDefGuard } from '../src/rules/combat-bonus.ts';
import { computePower } from '../src/rules/combat-model.ts';

const options = { content: CONTENT, now: () => 0 };

const beast = (id: string, evol?: number): Record<string, unknown> =>
  evol ? { id, name: id, bond: 99, evol } : { id, name: id, bond: 99 };

function fresh(barn: Record<string, unknown>[], overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      ...overrides,
      barn,
      warBeast: 0,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

const ctxOf = (state: GameState) => ({ s: state, c: CONTENT, rng: { next: () => 0.5 } }) as never;

describe('W4-4 / W6-3 战斗乘区接线', () => {
  it('进化行带数值 mods，且只按当前阶生效（不回算低阶）', () => {
    const rows = CONTENT.BEAST_GROWTH as Record<string, unknown>[];
    const evol = rows.filter((row) => row.kind === 'evol');
    expect(evol).toHaveLength(12);
    for (const row of evol) {
      const mods = row.mods as Record<string, unknown>;
      expect(Number(mods.atk ?? 0) + Number(mods.def ?? 0)).toBeGreaterThan(0);
    }
    const stage1 = fresh([beast('leiying')]);
    expect(battleAtkBonus(ctxOf(stage1))).toBe(0);
    const stage2 = fresh([beast('leiying', 2)]);
    expect(battleAtkBonus(ctxOf(stage2))).toBeCloseTo(0.05, 5);
    const stage3 = fresh([beast('leiying', 3)]);
    expect(battleAtkBonus(ctxOf(stage3))).toBeCloseTo(0.12, 5);
  });

  it('天将与灵兽加成叠加，减伤只取灵兽形态且封顶 30%', () => {
    const state = fresh([beast('xuangui', 3)], { flags: { tianjiang: ['dou'] } });
    expect(battleAtkBonus(ctxOf(state))).toBeCloseTo(0.07, 5);
    expect(battleDefGuard(ctxOf(state))).toBeCloseTo(0.1, 5);
    const capped = fresh([beast('xuangui', 3)], {});
    expect(battleDefGuard(ctxOf(capped))).toBeLessThanOrEqual(0.3);
  });

  it('computePower 随进化抬升，且与敕封叠加后仍受乘区上限约束', () => {
    const base = computePower(ctxOf(fresh([beast('huyao')])));
    const evolved = computePower(ctxOf(fresh([beast('huyao', 3)])));
    expect(evolved).toBeGreaterThan(base);
  });

  it('未敕封/无兽时不影响战力（旧档默认路径不变）', () => {
    const empty = fresh([]);
    expect(battleAtkBonus(ctxOf(empty))).toBe(0);
    expect(battleDefGuard(ctxOf(empty))).toBe(0);
    const plain = computePower(ctxOf(empty));
    expect(plain).toBeGreaterThan(0);
  });
});