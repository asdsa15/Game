import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import type { CombatPolicyView } from '@wendao/core';
import { handoverGuide } from './auto-scheduler';
import { useCombatAuto } from './useCombatAuto';

/**
 * 方向07 回归：无硬停的普通自动战，从「授权」到「停手/结算前」不需要任何人工输入。
 * 这里用假时钟 + 假内核驱动真实 `useCombatAuto`：授权一次后，每一步由定时器自己续上，中间不调用任何按钮处理。
 * `planAutoStep` 的规划规则由 `auto-scheduler.test.ts` 覆盖；此处只验证运行时不会在步骤之间要求「继续」。
 */

interface FakeGame {
  state: { tick: number } | null;
  phase: string;
  saving: string;
  error: string;
  historyComplete: boolean;
  commands: unknown[];
  notice: string;
  dispatch: (name: string, payload?: unknown) => boolean;
  saveLocal: () => boolean;
}

const h = vi.hoisted(() => ({
  game: null as unknown as FakeGame,
  view: null as unknown as CombatPolicyView | null,
  spy: null as null | { mock: { calls: unknown[][] } },
}));

vi.mock('../../stores/game', async () => {
  const { reactive: makeReactive } = await import('vue');
  h.game = makeReactive({
    state: { tick: 0 },
    phase: 'combat',
    saving: 'saved',
    error: '',
    historyComplete: true,
    commands: [],
    notice: '',
    dispatch: vi.fn(() => true),
    saveLocal: vi.fn(() => true),
  }) as FakeGame;
  return { useGame: () => h.game };
});
vi.mock('../../stores/local-save', () => ({ MAX_COMMAND_HISTORY: 100 }));
vi.mock('@wendao/content', () => ({ runtimeContent: {} }));
vi.mock('@wendao/core', async (importOriginal) => {
  const orig = await importOriginal<typeof import('@wendao/core')>();
  return { ...orig, combatPolicyView: () => h.view };
});
vi.mock('./auto-scheduler', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./auto-scheduler')>();
  return {
    ...orig,
    // 只替换“下一步规划”：出招直到假内核算出 hp-low 停手为止；规则细节由 auto-scheduler.test.ts 锁。
    planAutoStep: (
      s: { phase: string },
      v: { decision: { kind: string; code?: string; reason?: string } },
    ) => {
      if (s.phase !== 'running') return { type: 'none' };
      if (v.decision.kind === 'action') {
        return {
          type: 'dispatch',
          command: { kind: 'action', sub: 'attack', arg: null },
          delayMs: 100,
          label: '稳守：出招「普攻」，不耗灵力',
        };
      }
      if (v.decision.kind === 'stop') {
        return { type: 'stop', code: v.decision.code, reason: v.decision.reason };
      }
      return { type: 'none' };
    },
  };
});

const STOP_REASON = '稳守停手：气血 34.0% 低于 35%，交还给你决定';

/** 真实 `CombatPolicyView` 形状的最小视图：第 0/1 拍可出招，第 2 拍起策略停手（仍在我方战斗态）。 */
function viewAt(tick: number): CombatPolicyView {
  const stop = tick >= 2;
  return {
    active: true,
    ended: false,
    phase: 'player',
    clock: tick,
    playerNextAt: tick,
    foeNextAt: tick + 10,
    canAct: !stop,
    hp: { cur: 34, max: 100, pct: 0.34 },
    mp: { cur: 60, max: 100, pct: 0.6 },
    foeHp: { cur: 80, max: 100, pct: 0.8 },
    practice: false,
    guard: { active: false, reduction: 0, expiresAt: null, label: '', note: '' },
    intents: [],
    currentIntent: null,
    actions: [
      {
        id: 'base:attack',
        source: 'base',
        label: '普攻',
        sub: 'attack',
        arg: null,
        legal: true,
        reason: null,
        policyAllowed: true,
        policyReason: null,
        allowed: !stop,
        ticks: 3,
        recovery: 1,
        endsAt: tick + 3,
        nextInputAt: tick + 4,
        mpCost: 0,
        mpAfter: 60,
        riskyHp: false,
        damageLike: true,
        usesLeft: null,
      },
    ],
    legalActionIds: ['base:attack'],
    allowedActionIds: stop ? [] : ['base:attack'],
    decision: stop
      ? { kind: 'stop', code: 'hp-low', reason: STOP_REASON }
      : {
          kind: 'action',
          actionId: 'base:attack',
          sub: 'attack',
          arg: null,
          label: '普攻',
          reason: '稳守：先出手',
          endsAt: tick + 3,
          nextInputAt: tick + 4,
          mpCost: 0,
          riskyHp: false,
        },
    keyMoments: [],
    turnKey: `t${tick}`,
    warnings: [],
  } as unknown as CombatPolicyView;
}

describe('无硬停的全自动：一次授权后由定时器连续推进，中途无需人工输入', () => {
  let scope: ReturnType<typeof effectScope> | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T00:00:00Z'));
    const game = h.game;
    game.state = { tick: 0 };
    game.phase = 'combat';
    game.saving = 'saved';
    game.error = '';
    game.historyComplete = true;
    game.commands = [];
    game.notice = '';
    h.view = viewAt(0);
    // 假内核：每受理一条 combat-action 就推进一拍，并把新的战局视图交给 composable（与真实 store 同步写回同构）。
    let tick = 0;
    const spy = vi.fn((name: string) => {
      if (name !== 'combat-action') return false;
      tick += 1;
      game.state = { tick };
      h.view = viewAt(tick);
      return true;
    });
    game.dispatch = spy as unknown as FakeGame['dispatch'];
    h.spy = spy as unknown as { mock: { calls: unknown[][] } };
  });

  afterEach(() => {
    scope?.stop();
    scope = null;
    vi.useRealTimers();
  });

  it('点击「全自动」后无需再点「继续」：两条自动命令由定时器自己续上，随后由策略停手交还', async () => {
    scope = effectScope();
    const auto = scope.run(() => useCombatAuto())!;
    expect(auto.view.value?.decision.kind).toBe('action');

    auto.setPolicy('steady');
    auto.setMode('full');
    // 唯一一次人工操作就是上面选策略 + 授权；此后不再调用 setMode/togglePause/stepOnce/任何点击。
    expect(auto.state.phase).toBe('waiting');
    expect(auto.state.steps).toBe(0);
    expect(auto.state.nextAction).toContain('普攻');
    expect(h.game.dispatch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    // 第一条已发出；运行时自己进入下一步排程（waiting），没有停在 paused/stopped 等「继续」。
    expect(h.game.dispatch).toHaveBeenCalledTimes(1);
    expect(h.game.dispatch).toHaveBeenCalledWith('combat-action', { sub: 'attack' });
    expect(auto.state.steps).toBe(1);
    expect(auto.state.phase).toBe('waiting');
    expect(auto.state.lastAction).toContain('普攻');

    await vi.advanceTimersByTimeAsync(100);
    // 第二条同样由定时器发出。随后新视图为低血停手 → 自动以「停手交还」收束（不是战败/结算）。
    expect(h.game.dispatch).toHaveBeenCalledTimes(2);
    expect(auto.state.steps).toBe(2);
    expect(auto.state.phase).toBe('stopped');
    expect(auto.state.code).toBe('hp-low');
    expect(auto.state.reason).toContain('稳守停手');
    expect(vi.getTimerCount()).toBe(0);
    expect(h.spy!.mock.calls.every((call) => call[0] === 'combat-action')).toBe(true);

    // 停手时战局仍未分：视图仍可出手、未结算 → 引导出现，玩家才知道接下来能做什么。
    const view = auto.view.value;
    expect(view?.active).toBe(true);
    expect(view?.ended).toBe(false);
    expect(view?.phase).toBe('player');
    const guide = handoverGuide(view, auto.state);
    expect(guide).toBeTruthy();
    expect(guide!.title).toContain('胜负未分');
    expect(guide!.reason).toContain('稳守停手');
    expect(guide!.options.join('\n')).toContain('亲自出手');
  });

  it('切到后台（document.hidden）会暂停而非静默续跑，回来后需手动继续', async () => {
    vi.stubGlobal('document', {
      hidden: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    try {
      scope = effectScope();
      const auto = scope.run(() => useCombatAuto())!;
      auto.setPolicy('steady');
      auto.setMode('full');
      expect(auto.state.phase).toBe('paused');
      expect(auto.state.code).toBe('hidden');
      await vi.advanceTimersByTimeAsync(500);
      expect(h.game.dispatch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
