import { describe, expect, it } from 'vitest';
import {
  combatPower as computePower,
  createGame,
  CULTIVATE_DEFAULTS,
  makeRng,
  type CmdCtx,
} from '../src/index.ts';

const content = {
  XIAN_REALMS: [{ id: 'lianqi', idx: 0, power: 100 }],
  BODIES: [{ id: 'plain', pow: 1 }],
  ROOTS: {},
  DAOTRACE_CAP: { lianqi: 1000 },
  TITLES: [
    {
      id: 't_power',
      name: '战力称号',
      condition: { type: 'age', target: 'age', value: 16 },
      bonus: { kind: 'power', pct: 0.1 },
    },
  ],
  CODEX: [
    {
      groupId: 'cx_power',
      name: '战力共鸣',
      kind: 'turn',
      members: ['a'],
      pointPer: 5,
      bonus: { kind: 'power', pct: 0.1 },
    },
  ],
};

function ctx(traces = 100): CmdCtx {
  const state = createGame({ seed: 'bonus', contentVersion: 'test', now: 0 });
  state.domains.cultivate = {
    ...structuredClone(CULTIVATE_DEFAULTS),
    xRealm: 0,
    xStage: 0,
    daotong: 'huo',
  };
  state.domains.meta = {
    titles: { owned: ['t_power'], worn: 't_power' },
    hp: 100,
    hpMax: 100,
    mp: 100,
    mpMax: 100,
    stEquip: [],
  };
  state.domains.encounter = { relics: ['leiyuan_ding'] };
  state.domains.daotrace = {
    traces: { huo: traces },
    main: 'huo',
    sub: null,
    mainReadyTurn: 0,
    subReadyTurn: 0,
  };
  state.domains.codex = { seen: { a: 1 } };
  return { s: state, c: structuredClone(content), rng: makeRng(1), emit: () => {}, now: () => 0 };
}

describe('战斗乘区顺序', () => {
  it('道痕、遗物、共鸣与称号独立相乘', () => {
    expect(computePower(ctx())).toBe(Math.round(4 * 1.1 * 1.05 * 1.1 * 1.1));
  });

  it('总战力乘区封顶 4 倍', () => {
    const value = ctx(1000);
    const titles = value.c.TITLES as { bonus: { pct: number } }[];
    titles[0]!.bonus.pct = 5;
    expect(computePower(value)).toBe(16);
  });

  it('未选道脉不生效', () => {
    const value = ctx();
    value.s.domains.daotrace = {
      traces: { huo: 1000 },
      main: null,
      sub: null,
      mainReadyTurn: 0,
      subReadyTurn: 0,
    };
    expect(computePower(value)).toBe(Math.round(4 * 1.05 * 1.1 * 1.1));
  });
});
