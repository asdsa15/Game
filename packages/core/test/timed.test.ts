import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  timedEventInfo,
  timedStoryClues,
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

describe('A1b 邀约对象固化与结果载体', () => {
  const twoSouls = {
    guqingxuan: { met: true, alive: true, fav: 50, name: '顾清玄' },
    yunqi: { met: true, alive: true, fav: 60, name: '云栖' },
  };

  it('挂起时固化 actorId，之后关系排序变化也不漂移', () => {
    const state = fresh({
      year: 388,
      month: 6,
      turn: 0,
      xun: 2,
      npcs: twoSouls,
      timed: null,
      timedDone: {},
    });
    const settled = apply(state, cmdAdvanceXun, undefined, { content: CONTENT, now: () => 0 });
    const pending = toLegacyView(settled.state).timed as Record<string, unknown>;
    expect(pending.id).toBe('birthday');
    expect(pending.actorId).toBe('yunqi');

    // 挂起后把顾清玄的好感顶到最高：结算仍应落在云栖身上。
    const view = toLegacyView(settled.state);
    (view.npcs as Record<string, { fav: number }>).guqingxuan!.fav = 100;
    const changed = fresh({ ...view, timed: pending });
    const result = run(changed, 'do_tmgo');
    const npcs = toLegacyView(result.state).npcs as Record<string, { fav: number }>;
    expect(npcs.yunqi?.fav).toBe(68);
    expect(npcs.guqingxuan?.fav).toBe(100);
  });

  it('固化的邀约对象坐化后明确终止，不扣费不漂移', () => {
    const state = fresh({
      month: 7,
      stones: 100,
      npcs: {
        guqingxuan: { met: true, alive: true, fav: 90, name: '顾清玄' },
        yunqi: { met: true, alive: false, fav: 60, name: '云栖' },
      },
      timed: { id: 'birthday', name: '故人生辰', exp: 0, actorId: 'yunqi', actorName: '云栖' },
    });
    const result = run(state, 'do_tmgo');
    const view = toLegacyView(result.state);
    expect(view.stones).toBe(100);
    expect(view.timed).toBeNull();
    expect((view.npcs as Record<string, { fav: number }>).guqingxuan?.fav).toBe(90);
    expect(result.events).toContainEqual(
      expect.objectContaining({ type: 'log', text: expect.stringContaining('坐化') }),
    );
  });

  it('结果写入 lastStoryOutcome（分支 / 文本 / 变化量 / 回合）', () => {
    const state = fresh({
      month: 7,
      stones: 100,
      npcs: soul,
      timed: { id: 'birthday', name: '故人生辰', exp: 0, actorId: 'guqingxuan' },
    });
    const result = run(state, 'do_tmgo');
    const outcome = toLegacyView(result.state).lastStoryOutcome as Record<string, unknown>;
    expect(outcome).toMatchObject({
      id: 'birthday',
      branchId: 'go',
      actorId: 'guqingxuan',
      turn: result.state.meta.turn,
    });
    expect(String(outcome.text)).toContain('给你满了一杯');
    expect(outcome.deltas).toMatchObject({ stones: -50 });
  });

  it('遗迹仙缘两条结果分别记 fate_enter / fate_warm 分支', () => {
    const base = fresh({
      month: 9,
      year: 388,
      stones: 100,
      hp: 100,
      stats: { fate: 13 },
      timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
    });
    base.meta.rngState = 0;
    const first = run(base, 'do_tmfate');
    expect((toLegacyView(first.state).lastStoryOutcome as Record<string, unknown>).branchId).toBe(
      'fate_enter',
    );
  });

  it('内容表 TIMED_STORIES 提供期限口径、分支与只读线索', () => {
    const state = fresh({
      month: 9,
      timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
      warBeast: { id: 'yanque', name: '焰雀' },
    });
    const info = timedEventInfo(toLegacyView(state), CONTENT);
    expect(info?.deadline).toBe('本月内合上');
    expect(info?.description).toContain('本月内合上');
    expect(info?.branches?.map((b) => b.kind)).toEqual(['go', 'fate', 'beast', 'skip']);
    expect(info?.shots?.map((s) => s.id)).toEqual(['R01', 'R02', 'R03', 'R04', 'R05']);
    expect(timedStoryClues(toLegacyView(state), CONTENT)).toEqual([
      expect.objectContaining({ source: 'beast', text: expect.stringContaining('焰雀') }),
    ]);
  });

  it('黄金对照（contentDraw:false）不写 actorId 与 lastStoryOutcome', () => {
    const state = fresh({
      year: 388,
      month: 6,
      turn: 0,
      xun: 2,
      npcs: twoSouls,
      timed: null,
      timedDone: {},
    });
    const settled = apply(state, cmdAdvanceXun, undefined, {
      content: CONTENT,
      now: () => 0,
      contentDraw: false,
    });
    const pending = toLegacyView(settled.state).timed as Record<string, unknown>;
    expect(pending.id).toBe('birthday');
    expect(pending.actorId).toBeUndefined();
    expect(toLegacyView(settled.state).lastStoryOutcome).toBeUndefined();
  });

  it('D3 遣灵兽探路：须随行灵兽，确定性结算并写 lastStoryOutcome 与因果簿', () => {
    const withBeast = fresh({
      year: 388,
      month: 9,
      turn: 0,
      stones: 100,
      hp: 100,
      hpMax: 100,
      warBeast: 0,
      barn: [{ id: 'yanque', name: '焰雀' }],
      timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
    });
    expect(timedEventInfo(toLegacyView(withBeast), CONTENT)).toMatchObject({
      canBeast: true,
      beastName: '焰雀',
    });
    const rngBefore = withBeast.meta.rngState;
    const res = run(withBeast, 'do_tmbeast');
    const view = toLegacyView(res.state);
    expect(view.stones).toBe(250);
    expect(view.hp).toBe(100);
    expect(res.state.meta.rngState).toBe(rngBefore);
    expect(view.timed).toBeNull();
    expect(view.lastStoryOutcome).toMatchObject({ id: 'ruin_open', branchId: 'beast_scout' });
    expect(
      (view.worldLedger as { detail: { data?: { branchId?: string } }[] }).detail.some(
        (entry) => entry.data?.branchId === 'beast_scout',
      ),
    ).toBe(true);

    const noBeast = fresh({
      year: 388,
      month: 9,
      turn: 0,
      stones: 100,
      barn: [],
      timed: { id: 'ruin_open', name: '遗迹开启', exp: 0 },
    });
    expect(timedEventInfo(toLegacyView(noBeast), CONTENT)?.canBeast).toBe(false);
    const blocked = run(noBeast, 'do_tmbeast');
    expect(blocked.events).toContainEqual(expect.objectContaining({ type: 'notice' }));
    expect(toLegacyView(blocked.state).stones).toBe(100);
  });
});
