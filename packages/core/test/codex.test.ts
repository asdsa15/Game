import { describe, expect, it } from 'vitest';
import {
  codexGroupViews,
  codexStateView,
  createGame,
  makeRng,
  recordCodexSeen,
  requireCodex,
  resonanceBonus,
  type CmdCtx,
} from '../src/index.ts';

const content = {
  CODEX: [
    {
      groupId: 'cx_fire_1',
      name: '一转火脉',
      kind: 'turn',
      members: ['a', 'b'],
      pointPer: 5,
      bonus: { kind: 'power', pct: 0.1 },
    },
    {
      groupId: 'cx_water_1',
      name: '一转水脉',
      kind: 'daotong',
      members: ['c'],
      pointPer: 5,
      bonus: { kind: 'power', pct: 0.25 },
    },
    {
      groupId: 'cx_craft',
      name: '丹心组',
      kind: 'turn',
      members: ['d'],
      pointPer: 5,
      bonus: { kind: 'craft', pct: 0.05 },
    },
  ],
};

function ctx(): CmdCtx {
  const state = createGame({ seed: 'codex', contentVersion: 'test', now: 0 });
  state.domains.codex = { seen: {} };
  return { s: state, c: content, rng: makeRng(1), emit: () => {}, now: () => 0 };
}

describe('共鸣图鉴', () => {
  it('持有过即记，重复获得累计数量', () => {
    const value = ctx();
    recordCodexSeen(value, 'a');
    recordCodexSeen(value, 'a', 2);
    expect(requireCodex(value.s).seen.a).toBe(3);
  });

  it('未集齐不共鸣，集齐后成立', () => {
    const value = ctx();
    recordCodexSeen(value, 'a');
    expect(codexGroupViews(value)[0]).toMatchObject({ seen: 1, total: 2, complete: false });
    recordCodexSeen(value, 'b');
    expect(codexGroupViews(value)[0]).toMatchObject({ seen: 2, complete: true });
    expect(resonanceBonus(value).power).toBeCloseTo(0.1);
  });

  it('seen 不因消耗删除，因此不会拆齐', () => {
    const value = ctx();
    recordCodexSeen(value, 'a');
    recordCodexSeen(value, 'b');
    requireCodex(value.s).seen.a = 0;
    expect(codexGroupViews(value)[0]?.complete).toBe(true);
  });

  it('多组共鸣按种类求和', () => {
    const value = ctx();
    for (const id of ['a', 'b', 'c', 'd']) recordCodexSeen(value, id);
    expect(resonanceBonus(value).power).toBeCloseTo(0.2625);
    expect(resonanceBonus(value).craft).toBeCloseTo(0.0375);
    expect(resonanceBonus(value).life).toBe(0);
  });

  it('每类共鸣加成封顶 30%', () => {
    const value = ctx();
    value.c = {
      CODEX: Array.from({ length: 4 }, (_, index) => ({
        groupId: `g${index}`,
        name: `组${index}`,
        kind: 'turn',
        members: [`m${index}`],
        pointPer: 5,
        bonus: { kind: 'power', pct: 0.2 },
      })),
    };
    for (let index = 0; index < 4; index++) recordCodexSeen(value, `m${index}`);
    expect(resonanceBonus(value).power).toBe(0.3);
  });

  it('查询视图返回分组进度与总共鸣比例', () => {
    const value = ctx();
    recordCodexSeen(value, 'a');
    recordCodexSeen(value, 'b');
    const view = codexStateView(value);
    expect(view.groups[0]).toMatchObject({ name: '一转火脉', seen: 2, total: 2 });
    expect(view.resonancePct).toBeCloseTo(0.1);
  });

  it('兼容成员对象与扁平数值加成的内容形态', () => {
    const value = ctx();
    value.c = {
      CODEX: [
        {
          groupId: 'object_members',
          name: '对象成员',
          kind: 'turn',
          members: [{ id: 'x' }, { id: 'y' }],
          pointPer: 10,
          bonus: { kind: 'life_max', value: 6 },
        },
      ],
    };
    recordCodexSeen(value, 'x');
    expect(codexGroupViews(value)[0]?.complete).toBe(false);
    recordCodexSeen(value, 'y');
    expect(resonanceBonus(value).life).toBeCloseTo(0.06);
  });

  it('空内容表返回空图鉴与零加成', () => {
    const value = ctx();
    value.c = {};
    expect(codexStateView(value)).toEqual({ groups: [], resonancePct: 0 });
  });
});
