import { describe, expect, it } from 'vitest';
import {
  calcGap,
  resolveCombo,
  resolveDamage,
  resolveShi,
  resolveTalisman,
  type CombatState,
} from '../src/index.ts';

const gapCases = [
  [-2, 0, 0, 1],
  [-1, 0, 0, 1],
  [0, 0, 0, 1],
  [1, 0, 0, 0.45],
  [2, 0, 0, 0.15],
  [3, 0, 0, 0.15],
  [1, 0, 1, 1],
  [2, 0, 1, 0.45],
  [3, 0, 1, 0.15],
  [0, 2, 0, 0.75],
  [0, -2, 0, 1.3],
  [1, 2, 0, 0.45],
  [-1, -2, 0, 1.3],
  [2, -2, 0, 1.3],
  [1, -2, 0, 1.3],
  [0, 1, 0, 1],
] as const;

describe('calcGap 位格压制', () => {
  it.each(gapCases)('gap=%i diff=%i cut=%i → %f', (gap, diff, cut, mult) => {
    expect(calcGap({ gap, diff, gapCut: cut }).mult).toBe(mult);
  });
});

const comboRows = [
  { id: 'c', name: '丙', prev: '上一招', cur: '本招', cond: 'hpLow', fx: { mul: 1.2 } },
  { id: 'b', name: '乙', prevKind: 'sword', curKind: 'sword', cond: 'foeBurn', fx: { mul: 1.3 } },
  { id: 'd', name: '丁', prev: '上一招', cur: '本招', cond: 'wasGuard', fx: { mul: 1.1 } },
];
const seqRow = { id: 'a', name: '甲', prev: '上一招', cur: '本招', cond: 'seq', fx: { mul: 1.5 } };
const comboCases = [
  ['本招', 'normal', {}, 0.8, 4, 4, undefined, 'a'],
  ['本招', 'normal', {}, 0.8, 8, 0, undefined, 'a'],
  ['本招', 'normal', {}, 0.8, 10, 0, undefined, 'a'],
  ['本招', 'normal', {}, 0.8, 11, 0, undefined, null],
  ['本招', 'normal', {}, 0.8, 4, undefined, undefined, null],
  ['本招', 'normal', {}, 0.8, 4, 5, undefined, null],
  ['本招', 'normal', {}, 0.4, 0, 0, undefined, 'c'],
  ['本招', 'sword', { effects: { me: [], foe: [{ type: 'burn' }] } }, 0.8, 8, 0, undefined, 'b'],
  ['本招', 'sword', { effects: { me: [], foe: [{ type: 'burn' }] } }, 0.8, 11, 0, undefined, null],
  ['本招', 'sword', { effects: { me: [], foe: [] } }, 0.8, 0, 0, undefined, null],
  [
    '本招',
    'normal',
    { effects: { me: [{ type: 'defending', endAt: 11 }], foe: [] } },
    0.8,
    6,
    6,
    0,
    'd',
  ],
  [
    '本招',
    'normal',
    { effects: { me: [{ type: 'defending', endAt: 11 }], foe: [] } },
    0.8,
    10,
    10,
    0,
    'd',
  ],
  [
    '本招',
    'normal',
    { effects: { me: [{ type: 'defending', endAt: 12 }], foe: [] } },
    0.8,
    11,
    11,
    0,
    null,
  ],
  ['本招', 'normal', { effects: { me: [], foe: [] } }, 0.8, 6, 6, 0, null],
  [
    '本招',
    'normal',
    { effects: { me: [{ type: 'defending', endAt: 10 }], foe: [] } },
    0.8,
    10,
    10,
    0,
    null,
  ],
  ['别招', 'normal', {}, 0.8, 0, 0, undefined, null],
  ['本招', 'normal', {}, 0.7, 0, 0, undefined, null],
  ['本招', 'normal', {}, 0.71, 0, 0, undefined, null],
] as const;

describe('resolveCombo 杀招链', () => {
  it.each(comboCases)(
    '%s/%s 状态=%j hp=%f at=%i prevAt=%i guardAt=%j → %s',
    (name, kind, state, hpRatio, at, prevAt, guardAt, expected) => {
      const combat = {
        clock: at,
        round: 999,
        prevSkillName: '上一招',
        prevSkillAt: prevAt,
        prevSkillRound: 0,
        lastGuardAt: guardAt,
        lastGuardRound: 0,
        ...state,
      } as CombatState;
      expect(
        resolveCombo(expected === 'a' ? [...comboRows, seqRow] : comboRows, {
          name,
          kind,
          combat,
          hpRatio,
          at,
          round: 0,
          prevRound: 0,
          lastGuardRound: 0,
        })?.id ?? null,
      ).toBe(expected);
    },
  );

  it('旧 round 字段不能替代缺失的 clock 时间戳', () => {
    const combat = {
      clock: 0,
      round: 0,
      prevSkillName: '上一招',
      prevSkillRound: 0,
    } as CombatState;
    expect(
      resolveCombo([seqRow], { name: '本招', kind: 'normal', combat, hpRatio: 0.8 }),
    ).toBeNull();
  });
});

const shiCases = Array.from({ length: 16 }, (_, i) => ({
  layers: (i % 4) + 1,
  foeMax: 100 + i * 10,
  mult: [0.15, 0.45, 1, 1.3][i % 4] ?? 1,
  shred: i % 2,
  shredV: 0.2,
  guard: i % 3 === 0 ? 0.4 : 0,
  buff: i % 5 === 0 ? 1.3 : 1,
}));

describe('resolveShi 势反震', () => {
  it.each(shiCases)('层数=$layers 敌血=$foeMax 压制=$mult', (input) => {
    const result = resolveShi(input);
    let expected = Math.round(input.foeMax * 0.18 * input.layers * input.mult * input.buff);
    if (input.shred) expected = Math.round(expected * 1.2);
    if (input.guard) expected = Math.round(expected * 0.6);
    expect(result.damage).toBe(expected);
    expect(result.guardConsumed).toBe(input.guard);
  });
});

const talismanCases = Array.from({ length: 16 }, (_, i) => ({
  id: i % 2 ? 'fuLei' : 'fuHuo',
  ratio: 0.5 + (i % 8) * 0.2,
  foeMax: 100 + i * 20,
  mult: [0.15, 0.45, 1, 1.3][i % 4] ?? 1,
  fate: i % 3 === 0 ? 1.3 : 1,
  buff: i % 4 === 0 ? 1.3 : 1,
  realmMul: i % 2 ? 0.8 : 1.2,
  shred: i % 2,
  shredV: 0.2,
  guard: i % 3 === 0 ? 0.4 : 0,
  burn: i % 5,
}));

describe('resolveTalisman 符箓乘区', () => {
  it.each(talismanCases)('符=$id 敌血=$foeMax 灼烧=$burn', (input) => {
    const row =
      input.id === 'fuLei'
        ? {
            id: 'fuLei',
            name: '雷符',
            kind: 'atk',
            v: 1.3,
            el: 'thunder',
            effect: { type: 'interrupt' },
          }
        : {
            id: 'fuHuo',
            name: '火符',
            kind: 'atk',
            v: 0.9,
            el: 'fire',
            effect: { type: 'burn', turns: 2, mul: 1 },
          };
    const result = resolveTalisman(row, input);
    expect(result.damage).toBeGreaterThan(0);
    expect(result.kind).toBe('atk');
    expect(result.interrupt).toBe(input.id === 'fuLei');
    expect(result.burnConsumed).toBe(input.burn > 0 ? 1 : 0);
  });
});

const damageCases = Array.from({ length: 16 }, (_, i) => ({
  ratio: 0.2 + (i % 8) * 0.3,
  foeMax: 80 + i * 30,
  base: [0.19, 0.21, 0.26, 0.3][i % 4] ?? 0.19,
  mult: [0.15, 0.45, 1, 1.3][i % 4] ?? 1,
  ke: i % 2 ? 1.3 : 0.85,
  atk: (i % 3) * 0.1,
  fate: i % 2 ? 1.3 : 1,
  buff: i % 4 === 0 ? 1.3 : 1,
  pre: i % 5 === 0 ? 1.8 : 1,
  deflect: (i % 6) * 0.1,
  observed: i % 7 === 0,
  shred: i % 2,
  shredV: 0.2,
  guard: i % 3 === 0 ? 0.4 : 0,
  variance: 0.94 + (i % 12) * 0.01,
}));

describe('resolveDamage 伤害汇总', () => {
  it.each(damageCases)('比例=$ratio 基础=$base 敌血=$foeMax', (input) => {
    const raw =
      input.foeMax *
      input.base *
      input.ratio *
      input.mult *
      input.ke *
      (1 + input.atk) *
      input.fate *
      input.buff *
      input.pre;
    const expected = Math.round(
      raw *
        (1 - input.deflect) *
        (input.observed ? 1.6 : 1) *
        (input.shred ? 1.2 : 1) *
        (input.guard ? 0.6 : 1) *
        input.variance,
    );
    expect(resolveDamage(input)).toBe(expected);
  });
});
