import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { apply, cmdWorldAction, migrateState, toLegacyView, type GameState } from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };

const beast = (id: string): Record<string, unknown> => ({ id, name: id, bond: 60 });

function fresh(
  barn: Record<string, unknown>[],
  overrides: Record<string, unknown> = {},
): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides, barn, warBeast: 0 },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, options);
}

const view = (state: GameState): Record<string, unknown> =>
  toLegacyView(state) as Record<string, unknown>;
/** 兽阵存 meta.flags.beastFormation（不新增 beasts 域键，避免黄金 stateHash 漂移）。 */
const formationOf = (state: GameState): string =>
  String((view(state).flags as Record<string, unknown> | undefined)?.beastFormation ?? '');

describe('W6-2 兽阵消费', () => {
  it('表结构：24 套 = 六阵 × 四档，阵位皆 3，加成按档递增', () => {
    const rows = CONTENT.BEAST_FORMATION as Record<string, unknown>[];
    expect(rows).toHaveLength(24);
    expect(new Set(rows.map((row) => row.id)).size).toBe(24);
    const turns = [...new Set(rows.map((row) => Number(row.turn)))].sort((a, b) => a - b);
    expect(turns).toEqual([1, 2, 4, 6]);
    for (const row of rows) {
      expect(Number(row.slots)).toBe(3);
      expect(Number((row.bonus as Record<string, unknown>).power)).toBeGreaterThan(0);
    }
    const byTurn = turns.map((turn) =>
      Number(
        (rows.find((row) => Number(row.turn) === turn)!.bonus as Record<string, unknown>).power,
      ),
    );
    expect(byTurn).toEqual([...byTurn].sort((a, b) => a - b));
  });

  it('兽数不足阵位时拒绝布阵，齐备后可布且写入状态', () => {
    expect(() => run(fresh([beast('huyao')]), 'do_beastformation', ['formation_dou_1'])).toThrow(
      /兽数不足/,
    );
    const ok = run(
      fresh([beast('huyao'), beast('jiaolong'), beast('shixiong')]),
      'do_beastformation',
      ['formation_dou_1'],
    );
    expect(formationOf(ok.state)).toBe('formation_dou_1');
    expect(() =>
      run(fresh([beast('huyao'), beast('jiaolong'), beast('shixiong')]), 'do_beastformation', [
        'formation_nope',
      ]),
    ).toThrow(/没有这路兽阵/);
  });

  it('布阵后 rule 层妖力上浮，散阵回到原值', async () => {
    const { beastPower } = await import('../src/rules/companions.ts');
    const state = fresh([beast('huyao'), beast('jiaolong'), beast('shixiong')], { beastPower: 1 });
    const read = (s: GameState): number => beastPower({ s, c: CONTENT } as never);
    const before = read(state);
    const formed = run(state, 'do_beastformation', ['formation_dou_1']);
    expect(read(formed.state)).toBeCloseTo(before * 1.04, 5);
    const dispersed = run(formed.state, 'do_beastformation', ['']);
    expect(read(dispersed.state)).toBeCloseTo(before, 5);
  });
});
