import { describe, expect, it } from 'vitest';
import type { CombatPolicyActionView, CombatPolicyDecision, CombatPolicyView } from '@wendao/core';
import {
  AUTO_AUTH_TIMEOUT_MS,
  AUTO_DELAY_ACTION_MS,
  AUTO_DELAY_WAIT_MS,
  AUTO_MAX_STEPS,
  autoArmed,
  autoEngaged,
  autoStepDelayMs,
  autoStopPolicyText,
  handoverGuide,
  makeAutoState,
  planAutoStep,
  type AutoState,
} from './auto-scheduler';

/** 纯调度测试用的最小视图：只填 planAutoStep / combatSemiKeyMoments 真正读到的字段。 */
function mkView(
  over: Partial<CombatPolicyView> & { action?: Partial<CombatPolicyActionView> } = {},
): CombatPolicyView {
  const action: CombatPolicyActionView = {
    id: 'base:attack',
    source: 'base',
    label: '普攻',
    sub: 'attack',
    arg: null,
    legal: true,
    reason: null,
    policyAllowed: true,
    policyReason: null,
    allowed: true,
    ticks: 3,
    recovery: 1,
    endsAt: 3,
    nextInputAt: 4,
    mpCost: 0,
    mpAfter: 100,
    riskyHp: false,
    damageLike: true,
    usesLeft: null,
    ...(over.action ?? {}),
  };
  const { action: _drop, ...rest } = over;
  return {
    active: true,
    ended: false,
    originKind: 'practice',
    practice: true,
    chainStep: 0,
    bossPhase2: false,
    foeName: '木人',
    policy: {
      id: 'steady',
      name: '稳守',
      tagline: '',
      boundaries: [],
      reserveMp: 20,
      stopHpPct: 0.35,
      lowHpDefensive: 0.6,
    },
    phase: 'player',
    clock: 0,
    playerNextAt: 0,
    foeNextAt: 10,
    canAct: true,
    hp: { cur: 100, max: 100, pct: 1 },
    mp: { cur: 100, max: 100, pct: 1 },
    foeHp: { cur: 100, max: 100, pct: 1 },
    pace: 'ready',
    paceLabel: '',
    paceDetail: '',
    wait: { active: true, auto: false, label: '', reason: '', untilAt: null },
    guard: { active: false, reduction: 0, expiresAt: null, label: '', note: '' },
    intents: [],
    currentIntent: null,
    nextHit: null,
    actions: [action],
    legalActionIds: [action.id],
    allowedActionIds: [action.id],
    decision: {
      kind: 'action',
      actionId: 'base:attack',
      sub: 'attack',
      arg: null,
      label: '普攻',
      reason: '稳守：先出手',
      endsAt: 3,
      nextInputAt: 4,
      mpCost: 0,
      riskyHp: false,
    },
    keyMoments: [],
    turnKey: 'practice|0|p1|木人',
    warnings: [],
    ...rest,
  };
}

function state(over: Partial<AutoState> = {}): AutoState {
  return { ...makeAutoState(), ...over };
}

describe('B5 调度纯函数：planAutoStep', () => {
  it('默认手动：不派活、未授权、不占调度器', () => {
    const s0 = state();
    expect(s0.mode).toBe('manual');
    expect(s0.phase).toBe('idle');
    expect(s0.steps).toBe(0);
    expect(s0.maxSteps).toBe(AUTO_MAX_STEPS);
    expect(autoArmed(s0)).toBe(false);
    expect(autoEngaged(s0)).toBe(false);
    expect(planAutoStep(s0, mkView(), { now: 0 })).toEqual({ type: 'none' });
    // 即使 phase 被改成 running，没有策略也不能规划
    expect(planAutoStep(state({ phase: 'running', mode: 'semi' }), mkView(), { now: 0 })).toEqual({
      type: 'none',
    });
    // 手动态下任何视图都 none
    expect(
      planAutoStep(state({ phase: 'running', policy: 'steady' }), mkView(), { now: 0 }),
    ).toEqual({ type: 'none' });
  });

  it('运行中按策略出招：每次只规划一条动作命令，子类型/参数直接取自策略决策', () => {
    const s0 = state({ mode: 'full', policy: 'steady', phase: 'running', authAt: 1000 });
    const view = mkView({
      decision: {
        kind: 'action',
        actionId: 'skill:skill:焚山掌',
        sub: 'skill',
        arg: '焚山掌',
        label: '焚山掌',
        reason: '稳守：用后留 75 灵力',
        endsAt: 5,
        nextInputAt: 8,
        mpCost: 25,
        riskyHp: false,
      },
      action: {
        id: 'skill:skill:焚山掌',
        source: 'skill',
        label: '焚山掌',
        sub: 'skill',
        arg: '焚山掌',
        mpCost: 25,
        mpAfter: 75,
        ticks: 4,
        recovery: 2,
        endsAt: 5,
        nextInputAt: 8,
      },
    });
    const plan = planAutoStep(s0, view, { now: 2000 });
    expect(plan.type).toBe('dispatch');
    if (plan.type !== 'dispatch') return;
    expect(plan.command).toEqual({ kind: 'action', sub: 'skill', arg: '焚山掌' });
    expect(plan.delayMs).toBe(AUTO_DELAY_ACTION_MS);
    expect(plan.label).toContain('稳守');
    expect(plan.label).toContain('焚山掌');
    expect(plan.label).toContain('耗灵 25');
    // 纯函数：不改入参
    expect(s0.steps).toBe(0);
    expect(s0.phase).toBe('running');
  });

  it('等待决策映射为 combat-wait：恢复中(cast) 与敌方行动(enemy) 都能代等，且延时不同', () => {
    const s0 = state({ mode: 'full', policy: 'steady', phase: 'running', authAt: 0 });
    const recovery = mkView({
      phase: 'cast',
      canAct: false,
      clock: 3,
      playerNextAt: 4,
      decision: { kind: 'wait', waitKind: 'recovery', reason: '恢复中', untilAt: 4 },
    });
    const p1 = planAutoStep(s0, recovery, { now: 10 });
    expect(p1.type).toBe('dispatch');
    if (p1.type === 'dispatch') {
      expect(p1.command).toEqual({ kind: 'wait', sub: null, arg: null });
      expect(p1.delayMs).toBe(AUTO_DELAY_WAIT_MS);
      expect(p1.label).toContain('代你等待恢复');
    }

    const enemy = mkView({
      phase: 'enemy',
      canAct: false,
      clock: 10,
      foeNextAt: 10,
      decision: { kind: 'wait', waitKind: 'enemy', reason: '代你等待敌方行动', untilAt: 10 },
    });
    const p2 = planAutoStep(s0, enemy, { now: 10 });
    expect(p2.type).toBe('dispatch');
    if (p2.type === 'dispatch') {
      expect(p2.command).toEqual({ kind: 'wait', sub: null, arg: null });
      expect(p2.label).toContain('代你等待敌方行动');
      expect(p2.label).toContain('10');
      expect(p2.delayMs).toBeGreaterThan(AUTO_DELAY_WAIT_MS);
    }
  });

  it('1x/2x/4x 只缩放播放等待，不改变命令与授权语义；延时下限 40ms', () => {
    const view = mkView();
    const cmd = { kind: 'action' as const, sub: 'attack', arg: null };
    const d1 = autoStepDelayMs(1, cmd);
    const d2 = autoStepDelayMs(2, cmd);
    const d4 = autoStepDelayMs(4, cmd);
    expect(d1).toBe(AUTO_DELAY_ACTION_MS);
    expect(d2).toBe(Math.round(AUTO_DELAY_ACTION_MS / 2));
    expect(d4).toBe(Math.round(AUTO_DELAY_ACTION_MS / 4));
    expect(autoStepDelayMs(4, { kind: 'wait', sub: null, arg: null })).toBeGreaterThanOrEqual(40);
    expect(autoStepDelayMs(4, cmd, mkView({ phase: 'enemy' }))).toBe(d4);
    // 同一视图，三种速度规划出的命令完全一致，只有 delayMs 不同
    const s1 = state({ mode: 'full', policy: 'steady', phase: 'running', speed: 1, authAt: 0 });
    const plans = ([1, 2, 4] as const).map((speed) =>
      planAutoStep({ ...s1, speed }, view, { now: 5 }),
    );
    const cmds = plans.map((p) => (p.type === 'dispatch' ? p.command : null));
    expect(cmds[0]).toEqual(cmds[1]);
    expect(cmds[1]).toEqual(cmds[2]);
    const delays = plans.map((p) => (p.type === 'dispatch' ? p.delayMs : -1));
    expect(delays[0]).toBeGreaterThan(delays[1]);
    expect(delays[1]).toBeGreaterThan(delays[2]);
  });

  it('暂停/等待定时器/已停/已结束一律 none：暂停绝不派活，已授权也只在 running 时规划', () => {
    const base = { mode: 'full' as const, policy: 'steady' as const, authAt: 0 };
    const view = mkView();
    for (const phase of ['paused', 'waiting', 'stopped', 'finished', 'idle'] as const) {
      expect(planAutoStep(state({ ...base, phase }), view, { now: 10 })).toEqual({ type: 'none' });
    }
    // 即便 paused 时视图是 ended 或超步数，也先返回 none，由 composable 的 pause/revoke 自己处理
    expect(
      planAutoStep(state({ ...base, phase: 'paused' }), mkView({ active: false, ended: true }), {
        now: 10,
      }),
    ).toEqual({ type: 'none' });
    // 授权态：armed 只在 running/waiting；engaged 额外含 paused（此时点招要先暂停并预览）
    expect(autoArmed(state({ ...base, phase: 'running' }))).toBe(true);
    expect(autoArmed(state({ ...base, phase: 'waiting' }))).toBe(true);
    expect(autoArmed(state({ ...base, phase: 'paused' }))).toBe(false);
    expect(autoEngaged(state({ ...base, phase: 'paused' }))).toBe(true);
    expect(autoArmed(state({ ...base, phase: 'stopped' }))).toBe(false);
    expect(autoEngaged(state({ ...base, phase: 'stopped' }))).toBe(false);
    expect(autoEngaged(state())).toBe(false);
  });

  it('120 条上限：119 还可发一条，120 即停（不再看动作/等待）', () => {
    const base = {
      mode: 'full' as const,
      policy: 'steady' as const,
      phase: 'running' as const,
      authAt: 0,
    };
    const view = mkView();
    const at119 = planAutoStep(state({ ...base, steps: AUTO_MAX_STEPS - 1 }), view, { now: 10 });
    expect(at119.type).toBe('dispatch');
    const at120 = planAutoStep(state({ ...base, steps: AUTO_MAX_STEPS }), view, { now: 10 });
    expect(at120.type).toBe('stop');
    if (at120.type === 'stop') {
      expect(at120.code).toBe('step-limit');
      expect(at120.reason).toContain('120');
    }
    // 等待也算一条：即使策略此刻要等，到上限也必须停
    const waitView = mkView({
      canAct: false,
      phase: 'cast',
      decision: { kind: 'wait', waitKind: 'recovery', reason: '恢复中', untilAt: 4 },
    });
    const waitAt120 = planAutoStep(state({ ...base, steps: 120 }), waitView, { now: 10 });
    expect(waitAt120.type).toBe('stop');
  });

  it('超时、离场/结束、结算拍：立即停，且结束用 finished 标记', () => {
    const base = { mode: 'full' as const, policy: 'steady' as const, phase: 'running' as const };
    // 墙钟超时（6 分钟）
    const fresh = planAutoStep(state({ ...base, authAt: 1000 }), mkView(), { now: 1000 + 1000 });
    expect(fresh.type).toBe('dispatch');
    const late = planAutoStep(state({ ...base, authAt: 1000 }), mkView(), {
      now: 1000 + AUTO_AUTH_TIMEOUT_MS + 1,
    });
    expect(late.type).toBe('stop');
    if (late.type === 'stop') expect(late.code).toBe('timeout');

    // 离开 combat（active=false）
    for (const ended of [false, true]) {
      const v = mkView({ active: false, ended });
      const plan = planAutoStep(state({ ...base, authAt: 0 }), v, { now: 10 });
      expect(plan.type).toBe('stop');
      if (plan.type === 'stop') {
        expect(plan.code).toBe('ended');
        expect(plan.finished).toBe(true);
      }
    }
    // 仍在 combat 但已进入 settle
    const settle = mkView({ phase: 'settle' });
    const ps = planAutoStep(state({ ...base, authAt: 0 }), settle, { now: 10 });
    expect(ps.type).toBe('stop');
    if (ps.type === 'stop') expect(ps.finished).toBe(true);
  });

  it('策略停手 / 方案动作已失效：直接停并带理由，不盲发、不降级成别的招', () => {
    const base = {
      mode: 'full' as const,
      policy: 'rush' as const,
      phase: 'running' as const,
      authAt: 0,
    };
    const hpLow = mkView({
      decision: { kind: 'stop', code: 'hp-low', reason: '抢攻停手：气血低于 20%' },
    });
    const p1 = planAutoStep(state(base), hpLow, { now: 10 });
    expect(p1.type).toBe('stop');
    if (p1.type === 'stop') {
      expect(p1.code).toBe('hp-low');
      expect(p1.reason).toContain('20%');
    }
    const stale = mkView({
      decision: {
        kind: 'action',
        actionId: 'skill:skill:焚山掌',
        sub: 'skill',
        arg: '焚山掌',
        label: '焚山掌',
        reason: 'x',
        endsAt: 5,
        nextInputAt: 8,
        mpCost: 25,
        riskyHp: false,
      },
      action: {
        id: 'skill:skill:焚山掌',
        legal: false,
        allowed: false,
        policyAllowed: false,
        reason: '灵力不足',
      },
      actions: [],
    });
    const p2 = planAutoStep(state(base), stale, { now: 10 });
    expect(p2.type).toBe('stop');
    if (p2.type === 'stop') {
      expect(p2.code).toBe('action-unavailable');
      expect(p2.reason).toContain('停');
    }
  });
});

describe('B5 半自动：关键时点交还、不替玩家做关键选择', () => {
  const base = {
    mode: 'semi' as const,
    policy: 'steady' as const,
    phase: 'running' as const,
    authAt: 0,
  };

  it('普通拍（无关键时点、策略仍选合法动作）才代出招', () => {
    const plan = planAutoStep(state(base), mkView(), { now: 10 });
    expect(plan.type).toBe('dispatch');
    if (plan.type === 'dispatch') expect(plan.command.kind).toBe('action');
  });

  it('重击前最后窗口 / 打断窗口 / 新代价 / 转段：任一关键时点都 handover，即使策略已给出动作', () => {
    const moments = [
      { kind: 'heavy' as const, reason: '第 20 拍重击；这是最后一次可输入时机' },
      { kind: 'interrupt' as const, reason: '第 14 拍蓄势将成；最后可打断时机' },
      {
        kind: 'cost' as const,
        actionId: 'skill:skill:焚山掌',
        reason: '下一步「焚山掌」会消耗 25 点灵力，属于新代价',
      },
    ];
    for (const m of moments) {
      const view = mkView({ keyMoments: [m] });
      const plan = planAutoStep(state(base), view, { now: 10 });
      expect(plan.type).toBe('handover');
      if (plan.type === 'handover') {
        expect(plan.code).toBe(`handover:${m.kind}`);
        expect(plan.reason).toContain(m.reason);
        expect(plan.reason).toContain('最后一步由你决定');
      }
    }
    // 转段：对比授权时基线的 turnKey
    const changed = mkView({ turnKey: 'practice|1|p2|别的敌人' });
    const pPhase = planAutoStep(
      state({ ...base, baselineTurnKey: 'practice|0|p1|木人' }),
      changed,
      {
        now: 10,
      },
    );
    expect(pPhase.type).toBe('handover');
    if (pPhase.type === 'handover') {
      expect(pPhase.code).toBe('handover:phase');
      expect(pPhase.reason).toContain('转段');
    }
    // 同一基线 → 不因 turnKey 交还
    const same = planAutoStep(state({ ...base, baselineTurnKey: 'practice|0|p1|木人' }), mkView(), {
      now: 10,
    });
    expect(same.type).toBe('dispatch');
  });

  it('半自动遇到策略停手（血线/重击无招/无方案）也交还，不代做决定；恢复/敌方等待仍可代等', () => {
    const stops: CombatPolicyDecision[] = [
      { kind: 'stop', code: 'hp-low', reason: '稳守停手：气血低于 35%' },
      { kind: 'stop', code: 'threat', reason: '抢攻停手：重击将至不赌命' },
      { kind: 'stop', code: 'no-action', reason: '此刻没有符合边界且合法的动作' },
    ];
    for (const decision of stops) {
      const plan = planAutoStep(state({ ...base, baselineTurnKey: 'k' }), mkView({ decision }), {
        now: 10,
      });
      expect(plan.type).toBe('handover');
      if (plan.type === 'handover') {
        expect(plan.code).toBe(`handover:${(decision as { code: string }).code}`);
        expect(plan.reason).toContain('关键选择不由自动代做');
      }
    }
    // 等待（恢复/敌方行动）不需要玩家输入：半自动继续代等
    const waitView = mkView({
      phase: 'cast',
      canAct: false,
      decision: { kind: 'wait', waitKind: 'recovery', reason: '恢复中', untilAt: 4 },
    });
    const pWait = planAutoStep(state({ ...base, baselineTurnKey: 'k' }), waitView, { now: 10 });
    expect(pWait.type).toBe('dispatch');
    if (pWait.type === 'dispatch') expect(pWait.command.kind).toBe('wait');
  });
});

describe('B5 自动停机说明文案（由策略常量生成，不写死数字）', () => {
  it('稳守/抢攻分别列出各自边界与通用停止条件', () => {
    expect(autoStopPolicyText(state())).toContain('稳守');
    const steady = autoStopPolicyText(state({ policy: 'steady' }));
    expect(steady).toContain('气血低于 35%');
    expect(steady).toContain('120');
    expect(steady).toContain('6 分钟');
    expect(steady).toContain('切后台');
    const rush = autoStopPolicyText(state({ policy: 'rush' }));
    expect(rush).toContain('气血低于 20%');
    expect(rush).toContain('不足 40%');
    expect(rush).toContain('120');
  });
});

describe('停手交还后的下一步引导（handoverGuide）', () => {
  const stopReason = '稳守停手：气血 34.0% 低于 35%，交还给你决定';
  const stoppedAtLowHp = state({
    mode: 'manual',
    policy: 'steady',
    phase: 'stopped',
    code: 'hp-low',
    reason: stopReason,
  });
  const lowHpView = (over: Partial<CombatPolicyView> = {}) =>
    mkView({
      practice: false,
      hp: { cur: 34, max: 100, pct: 0.34 },
      decision: { kind: 'stop', code: 'hp-low', reason: stopReason },
      ...over,
    });

  it('全自动策略停手：仍在我方战斗态 → 给出「胜负未分」+ 真实可用入口 + 停手原因', () => {
    const guide = handoverGuide(lowHpView(), stoppedAtLowHp);
    expect(guide).toBeTruthy();
    expect(guide!.title).toContain('胜负未分');
    expect(guide!.title).not.toContain('战败');
    expect(guide!.reason).toBe(stopReason);
    const text = guide!.options.join('\n');
    expect(text).toContain('亲自出手');
    expect(text).toContain('1 个可选');
    expect(text).toContain('主动等待');
    expect(text).toContain('重新授权');
    // 非演武：不提示退出演武
    expect(text).not.toContain('退出演武');
  });

  it('半自动关键时点交还（决策仍是出招）：同样给引导，原因取自动停机原因', () => {
    const semi = state({
      mode: 'manual',
      policy: 'rush',
      phase: 'stopped',
      code: 'handover:heavy',
      reason: '敌方重击将至（半自动在此停下，最后一步由你决定）',
    });
    const guide = handoverGuide(
      mkView({
        decision: {
          kind: 'action',
          actionId: 'base:attack',
          sub: 'attack',
          arg: null,
          label: '普攻',
          reason: '先出手',
          endsAt: 3,
          nextInputAt: 4,
          mpCost: 0,
          riskyHp: false,
        },
      }),
      semi,
    );
    expect(guide).toBeTruthy();
    expect(guide!.reason).toContain('重击将至');
  });

  it('此刻没有合法招式：只列真实可用项（不写「亲自出手」），演武局才提退出演武', () => {
    const view = lowHpView({
      practice: true,
      legalActionIds: [],
      allowedActionIds: [],
      actions: [
        {
          id: 'base:attack',
          source: 'base',
          label: '普攻',
          sub: 'attack',
          arg: null,
          legal: false,
          reason: '窗口不够',
          policyAllowed: true,
          policyReason: null,
          allowed: false,
          ticks: 3,
          recovery: 1,
          endsAt: 3,
          nextInputAt: 4,
          mpCost: 0,
          mpAfter: 100,
          riskyHp: false,
          damageLike: true,
          usesLeft: null,
        },
      ],
    });
    const guide = handoverGuide(view, stoppedAtLowHp);
    expect(guide).toBeTruthy();
    const text = guide!.options.join('\n');
    expect(text).not.toContain('亲自出手');
    expect(text).toContain('主动等待');
    expect(text).toContain('退出演武');
  });

  it('不是停手交还就不引导：暂停/运行/结束/结算/超时/改策略后已可出招', () => {
    const view = lowHpView();
    // 暂停中、运行中、未停手的 idle：都还没到「停手后」
    for (const phase of ['paused', 'running', 'idle', 'waiting'] as const) {
      expect(handoverGuide(view, state({ ...stoppedAtLowHp, phase }))).toBeNull();
    }
    // 战斗已结束 / 已结算 / 不可读
    expect(handoverGuide(lowHpView({ ended: true }), stoppedAtLowHp)).toBeNull();
    expect(handoverGuide(lowHpView({ active: false }), stoppedAtLowHp)).toBeNull();
    expect(handoverGuide(lowHpView({ phase: 'settle' }), stoppedAtLowHp)).toBeNull();
    expect(handoverGuide(null, stoppedAtLowHp)).toBeNull();
    // 超时/步数上限/读档等停机：即使视图里策略仍是 stop，码不是交还码也不引导（除非是真实策略停手）
    const timeoutView = mkView({
      decision: {
        kind: 'action',
        actionId: 'base:attack',
        sub: 'attack',
        arg: null,
        label: '普攻',
        reason: '先出手',
        endsAt: 3,
        nextInputAt: 4,
        mpCost: 0,
        riskyHp: false,
      },
    });
    expect(handoverGuide(timeoutView, state({ ...stoppedAtLowHp, code: 'timeout' }))).toBeNull();
    expect(handoverGuide(timeoutView, state({ ...stoppedAtLowHp, code: 'stale-plan' }))).toBeNull();
    // 改选另一策略后当前视图已可出招：旧 hp-low 码不再引导（避免用旧原因误导）
    expect(handoverGuide(timeoutView, state({ ...stoppedAtLowHp, policy: 'rush' }))).toBeNull();
  });
});
