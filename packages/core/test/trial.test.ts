import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import { settleWin } from '../src/rules/combat-effects.ts';
import {
  apply,
  cmdWorldAction,
  getTrialInfo,
  makeRng,
  migrateState,
  toLegacyView,
  type CmdCtx,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('F17 历练关卡', () => {
  it('getTrialInfo 列出 15 关，首关未解锁标记正确', () => {
    const info = getTrialInfo(fresh({ flags: {}, tally: {} }), CONTENT);
    expect(info).toHaveLength(15);
    expect(info[0]).toMatchObject({ id: 'trial_qy_yejing', locked: false, cleared: false });
    // 第二关前置未满足 → 锁定
    expect(info[1]).toMatchObject({ id: 'trial_qy_luoyan', locked: true });
  });

  it('未通关的关卡进入后开 Boss 战', () => {
    const result = run(
      fresh({ place: 'qingyue', flags: {}, tally: {}, xRealm: 0 }),
      'do_trialenter',
      ['trial_qy_yejing'],
    );
    expect(result.state.meta.phase).toBe('combat');
    const combat = (result.state.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    expect(combat.origin).toMatchObject({
      kind: 'trial',
      trialId: 'trial_qy_yejing',
      boss: true,
    });
  });

  it('前置未满足的关卡拒绝进入', () => {
    expect(() =>
      run(
        fresh({ place: 'qingyue', flags: {}, tally: {}, xRealm: 0 }),
        'do_trialenter',
        ['trial_qy_luoyan'],
      ),
    ).toThrow(/须先攻克/);
  });

  it('不在关卡所在州时拒绝进入', () => {
    expect(() =>
      run(
        fresh({ place: 'nanyue', flags: {}, tally: {}, xRealm: 0 }),
        'do_trialenter',
        ['trial_qy_yejing'],
      ),
    ).toThrow(/须前往/);
  });

  it('胜利结算写 flags/tally 并发首通奖励', () => {
    const started = run(
      fresh({ place: 'qingyue', flags: {}, tally: {}, xRealm: 0 }),
      'do_trialenter',
      ['trial_qy_yejing'],
    ).state;
    const combat = (started.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    const beforeStones = Number(toLegacyView(started).stones);
    const ctx: CmdCtx = {
      s: started,
      c: CONTENT,
      rng: makeRng(started.meta.rngState),
      emit: () => undefined,
      now: () => 0,
    };
    settleWin(ctx, combat as never);
    const view = toLegacyView(started);
    expect(started.meta.phase).toBe('play');
    expect(view.flags).toMatchObject({ 'trial:trial_qy_yejing': true, 'trial:star:trial_qy_yejing': 3 });
    expect((view.tally as Record<string, number>)['trial:trial_qy_yejing']).toBe(1);
    // 首通奖励含灵石（reward[0] = stones +120）
    expect(Number(view.stones)).toBeGreaterThan(beforeStones);
    // 胜利后前置解锁，下一关不再锁定
    const info = getTrialInfo(started, CONTENT);
    expect(info[1]).toMatchObject({ locked: false });
  });
});
