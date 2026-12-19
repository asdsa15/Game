import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { makeRng } from '../src/engine/rng.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import type { GameEvent } from '../src/engine/events.ts';
import type { CombatState } from '../src/state/combat.ts';
import {
  apply,
  cmdWorldAction,
  migrateState,
  readSectMeetRun,
  sectMeetRecords,
  sectMeetView,
  settleSectMeetCombat,
  timedEventInfo,
  toLegacyView,
  type GameState,
} from '../src/index.ts';
import { finishPracticeCombat } from '../src/rules/combat-practice.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      year: 388,
      month: 6,
      turn: 10,
      xun: 0,
      stones: 100,
      fame: 5,
      hp: 80,
      hpMax: 100,
      npcs: {
        yaochenzi: { met: true, alive: true, fav: 40, name: '药尘子' },
        luzhiwei: { met: true, alive: true, fav: 30, name: '陆知微' },
        qinhenian: { met: true, alive: true, fav: 30, name: '秦鹤年' },
      },
      sect: { rank: 2, contrib: 0, prestige: 0 },
      timed: { id: 'sect_meet', name: '宗门大比', exp: 10 },
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'sect-meet' },
  );
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

function makeCtx(s: GameState, events: GameEvent[] = []): CmdCtx {
  return {
    s,
    c: CONTENT,
    rng: makeRng(s.meta.rngState),
    emit: (event) => events.push(event),
    now: () => 0,
    contentDraw: true,
  };
}

function combatOf(state: GameState): CombatState {
  const domain = state.domains.combat as Record<string, unknown>;
  return domain.combat as CombatState;
}

function finish(state: GameState, outcome: 'win' | 'lose' | 'exit'): GameState {
  const events: GameEvent[] = [];
  const ctx = makeCtx(state, events);
  finishPracticeCombat(ctx, combatOf(state), outcome);
  return state;
}

describe('D2 宗门大比：亲自上场（演武隔离）、再战押注与赛后可追溯', () => {
  it('亲自上场进入演武隔离战斗，对手固化；首胜贡献 +15 且不损气血寿元', () => {
    const state = fresh();
    expect(
      timedEventInfo(toLegacyView(state), CONTENT)?.branches?.some((b) => b.kind === 'manual'),
    ).toBe(true);
    const started = run(state, 'do_sectmeet_enter').state;
    expect(started.meta.phase).toBe('combat');
    const combat = combatOf(started);
    expect(combat.origin).toEqual({ kind: 'practice' });
    const meet = readSectMeetRun(toLegacyView(started));
    expect(meet).not.toBeNull();
    expect(meet?.opponentName).toBeTruthy();
    expect(combat.foe?.name).toBe(meet?.opponentName);

    const won = finish(structuredClone(started), 'win');
    expect(won.meta.phase).toBe('play');
    const view = toLegacyView(won);
    expect((view.sect as { contrib: number }).contrib).toBe(15);
    expect(view.hp).toBe(80);
    expect(view.timed).toBeNull();
    expect(view.lastStoryOutcome).toMatchObject({ id: 'sect_meet', branchId: 'meet_win' });
    expect((view.lastStoryOutcome as { deltas: Record<string, number> }).deltas.contrib).toBe(15);
    expect(sectMeetRecords(view)[0]).toMatchObject({
      mode: 'manual',
      result: 'win',
      contrib: 15,
      retry: false,
    });
    // 同回合重复结算不再发奖（防重领）
    const again = structuredClone(won);
    expect(settleSectMeetCombat(makeCtx(again), 'win')).toBe(false);
    expect((toLegacyView(again).sect as { contrib: number }).contrib).toBe(15);
  });

  it('中途退出演武按快照还原，原对手原数值续战，不刷新对手不重复扣费', () => {
    const state = fresh();
    const started = run(state, 'do_sectmeet_enter').state;
    const enemyBefore = JSON.stringify(readSectMeetRun(toLegacyView(started))?.foe);
    const exited = finish(structuredClone(started), 'exit');
    const view = toLegacyView(exited);
    expect(view.timed).toMatchObject({ id: 'sect_meet' });
    const runAfterExit = readSectMeetRun(view);
    expect(runAfterExit?.results).toEqual([]);
    expect(sectMeetView(view)).toMatchObject({ resumableFirst: true });
    expect(JSON.stringify(runAfterExit?.foe)).toBe(enemyBefore);

    const resumed = run(exited, 'do_sectmeet_enter').state;
    expect(resumed.meta.phase).toBe('combat');
    expect(JSON.stringify(readSectMeetRun(toLegacyView(resumed))?.foe)).toBe(enemyBefore);
    const won = finish(structuredClone(resumed), 'win');
    expect((toLegacyView(won).sect as { contrib: number }).contrib).toBe(15);
  });

  it('押 10 石再战：胜 +25 / 败 +5；已押注中途退出续战不再扣费，重复押注被拒', () => {
    const state = finish(run(fresh(), 'do_sectmeet_enter').state, 'win');
    const stonesBefore = Number(toLegacyView(state).stones);
    const foeBefore = JSON.stringify(readSectMeetRun(toLegacyView(state))?.foe);
    expect(sectMeetView(toLegacyView(state)).canRetry).toBe(true);

    const retryStarted = run(state, 'do_sectmeet_retry').state;
    expect(Number(toLegacyView(retryStarted).stones)).toBe(stonesBefore - 10);
    expect(retryStarted.meta.phase).toBe('combat');
    expect(JSON.stringify(readSectMeetRun(toLegacyView(retryStarted))?.foe)).toBe(foeBefore);

    // 中途退出：已扣的 10 石保留为已押注，可免费续战
    const retryExited = finish(structuredClone(retryStarted), 'exit');
    const viewAfterExit = toLegacyView(retryExited);
    expect(Number(viewAfterExit.stones)).toBe(stonesBefore - 10);
    expect(sectMeetView(viewAfterExit)).toMatchObject({ resumableRetry: true, canRetry: false });
    const resumed = run(retryExited, 'do_sectmeet_retry').state;
    expect(Number(toLegacyView(resumed).stones)).toBe(stonesBefore - 10);
    expect(resumed.meta.phase).toBe('combat');

    const retryWon = finish(structuredClone(resumed), 'win');
    const viewWon = toLegacyView(retryWon);
    expect((viewWon.sect as { contrib: number }).contrib).toBe(15 + 25);
    expect(viewWon.lastStoryOutcome).toMatchObject({ id: 'sect_meet', branchId: 'meet_retry_win' });
    expect(sectMeetView(viewWon).canRetry).toBe(false);
    expect(sectMeetView(viewWon).resumableRetry).toBe(false);
    // 再押被拒，不扣石不发奖
    const blocked = run(retryWon, 'do_sectmeet_retry');
    expect(Number(toLegacyView(blocked.state).stones)).toBe(stonesBefore - 10);
    expect(blocked.events).toContainEqual(expect.objectContaining({ type: 'notice' }));

    // 首败 0 贡献，再战败贡献 +5
    const lost = finish(run(fresh(), 'do_sectmeet_enter').state, 'lose');
    expect((toLegacyView(lost).sect as { contrib: number }).contrib).toBe(0);
    const retryLost = finish(run(lost, 'do_sectmeet_retry').state, 'lose');
    expect((toLegacyView(retryLost).sect as { contrib: number }).contrib).toBe(5);
    expect(toLegacyView(retryLost).lastStoryOutcome).toMatchObject({
      id: 'sect_meet',
      branchId: 'meet_retry_lose',
    });
  });

  it('已押注再战中途退出可弃权收手，按败收尾；未战收手等同不去并清掉固化对手', () => {
    const first = finish(run(fresh(), 'do_sectmeet_enter').state, 'lose');
    const retryExited = finish(structuredClone(run(first, 'do_sectmeet_retry').state), 'exit');
    const ended = run(retryExited, 'do_sectmeet_end').state;
    const view = toLegacyView(ended);
    expect((view.sect as { contrib: number }).contrib).toBe(5);
    expect(view.lastStoryOutcome).toMatchObject({ id: 'sect_meet', branchId: 'meet_retry_lose' });
    expect(sectMeetView(view).resumableRetry).toBe(false);

    const enteredExited = finish(structuredClone(run(fresh(), 'do_sectmeet_enter').state), 'exit');
    const gaveUp = run(enteredExited, 'do_sectmeet_end').state;
    const gaveUpView = toLegacyView(gaveUp);
    expect(gaveUpView.timed).toBeNull();
    expect(gaveUpView.sectMeet).toBeUndefined();
    expect((gaveUpView.fame as number) ?? 0).toBeLessThan(
      (toLegacyView(fresh()).fame as number) ?? 0,
    );
  });

  it('快玩路线记录大比历史并可被因果簿追溯；因果簿有真实交手边', () => {
    const state = finish(run(fresh(), 'do_sectmeet_enter').state, 'win');
    const meets = run(
      fresh({
        timed: { id: 'sect_meet', name: '宗门大比', exp: 10 },
      }),
      'do_tmgo',
    ).state;
    expect((toLegacyView(meets).sect as { contrib: number }).contrib).toBe(10);
    expect(sectMeetRecords(toLegacyView(meets))[0]).toMatchObject({ mode: 'quick', contrib: 10 });
    const view = toLegacyView(state);
    const ledger = (
      view.worldLedger as {
        detail: { kind: string; actorIds?: string[]; data?: Record<string, unknown> }[];
      }
    ).detail;
    expect(
      ledger.some((entry) => entry.kind === 'story' && entry.data?.storyId === 'sect_meet'),
    ).toBe(true);
  });

  it('黄金对照（contentDraw:false）不写新键', () => {
    const state = fresh();
    const result = apply(
      state,
      cmdWorldAction,
      { name: 'do_tmgo', args: [] },
      { content: CONTENT, now: () => 0, contentDraw: false },
    ).state;
    const view = toLegacyView(result);
    expect(view.lastStoryOutcome).toBeUndefined();
    expect((view.sect as Record<string, unknown>).meetRecords).toBeUndefined();
  });
});
