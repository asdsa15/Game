import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdStartCombat,
  migrateState,
  type GameState,
} from '../src/index.ts';
import { beastPassiveFlags } from '../src/rules/beast-passive.ts';

const options = { content: CONTENT, now: () => 0 };

const beast = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  name: id,
  bond: 60,
  ...extra,
});

function fresh(rows: Record<string, unknown>[]): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      barn: rows,
      warBeast: 0,
      stones: 1000,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

const combatOf = (state: GameState): Record<string, unknown> =>
  ((state.domains.combat as Record<string, unknown>).combat as Record<string, unknown>) ?? {};

describe('灵兽序敏感被动（W4-4 收尾）', () => {
  it('四形态按阶给值：一阶与未进化全 0，蛟龙首击只在三阶', () => {
    expect(beastPassiveFlags(beast('huyao', { evol: 2 })).firstTurnDodge).toBeCloseTo(0.08);
    const yanque = beastPassiveFlags(beast('yanque', { evol: 2 }));
    expect(yanque.fleeBonus).toBeCloseTo(0.035);
    expect(yanque.speedTier).toBe(1);
    expect(beastPassiveFlags(beast('leiying', { evol: 2 })).firstStrikeLead).toBe(1);
    expect(beastPassiveFlags(beast('jiaolong', { evol: 3 })).surgeBonus).toBeCloseTo(0.2);

    for (const id of ['huyao', 'yanque', 'leiying', 'jiaolong'])
      expect(beastPassiveFlags(beast(id, { evol: 1 }))).toMatchObject({
        firstStrikeLead: 0,
        firstTurnDodge: 0,
        fleeBonus: 0,
        surgeBonus: 0,
      });
    expect(beastPassiveFlags(beast('jiaolong', { evol: 2 })).surgeBonus).toBe(0);
    expect(beastPassiveFlags(null).firstStrikeLead).toBe(0);
  });

  it('雷羽二阶把敌方首个意图推后一拍，一阶不推', () => {
    const start = (evol: number): GameState =>
      apply(fresh([beast('leiying', { evol })]), cmdStartCombat, undefined, options).state;
    expect(Number(combatOf(start(2)).foeNextAt)).toBe(11);
    expect(Number(combatOf(start(1)).foeNextAt)).toBe(10);
  });

  it('兴浪只对蛟龙三阶显化首击生效，用后不再触发', () => {
    const fight = (evol: number) => {
      let state = apply(
        fresh([beast('jiaolong', { evol })]),
        cmdStartCombat,
        undefined,
        options,
      ).state;
      let logs = '';
      for (let i = 0; i < 4; i += 1) {
        const result = apply(state, cmdCombatAction, { sub: 'attack' }, options);
        state = result.state;
        logs += result.events
          .filter((event) => event.type === 'log')
          .map((event) => String(event.text))
          .join('\n');
        if (state.meta.phase !== 'combat') break;
      }
      return { logs, state };
    };
    const third = fight(3);
    expect(third.logs).toContain('蛟龙腾身');
    expect(combatOf(third.state).beastSurgeUsed).toBe(true);
    expect(fight(2).logs).not.toContain('蛟龙腾身');
  });

  it('黄金路径 contentDraw:false 不写首回合闪避标记', () => {
    const golden = { ...options, contentDraw: false };
    let state = apply(
      fresh([beast('huyao', { evol: 2 })]),
      cmdStartCombat,
      undefined,
      golden,
    ).state;
    for (let i = 0; i < 6; i += 1) {
      const result = apply(state, cmdCombatAction, { sub: 'attack' }, golden);
      state = result.state;
      if (state.meta.phase !== 'combat') break;
    }
    expect(combatOf(state).beastDodgeUsed).toBeUndefined();
  });
});
