import { describe, expect, it } from 'vitest';
import { CULTIVATE_DEFAULTS, parseGameState, STATE_VERSION, type GameState } from '../src/index.ts';
import { buildChronicle } from '../src/chronicle/index.ts';

function makeState(chronicle: unknown[]): GameState {
  const raw = {
    meta: {
      format: 'wendao-state' as const,
      stateVersion: STATE_VERSION,
      contentVersion: 'test',
      seed: '42',
      rngState: 0,
      rngDraws: 0,
      turn: 100,
      year: 420,
      month: 3,
      xun: 0,
      phase: 'over' as const,
      started: true,
      createdAt: 0,
    },
    domains: {
      meta: { chronicle },
      cultivate: {
        ...structuredClone(CULTIVATE_DEFAULTS),
        cultivation: 'xian',
        age: 33,
        xRealm: 0,
        xStage: 0,
      },
    },
  };
  return parseGameState(raw);
}

const sample = [
  {
    age: 16,
    cat: 'story',
    cls: '',
    month: 1,
    realm: '练气·一层',
    turn: 1,
    txt: '你踏入仙门，从此不再是山野村夫。',
    year: 405,
  },
  {
    age: 18,
    cat: 'cult',
    cls: 'good',
    month: 2,
    realm: '练气·三层',
    turn: 20,
    txt: '你成功突破至练气三层。',
    year: 407,
  },
  {
    age: 22,
    cat: 'combat',
    cls: 'danger',
    month: 5,
    realm: '练气·五层',
    turn: 60,
    txt: '你败给了山中妖狼，仓皇逃回。',
    year: 411,
  },
  {
    age: 25,
    cat: 'npc',
    cls: '',
    month: 8,
    realm: '筑基·初期',
    turn: 120,
    txt: '故人顾清玄与你道别，远赴北漠。',
    year: 414,
  },
  {
    age: 30,
    cat: 'story',
    cls: 'good',
    month: 3,
    realm: '筑基·中期',
    turn: 200,
    txt: '你获得了一件上古法器。',
    year: 419,
  },
  {
    age: 33,
    cat: 'enc',
    cls: '',
    month: 4,
    realm: '筑基·中期',
    turn: 240,
    txt: '你在秘境中遇见一位卖药行商。',
    year: 420,
  },
];

describe('修仙传记生成 buildChronicle', () => {
  it('同一 state 两次调用输出完全一致（纯函数确定性）', () => {
    const state = makeState(sample);
    const a = buildChronicle(state);
    const b = buildChronicle(state);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('不修改输入 state（纯函数）', () => {
    const state = makeState(sample);
    const before = JSON.stringify(state);
    buildChronicle(state);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('空年谱返回空传记，不报错', () => {
    const state = makeState([]);
    const book = buildChronicle(state);
    expect(book.chapters).toEqual([]);
    expect(book.totalEntries).toBe(0);
    expect(book.selectedEntries).toBe(0);
  });

  it('chronicle 缺失时按空数组处理，不报错', () => {
    const state = makeState([]);
    delete (state.domains.meta as Record<string, unknown>).chronicle;
    const book = buildChronicle(state);
    expect(book.chapters).toEqual([]);
  });

  it('关键事件 danger/good/story 必被选中', () => {
    const state = makeState(sample);
    const book = buildChronicle(state);
    const allTxt = book.chapters.flatMap((c) => c.entries.map((e) => e.txt)).join('|');
    expect(allTxt).toContain('妖狼');
    expect(allTxt).toContain('上古法器');
    expect(allTxt).toContain('踏入仙门');
  });

  it('同 cat 前 8 字重复条目只留首次（去重）', () => {
    const state = makeState([
      {
        age: 20,
        cat: 'cult',
        cls: '',
        month: 1,
        realm: '练气',
        turn: 10,
        txt: '打坐炼气，气息微涨。',
        year: 409,
      },
      {
        age: 21,
        cat: 'cult',
        cls: '',
        month: 2,
        realm: '练气',
        turn: 11,
        txt: '打坐炼气，气息微涨。',
        year: 410,
      },
    ]);
    const book = buildChronicle(state);
    const allLines = book.chapters.flatMap((c) => c.entries);
    expect(allLines).toHaveLength(1);
  });

  it('4000 条上限的 state 性能 < 50ms', () => {
    const big = Array.from({ length: 4000 }, (_, i) => ({
      age: 16 + (i % 40),
      cat: ['combat', 'cult', 'npc', 'story', 'enc', 'trade'][i % 6],
      cls: ['', 'good', 'danger'][i % 3],
      month: (i % 12) + 1,
      realm: '筑基·中期',
      turn: i + 1,
      txt: `事件第 ${i} 条：山中历练，遇妖而战。`,
      year: 400 + Math.floor(i / 120),
    }));
    const state = makeState(big);
    const start = performance.now();
    const book = buildChronicle(state);
    const elapsed = performance.now() - start;
    expect(book.totalEntries).toBe(4000);
    expect(book.selectedEntries).toBeLessThanOrEqual(24);
    expect(elapsed).toBeLessThan(50);
  });

  it('成文不修改原文事实（只做轻量前缀润色）', () => {
    const state = makeState([
      {
        age: 30,
        cat: 'story',
        cls: 'good',
        month: 3,
        realm: '筑基',
        turn: 200,
        txt: '你获得了一件上古法器。',
        year: 419,
      },
      {
        age: 31,
        cat: 'cult',
        cls: '',
        month: 4,
        realm: '筑基',
        turn: 210,
        txt: '打坐炼气。',
        year: 420,
      },
      {
        age: 32,
        cat: 'cult',
        cls: '',
        month: 5,
        realm: '筑基',
        turn: 220,
        txt: '打坐炼气二。',
        year: 420,
      },
      {
        age: 33,
        cat: 'cult',
        cls: '',
        month: 6,
        realm: '筑基',
        turn: 230,
        txt: '打坐炼气三。',
        year: 420,
      },
    ]);
    const book = buildChronicle(state);
    const allTxt = book.chapters.flatMap((c) => c.entries.map((e) => e.txt)).join('|');
    expect(allTxt).toContain('上古法器');
    expect(allTxt).not.toContain('你获得了');
  });
});
