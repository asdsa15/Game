import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  timedEventInfo,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    {
      contentVersion: CONTENT_VERSION,
      savedAt: 0,
      from: 'legacy/bare',
      seed: '42',
    },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

const soul = { guqingxuan: { met: true, alive: true, fav: 50, name: '顾清玄' } };

describe('P3b 时限事件域', () => {
  it('满足条件时在对应月份挂起事件，一年只挂一次', () => {
    const state = fresh({
      year: 388,
      month: 6,
      turn: 0,
      xun: 2,
      npcs: soul,
      timed: null,
      timedDone: {},
    });
    let result = apply(state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    expect(toLegacyView(result.state).timed).toMatchObject({ id: 'birthday' });
    expect(timedEventInfo(toLegacyView(result.state), CONTENT)).toMatchObject({
      name: '故人生辰',
      cost: 50,
      canRush: false,
    });
    result = apply(result.state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    result = apply(result.state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    result = apply(result.state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    expect(toLegacyView(result.state).timed).toBeNull();
  });

  it('赴约扣灵石、加好感并推进一旬', () => {
    const state = fresh({
      month: 7,
      stones: 100,
      npcs: soul,
      timed: { id: 'birthday', name: '故人生辰', exp: 0 },
    });
    const result = run(state, 'do_tmgo');
    const view = toLegacyView(result.state);
    expect(view.stones).toBe(50);
    expect((view.npcs as Record<string, { fav: number }>).guqingxuan?.fav).toBe(58);
    expect(view.timed).toBeNull();
    expect(result.state.meta.xun).toBe(1);
  });

  it('高遁速连夜赴约不占旬但损气血', () => {
    const state = fresh({
      month: 7,
      stones: 100,
      hp: 100,
      hpMax: 100,
      stats: { speed: 13 },
      npcs: soul,
      timed: { id: 'birthday', name: '故人生辰', exp: 0 },
    });
    const result = run(state, 'do_tmrush');
    expect(toLegacyView(result.state).hp).toBe(92);
    expect(result.state.meta.xun).toBe(0);
    expect(timedEventInfo(toLegacyView(state), CONTENT)?.canRush).toBe(true);
  });

  it('仙缘路线按固定随机源结算且单独校验门槛', () => {
    const state = fresh({
      month: 9,
      year: 388,
      stones: 100,
      hp: 100,
      stats: { fate: 13 },
      timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
    });
    state.meta.rngState = 0;
    const result = run(state, 'do_tmfate');
    expect(toLegacyView(result.state).stones).toBe(900);
    expect(result.state.meta.xun).toBe(1);
    const blocked = run(
      fresh({
        stats: { fate: 8 },
        timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
      }),
      'do_tmfate',
    );
    expect(blocked.events).toContainEqual(expect.objectContaining({ type: 'notice' }));
  });

  it('错过不占旬但按事件后果结算', () => {
    const state = fresh({
      month: 7,
      npcs: soul,
      timed: { id: 'birthday', name: '故人生辰', exp: 0 },
    });
    const result = run(state, 'do_tmskip');
    expect(
      (toLegacyView(result.state).npcs as Record<string, { fav: number }>).guqingxuan?.fav,
    ).toBe(47);
    expect(result.state.meta.xun).toBe(0);
  });

  it('过期事件先结算错过，再挂下一件事', () => {
    const state = fresh({
      year: 388,
      month: 7,
      turn: 0,
      xun: 2,
      npcs: soul,
      timed: { id: 'birthday', name: '故人生辰', exp: 0 },
      timedDone: {},
    });
    const result = apply(state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    expect(
      (toLegacyView(result.state).npcs as Record<string, { fav: number }>).guqingxuan?.fav,
    ).toBe(47);
    expect(toLegacyView(result.state).timed).toBeNull();
  });
});
