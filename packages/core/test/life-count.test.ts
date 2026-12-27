import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  apply,
  buildChronicle,
  cmdAdvanceXun,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  gameView,
  lifeOrdinal,
  parseGameState,
  type GameState,
} from '../src/index.ts';

const NOW = 1_700_000_000_000;
const opts = { content: CONTENT, now: () => NOW };

function started(seed = 'life-count-test'): GameState {
  let state = createGame({ seed, contentVersion: '0.3.0', now: NOW });
  state = apply(state, cmdCreate, { mode: 'random', choiceIndex: 0 }, opts).state;
  state = apply(state, cmdStart, undefined, opts).state;
  return state;
}

function rebor(state: GameState): GameState {
  const view = gameView(state);
  view.pages = 0;
  return apply(state, cmdWorldAction, { name: 'do_rebor', args: [] }, opts).state;
}

function metaOf(state: GameState): Record<string, unknown> {
  return state.domains.meta as Record<string, unknown>;
}

describe('世次 lifeCount：真实来源，不把时间流逝当转世', () => {
  it('新游戏默认第 1 世，传记副标题写明第 1 世而不是 turn', () => {
    const state = createGame({ seed: 'life-first', contentVersion: '0.3.0', now: NOW });
    expect(lifeOrdinal(state)).toBe(1);
    expect(metaOf(state).lifeCount).toBe(1);
    expect(started().meta.turn).toBe(0);
    const book = buildChronicle(started());
    expect(book.title).toBe('问道长生·起居注');
    expect(book.subtitle).toBe(`天玄历 ${started().meta.year} 年 · 第 1 世`);
  });

  it('同世经过 5 个月（15 旬）与日常行动：title/subtitle 不变，绝不出现「第 5 世」', () => {
    let state = started();
    const before = buildChronicle(state);
    for (let i = 0; i < 15; i += 1) {
      state = apply(state, cmdAdvanceXun, { n: 1 }, opts).state;
    }
    expect(state.meta.turn).toBe(5);
    // 再做真实世界行动（静养两月，真的产生了年谱）：同样不改世次
    for (let i = 0; i < 2; i += 1) {
      state = apply(state, cmdWorldAction, { name: 'do_rest', args: [1] }, opts).state;
    }
    expect(state.meta.phase).toBe('play');
    expect(lifeOrdinal(state)).toBe(1);
    const after = buildChronicle(state);
    expect(after.title).toBe(before.title);
    expect(after.subtitle).toContain(`天玄历 ${state.meta.year} 年 · 第 1 世`);
    expect(after.subtitle).not.toContain('第 5 世');
    expect(after.subtitle).not.toMatch(/第\s*5\s*世/);
  });

  it('真实转世 do_rebor：世次 1→2；新一世创角开始后仍为 2，再历月份也不变', () => {
    let state = started();
    state = rebor(state);
    expect(lifeOrdinal(state)).toBe(2);
    expect(state.meta.phase).toBe('create');
    expect(state.domains.meta && gameView(state).pages).toBe(0);

    const rebornBook = buildChronicle(state);
    expect(rebornBook.subtitle).toBe(`天玄历 ${state.meta.year} 年 · 第 2 世`);

    state = apply(state, cmdCreate, { mode: 'random', choiceIndex: 0 }, opts).state;
    expect(lifeOrdinal(state)).toBe(2);
    state = apply(state, cmdStart, undefined, opts).state;
    expect(lifeOrdinal(state)).toBe(2);

    // 新一世再过 2 个月：世次仍是 2，不是 2+2
    for (let i = 0; i < 6; i += 1) state = apply(state, cmdAdvanceXun, { n: 1 }, opts).state;
    expect(lifeOrdinal(state)).toBe(2);
    expect(buildChronicle(state).subtitle).toBe(`天玄历 ${state.meta.year} 年 · 第 2 世`);

    // 再来一次才是第 3 世
    state = rebor(state);
    expect(lifeOrdinal(state)).toBe(3);
  });

  it('传承道痕（do_legacy 焚页）仍是同一世，不递增世次', () => {
    let state = started();
    expect(gameView(state).pages).toBeGreaterThan(0);
    state = apply(state, cmdWorldAction, { name: 'do_legacy', args: ['xiuwei'] }, opts).state;
    expect(lifeOrdinal(state)).toBe(1);
    expect(buildChronicle(state).subtitle).toContain('第 1 世');
  });

  it('旧档缺 lifeCount：不猜世次、不补 1；副标题只写年份（不含「世」）', () => {
    const old = started();
    delete metaOf(old).lifeCount;
    old.meta.turn = 100;
    old.meta.year = 450;
    // 即使经过解析（真实旧档读入路径）也保持缺失
    const parsed = parseGameState(JSON.parse(JSON.stringify(old)));
    expect('lifeCount' in metaOf(parsed)).toBe(false);
    expect(lifeOrdinal(parsed)).toBeNull();
    const book = buildChronicle(parsed);
    expect(book.subtitle).toBe('天玄历 450 年');
    expect(book.subtitle).not.toMatch(/世/);
    expect(book.subtitle).not.toContain('100');
  });

  it('旧档缺字段走过 do_rebor：仍不伪造世次（留空）', () => {
    let old = started();
    delete metaOf(old).lifeCount;
    old = rebor(old);
    expect('lifeCount' in metaOf(old)).toBe(false);
    expect(lifeOrdinal(old)).toBeNull();
    expect(buildChronicle(old).subtitle).not.toMatch(/世/);
  });

  it('JSON 往返（存档格式）保留 lifeCount；缺字段的旧档不会被补写', () => {
    const state = started();
    const roundTrip = parseGameState(JSON.parse(JSON.stringify(state)));
    expect(lifeOrdinal(roundTrip)).toBe(1);
    expect(metaOf(roundTrip).lifeCount).toBe(1);
  });

  it('createGame({ lifeCount })：显式下一世/未知/非法值', () => {
    const second = createGame({
      seed: 'life-second',
      contentVersion: '0.3.0',
      now: NOW,
      lifeCount: 2,
    });
    expect(lifeOrdinal(second)).toBe(2);
    expect(buildChronicle(second).subtitle).toBe('天玄历 387 年 · 第 2 世');

    const unknown = createGame({
      seed: 'life-unknown',
      contentVersion: '0.3.0',
      now: NOW,
      lifeCount: null,
    });
    expect('lifeCount' in metaOf(unknown)).toBe(false);
    expect(lifeOrdinal(unknown)).toBeNull();
    expect(buildChronicle(unknown).subtitle).toBe('天玄历 387 年');

    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        createGame({ seed: 'life-bad', contentVersion: '0.3.0', now: NOW, lifeCount: bad }),
      ).toThrow(/lifeCount/);
    }
  });
});
