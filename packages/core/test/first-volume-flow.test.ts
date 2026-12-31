import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import {
  apply,
  cmdCombatAction,
  cmdCombatWait,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  decideCombatStepFromState,
  deriveGoal,
  deriveGuidance,
  eventChainCatalog,
  eventChainOutcomeOf,
  eventChainView,
  hashState,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const opts = { content: CONTENT, now: () => 0 };

function newRun(seed: string, cultivation: 'xian' | 'shen' | 'both' = 'xian'): GameState {
  let state = createGame({ seed, contentVersion: CONTENT_VERSION, now: 0 });
  state = apply(
    state,
    cmdCreate,
    { mode: 'random', choiceIndex: 0, cultivation },
    opts,
  ).state;
  state = apply(state, cmdStart, undefined, opts).state;
  return state;
}

describe('B9 & C1 · 第一卷《青岳药路》全流程与收束证据', () => {
  it('自然开局默认推荐《青岳药路》，且纯神道目标显示香火而非闭关', () => {
    const xian = newRun('yaolu-flow-01', 'xian');
    const view = toLegacyView(xian) as Record<string, unknown>;
    expect(eventChainView(view, CONTENT)?.id).toBe('qingyue_yaolu');
    expect(eventChainCatalog(view, CONTENT)[0]?.id).toBe('qingyue_yaolu');

    const g = deriveGuidance(xian, CONTENT, view);
    expect(g.source).toBe('chain');
    expect(g.text).toContain('青岳药路');

    const shen = newRun('yaolu-flow-01', 'shen');
    expect(deriveGoal(shen, CONTENT).text).toMatch(/^香火 /);
  });

  it('接取 → 垫付 20 石 → 第三幕实战 → 自动策略可重放 → 第四幕收束记账', () => {
    let state = newRun('yaolu-flow-05', 'xian');
    const startStones = Number(toLegacyView(state).stones);

    state = apply(state, cmdWorldAction, { name: 'do_chain', args: ['start', 'qingyue_yaolu'] }, opts)
      .state;
    state = apply(state, cmdWorldAction, { name: 'do_chain', args: ['advance'] }, opts).state;
    expect(Number(toLegacyView(state).stones)).toBe(startStones - 20);
    expect(eventChainView(toLegacyView(state) as Record<string, unknown>, CONTENT)?.sunkStones).toBe(
      20,
    );

    state = apply(state, cmdWorldAction, { name: 'do_chain', args: ['advance'] }, opts).state;
    state = apply(state, cmdWorldAction, { name: 'do_chain', args: ['fight'] }, opts).state;
    expect(state.meta.phase).toBe('combat');

    // 用全自动稳守跑完整场，同时记录命令验证完全确定性重放
    const fightStart = structuredClone(state);
    const recorded: Array<{ kind: 'wait' | 'action'; sub?: string; arg?: string | null }> = [];
    for (let i = 0; i < 120 && state.meta.phase === 'combat'; i++) {
      const decision = decideCombatStepFromState(state, {
        mode: 'auto',
        preset: 'steady',
        hpStopRatio: 0,
      });
      if (decision.kind === 'wait') {
        recorded.push({ kind: 'wait' });
        state = apply(state, cmdCombatWait, undefined, opts).state;
      } else if (decision.kind === 'action' && decision.action) {
        recorded.push({ kind: 'action', sub: decision.action.sub, arg: decision.action.arg });
        state = apply(
          state,
          cmdCombatAction,
          decision.action.arg === null
            ? { sub: decision.action.sub }
            : { sub: decision.action.sub, arg: decision.action.arg },
          opts,
        ).state;
      } else {
        break;
      }
    }

    // 重放必须得到完全一致的散列与随机消耗
    let replay = fightStart;
    for (const cmd of recorded) {
      replay =
        cmd.kind === 'wait'
          ? apply(replay, cmdCombatWait, undefined, opts).state
          : apply(
              replay,
              cmdCombatAction,
              cmd.arg === null ? { sub: cmd.sub! } : { sub: cmd.sub!, arg: cmd.arg },
              opts,
            ).state;
    }
    expect(hashState(replay)).toBe(hashState(state));
    expect(replay.meta.rngDraws).toBe(state.meta.rngDraws);
  });

  it('C1：第四幕收束写入真实选择记录，旧档仅有 eventChainDone 时绝不反猜', () => {
    let state = newRun('yaolu-flow-c1', 'xian');
    state = apply(state, cmdWorldAction, { name: 'do_chain', args: ['start', 'qingyue_yaolu'] }, opts)
      .state;
    // 构造到第四幕验证 deliver 落盘
    const flags = ((state.domains.meta as Record<string, unknown>).flags ?? {}) as Record<
      string,
      unknown
    >;
    flags.eventChain = { id: 'qingyue_yaolu', step: 4, startedAt: 0 };
    (state.domains.meta as Record<string, unknown>).flags = flags;

    const done = apply(state, cmdWorldAction, { name: 'do_chain', args: ['choose', 'deliver'] }, opts)
      .state;
    const doneView = toLegacyView(done) as Record<string, unknown>;
    const outcome = eventChainOutcomeOf(doneView, 'qingyue_yaolu');
    expect(outcome?.choiceId).toBe('deliver');
    expect(outcome?.label).toBe('照数交付');

    // 旧档仅有 eventChainDone，无 eventChainOutcomes
    expect(eventChainOutcomeOf({ flags: { eventChainDone: ['qingyue_yaolu'] } }, 'qingyue_yaolu')).toBeNull();
  });
});
