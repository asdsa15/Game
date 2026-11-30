import { describe, expect, it } from 'vitest';
import { cmdTimedGo, cmdTimedSkip } from '../src/commands/world/timed.ts';
import { apply, createGame, type GameState } from '../src/index.ts';
import {
  alignedNpcFavor,
  alignedShopPrice,
  alignmentEndingForState,
  alignmentOfState,
  npcPreferenceOf,
} from '../src/rules/alignment.ts';
import { CULTIVATE_DEFAULTS } from '../src/state/cultivate.ts';
import { gameView } from '../src/state/view.ts';

const CONTENT = {
  NPC_POOL: [
    { id: 'zhengNpc', name: '正道故人', pref: 'zheng' },
    { id: 'moNpc', name: '魔道故人', pref: 'mo' },
    { id: 'plainNpc', name: '无门派故人', pref: 'none' },
    { id: 'neutralNpc', name: '中立故人', pref: 'neutral' },
    { id: 'invalidNpc', name: '无名故人', pref: 'invalid' },
  ],
};

function makeState(merit: number, karma: number): GameState {
  const state = createGame({ seed: 'alignment-integration', contentVersion: 'test', now: 0 });
  state.meta.phase = 'play';
  state.meta.started = true;
  state.domains.cultivate = structuredClone(CULTIVATE_DEFAULTS);
  state.domains.shinto = { merit, karma };
  return state;
}

function birthdayState(merit: number, karma: number, npcId = 'zhengNpc'): GameState {
  const state = makeState(merit, karma);
  state.domains.npc = { npcs: { [npcId]: { met: true, alive: true, fav: 40 } } };
  state.domains.event = {
    timed: { id: 'birthday', name: '故人生辰', exp: 0 },
    timedDone: {},
  };
  state.domains.economy = { stones: 100 };
  return state;
}

function favorOf(state: GameState, npcId: string): number {
  const npcs = gameView(state).npcs as Record<string, { fav: number }>;
  return npcs[npcId]!.fav;
}

describe('阵营规则与时限事件集成', () => {
  it('从 GameState 的功德业力推导正魔阵营与临界值', () => {
    expect(alignmentOfState(makeState(100, 0))).toBe('zheng');
    expect(alignmentOfState(makeState(99, 0))).toBe('neutral');
    expect(alignmentOfState(makeState(0, 100))).toBe('mo');
    expect(alignmentOfState(makeState(Number.NaN, 0))).toBe('neutral');
  });

  it('状态派生过程不修改输入', () => {
    const state = makeState(150, 20);
    const before = structuredClone(state);
    expect(alignmentOfState(state)).toBe('zheng');
    expect(alignmentEndingForState(state)).toBeNull();
    expect(state).toEqual(before);
  });

  it('正道结局可由状态条件直接达成', () => {
    expect(alignmentEndingForState(makeState(300, 0))).toBe('zhengjue');
    expect(alignmentEndingForState(makeState(299, 0))).toBeNull();
    expect(alignmentEndingForState(makeState(300, 300))).toBeNull();
  });

  it('魔道结局可由状态条件直接达成', () => {
    expect(alignmentEndingForState(makeState(0, 300))).toBe('mojue');
    expect(alignmentEndingForState(makeState(0, 299))).toBeNull();
    expect(alignmentEndingForState(makeState(300, 300))).toBeNull();
  });

  it('按 NPC id 读取偏好并对缺失或非法值回退中立系数', () => {
    expect(npcPreferenceOf(CONTENT, 'zhengNpc')).toBe('zheng');
    expect(npcPreferenceOf(CONTENT, 'moNpc')).toBe('mo');
    expect(npcPreferenceOf(CONTENT, 'neutralNpc')).toBe('neutral');
    expect(npcPreferenceOf(CONTENT, 'invalidNpc')).toBe('none');
    expect(npcPreferenceOf(CONTENT, 'missing')).toBe('none');
    expect(npcPreferenceOf({}, 'zhengNpc')).toBe('none');
  });

  it('统一好感 helper 缩放正增益且不放大负损失', () => {
    const zheng = { s: makeState(100, 0), c: CONTENT };
    const mo = { s: makeState(0, 100), c: CONTENT };
    expect(alignedNpcFavor(zheng, 'zhengNpc', 4)).toBeCloseTo(4.8);
    expect(alignedNpcFavor(zheng, 'moNpc', 4)).toBeCloseTo(3.2);
    expect(alignedNpcFavor(mo, 'moNpc', 4)).toBeCloseTo(4.8);
    expect(alignedNpcFavor(mo, 'zhengNpc', 4)).toBeCloseTo(3.2);
    expect(alignedNpcFavor(zheng, 'plainNpc', 4)).toBe(4);
    expect(alignedNpcFavor(zheng, 'moNpc', -4)).toBe(-4);
  });

  it('商铺价 helper 按阵营系数正确取整', () => {
    expect(alignmentOfState(makeState(100, 0))).toBe('zheng');
    expect(alignmentOfState(makeState(0, 100))).toBe('mo');
    expect(alignmentOfState(makeState(0, 0))).toBe('neutral');
    expect(alignedShopPrice(100, 101)).toBe(96);
    expect(alignedShopPrice(-100, 100)).toBe(105);
    expect(alignedShopPrice(0, 101)).toBe(101);
  });

  it('生辰赴约按同阵营 NPC 偏好放大实际好感', () => {
    const state = birthdayState(100, 0);
    const result = apply(state, cmdTimedGo, undefined, { content: CONTENT, isolateWorld: true });
    expect(favorOf(result.state, 'zhengNpc')).toBeCloseTo(49.6);
    expect(gameView(result.state).stones).toBe(50);
    expect(state.domains.npc).toMatchObject({ npcs: { zhengNpc: { fav: 40 } } });
  });

  it('生辰赴约按相反阵营 NPC 偏好衰减正增益', () => {
    const state = birthdayState(100, 0, 'moNpc');
    const result = apply(state, cmdTimedGo, undefined, { content: CONTENT, isolateWorld: true });
    expect(favorOf(result.state, 'moNpc')).toBeCloseTo(46.4);
  });

  it('错过生辰的好感损失保持原值', () => {
    const state = birthdayState(100, 0, 'moNpc');
    const result = apply(state, cmdTimedSkip, undefined, { content: CONTENT, isolateWorld: true });
    expect(favorOf(result.state, 'moNpc')).toBe(37);
    expect(gameView(result.state).stones).toBe(100);
  });
});
