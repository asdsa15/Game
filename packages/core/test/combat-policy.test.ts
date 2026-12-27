import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  COMBAT_POLICIES,
  apply,
  cmdCombatAction,
  cmdCombatWait,
  cmdStartCombat,
  combatPolicyHandover,
  combatPolicyView,
  combatSemiKeyMoments,
  ensureCombatClock,
  gameView,
  migrateState,
  type CombatPolicyId,
  type CombatPolicyView,
  type CombatState,
  type GameState,
} from '../src/index.ts';

const options = { content: CONTENT, now: () => 0 };
const contentArg = CONTENT as unknown as Readonly<Record<string, unknown>>;

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function start(overrides: Record<string, unknown> = {}): GameState {
  return apply(fresh(overrides), cmdStartCombat, undefined, options).state;
}

function combatOf(state: GameState): CombatState {
  return (state.domains.combat as Record<string, unknown>).combat as CombatState;
}

function viewOf(state: GameState, policy?: CombatPolicyId | null): CombatPolicyView {
  return combatPolicyView(state, contentArg, policy ? { policy } : {});
}

interface StepRecord {
  clock: number;
  kind: 'action' | 'wait';
  sub?: string;
  arg?: unknown;
  label: string;
}

function applyDecision(
  state: GameState,
  policy: CombatPolicyId,
): { state: GameState; rec: StepRecord; view: CombatPolicyView } | null {
  const view = viewOf(state, policy);
  const d = view.decision;
  if (d.kind === 'action') {
    const next =
      d.arg === null || d.arg === undefined
        ? apply(state, cmdCombatAction, { sub: d.sub }, options).state
        : apply(state, cmdCombatAction, { sub: d.sub, arg: d.arg }, options).state;
    return {
      state: next,
      view,
      rec: { clock: view.clock, kind: 'action', sub: d.sub, arg: d.arg, label: d.label },
    };
  }
  if (d.kind === 'wait') {
    const next = apply(state, cmdCombatWait, undefined, options).state;
    return { state: next, view, rec: { clock: view.clock, kind: 'wait', label: '等待' } };
  }
  return null;
}

function runFight(state: GameState, policy: CombatPolicyId, targetClock?: number) {
  let cur = state;
  const picks: StepRecord[] = [];
  const views: CombatPolicyView[] = [];
  for (let i = 0; i < 120 && cur.meta.phase === 'combat'; i += 1) {
    const view = viewOf(cur, policy);
    views.push(view);
    if (targetClock !== undefined && view.clock >= targetClock) break;
    const step = applyDecision(cur, policy);
    if (!step) break;
    picks.push(step.rec);
    cur = step.state;
  }
  return { state: cur, picks, views };
}

const FORBIDDEN = new Set([
  'pill',
  'talisman',
  'shentong',
  'quanbing',
  'favor',
  'shi',
  'dao',
  'talk',
  'flee',
  'exit-practice',
  'bluff',
  'deliver',
  'breakthrough',
]);

describe('B3/B4 combatPolicyView：只读、隔离、不耗随机', () => {
  it('开战即返回手动视图（不替玩家选招），且查询不改真实档、不动随机游标', () => {
    const state = start();
    const before = JSON.stringify(state);
    const rngBefore = state.meta.rngState;
    const drawsBefore = state.meta.rngDraws;

    const manual = viewOf(state);
    expect(manual.active).toBe(true);
    expect(manual.policy).toBeNull();
    expect(manual.decision.kind).toBe('manual');
    expect(manual.legalActionIds.length).toBeGreaterThan(0);
    expect(manual.actions.some((a) => a.legal)).toBe(true);

    for (const policy of ['steady', 'rush', 'steady', 'rush'] as const) {
      const v = viewOf(state, policy);
      expect(v.active).toBe(true);
      expect(v.policy?.id).toBe(policy);
    }

    expect(JSON.stringify(state)).toBe(before);
    expect(state.meta.rngState).toBe(rngBefore);
    expect(state.meta.rngDraws).toBe(drawsBefore);
    // 真实档上的动作清单/时钟/队列也没被 ensureCombatClock 或 ensureIntentQueue 改写
    expect(combatOf(state).phase).toBe('player');
    expect(combatOf(state).clock).toBe(0);
  });

  it('战中（守势生效、意图队列已排、冷却存在）查询同样零变异、零随机', () => {
    const state = start();
    // 走到第 8 拍：稳守会挂上守势，真实档里已有 cast/cooldown/guard 等字段。
    const at8 = runFight(state, 'steady', 8).state;
    const view8 = viewOf(at8, 'steady');
    expect(view8.clock).toBe(8);
    const before = JSON.stringify(at8);
    const rngBefore = JSON.stringify([at8.meta.rngState, at8.meta.rngDraws]);

    for (const policy of ['steady', 'rush'] as const) {
      viewOf(at8, policy);
      viewOf(at8, null);
    }

    expect(JSON.stringify(at8)).toBe(before);
    expect(JSON.stringify([at8.meta.rngState, at8.meta.rngDraws])).toBe(rngBefore);
  });

  it('先反复查询再执行，与从未查询直接执行得到完全相同的下一拍（不扰动随机次序）', () => {
    const a = start();
    const b = start();
    for (let i = 0; i < 5; i += 1) {
      viewOf(a, 'steady');
      viewOf(a, 'rush');
      viewOf(a, null);
    }
    const nextA = apply(a, cmdCombatAction, { sub: 'attack' }, options).state;
    const nextB = apply(b, cmdCombatAction, { sub: 'attack' }, options).state;
    expect(JSON.stringify(nextA)).toBe(JSON.stringify(nextB));
    expect(nextA.meta.rngState).toBe(nextB.meta.rngState);
    expect(nextA.meta.rngDraws).toBe(nextB.meta.rngDraws);
  });
});

describe('B4 策略：稳守 / 抢攻', () => {
  it('同一拍两只策略可以选出不同的合法动作，且都在内核合法清单里', () => {
    // 同步推进稳守与抢攻两条独立战斗，找到第一个“同为可行动拍、但选择不同”的时刻。
    let steady = start();
    let rush = start();
    let divergence: {
      clock: number;
      steady: CombatPolicyView;
      rush: CombatPolicyView;
    } | null = null;
    for (
      let i = 0;
      i < 40 && steady.meta.phase === 'combat' && rush.meta.phase === 'combat';
      i += 1
    ) {
      const sv = viewOf(steady, 'steady');
      const rv = viewOf(rush, 'rush');
      if (sv.clock === rv.clock && sv.decision.kind === 'action' && rv.decision.kind === 'action') {
        const sd = sv.decision;
        const rd = rv.decision;
        if (sd.actionId !== rd.actionId) {
          divergence = { clock: sv.clock, steady: sv, rush: rv };
          break;
        }
      }
      if (sv.clock < rv.clock) {
        const step = applyDecision(steady, 'steady');
        if (!step) break;
        steady = step.state;
      } else if (rv.clock < sv.clock) {
        const step = applyDecision(rush, 'rush');
        if (!step) break;
        rush = step.state;
      } else {
        const ss = applyDecision(steady, 'steady');
        const rs = applyDecision(rush, 'rush');
        if (!ss || !rs) break;
        steady = ss.state;
        rush = rs.state;
      }
    }
    expect(divergence).not.toBeNull();
    const { steady: sv, rush: rv } = divergence!;
    const sd = sv.decision as Extract<CombatPolicyView['decision'], { kind: 'action' }>;
    const rd = rv.decision as Extract<CombatPolicyView['decision'], { kind: 'action' }>;
    for (const [view, d] of [
      [sv, sd],
      [rv, rd],
    ] as const) {
      const chosen = view.actions.find((a) => a.id === d.actionId);
      expect(chosen).toBeTruthy();
      expect(chosen!.legal).toBe(true);
      expect(chosen!.policyAllowed).toBe(true);
      expect(view.legalActionIds).toContain(d.actionId);
      expect(view.allowedActionIds).toContain(d.actionId);
    }
    expect(sd.sub).not.toBe(rd.sub);
    // 相同起手（0 拍）：两边都选普通攻击（没有更优技能时不乱花资源）
    const v0s = viewOf(start(), 'steady');
    const v0r = viewOf(start(), 'rush');
    expect(v0s.decision.kind).toBe('action');
    expect(v0r.decision.kind).toBe('action');
    expect((v0s.decision as { sub: string }).sub).toBe('attack');
    expect((v0r.decision as { sub: string }).sub).toBe('attack');
  });

  it('资源锁：稳守保留至少 20 灵力（合法但会破线的招被策略拒绝并给理由），丹药在内核合法但策略不用', () => {
    const state = start({ mp: 25, skillsEquip: ['liehuo'] });
    const view = viewOf(state, 'steady');
    expect(view.mp.cur).toBe(25);

    // 丹药：内核合法（袋中有 pillHp），但策略边界拒绝——两只策略一致。
    const pillSteady = view.actions.find((a) => a.sub === 'pill' && a.arg === 'pillHp');
    expect(pillSteady).toBeTruthy();
    expect(pillSteady!.legal).toBe(true);
    expect(pillSteady!.policyAllowed).toBe(false);
    expect(pillSteady!.allowed).toBe(false);
    expect(pillSteady!.policyReason).toBeTruthy();
    const pillRush = viewOf(state, 'rush').actions.find(
      (a) => a.sub === 'pill' && a.arg === 'pillHp',
    );
    expect(pillRush!.legal).toBe(true);
    expect(pillRush!.allowed).toBe(false);

    // 耗灵招式「焚山掌」（25 灵力）：内核判定合法（灵力够、窗口够），
    // 但稳守算过“用后剩 0 < 保留 20”就拒绝并给出可读理由。
    const payingSkills = view.actions.filter(
      (a) => a.source === 'skill' && a.mpCost > 0 && a.legal,
    );
    expect(payingSkills.length).toBeGreaterThan(0);
    const broke = payingSkills.filter(
      (a) => view.mp.cur - a.mpCost < COMBAT_POLICIES.steady.reserveMp,
    );
    expect(broke.length).toBeGreaterThan(0);
    for (const a of broke) {
      expect(a.allowed).toBe(false);
      expect(a.policyAllowed).toBe(false);
      expect(a.policyReason ?? '').toContain('灵力');
      expect(a.policyReason).toContain('20');
    }
    // 同一招在灵力 45 时（用后恰好留 20）是合法的——说明锁的是“保留线”，不是无脑禁用招式。
    const enough = viewOf(start({ mp: 45, skillsEquip: ['liehuo'] }), 'steady');
    const sameSkill = enough.actions.find((a) => a.source === 'skill' && a.mpCost > 0);
    expect(sameSkill).toBeTruthy();
    expect(sameSkill!.legal).toBe(true);
    expect(sameSkill!.policyAllowed).toBe(true);
    expect(sameSkill!.allowed).toBe(true);
    expect(sameSkill!.mpAfter).toBeGreaterThanOrEqual(COMBAT_POLICIES.steady.reserveMp);

    // 策略给出的招也必须守住保留线
    const d = view.decision;
    if (d.kind === 'action') {
      const chosen = view.actions.find((a) => a.id === d.actionId)!;
      expect(view.mp.cur - chosen.mpCost).toBeGreaterThanOrEqual(COMBAT_POLICIES.steady.reserveMp);
    }
  });

  it('两只策略打完整场：全程只用合法且策略允许的招，不碰丹符/神通/人情/权柄/逃/议和/退出，步数远低于 120', () => {
    for (const policy of ['steady', 'rush'] as const) {
      const result = runFight(start(), policy);
      expect(result.picks.length).toBeGreaterThan(0);
      expect(result.picks.length).toBeLessThan(120);
      // 稳守会打完整场；抢攻在“无合法可接受动作”时会按设计停手交还玩家（phase 仍为 combat）。
      if (result.state.meta.phase === 'combat') {
        expect(result.views[result.views.length - 1]?.decision.kind).toBe('stop');
      }
      for (const pick of result.picks) {
        if (pick.kind === 'wait') continue;
        expect(FORBIDDEN.has(String(pick.sub))).toBe(false);
      }
      for (const view of result.views) {
        const d = view.decision;
        if (d.kind !== 'action') continue;
        const a = view.actions.find((item) => item.id === d.actionId);
        expect(a).toBeTruthy();
        expect(a!.legal).toBe(true);
        expect(a!.policyAllowed).toBe(true);
        expect(a!.allowed).toBe(true);
        expect(a!.reason).toBeNull();
        expect(typeof d.reason).toBe('string');
        expect(d.reason.length).toBeGreaterThan(0);
        if (policy === 'steady' && d.mpCost > 0) {
          expect(view.mp.cur - d.mpCost).toBeGreaterThanOrEqual(COMBAT_POLICIES.steady.reserveMp);
        }
        if (a!.sub === 'shentong' || a!.sub === 'talisman' || a!.sub === 'pill') {
          throw new Error(`策略 ${policy} 不应选出 ${a!.sub}`);
        }
      }
      // 等待与动作都带理由
      for (const view of result.views) {
        if (view.decision.kind === 'stop') expect(view.decision.reason.length).toBeGreaterThan(0);
        if (view.decision.kind === 'wait') expect(view.decision.reason.length).toBeGreaterThan(0);
        if (view.decision.kind === 'manual') expect(view.decision.reason.length).toBeGreaterThan(0);
      }
    }
  });

  it('无合法动作时停手（不空转、不反复等待）：窗口太窄，连防御都赶不上敌方意图', () => {
    const state = start();
    const combat = combatOf(state);
    combat.clock = 9;
    combat.playerNextAt = 9;
    combat.phase = 'player';
    ensureCombatClock(combat);
    const view = viewOf(state, 'steady');
    expect(view.canAct).toBe(true);
    expect(view.legalActionIds).toEqual([]);
    for (const policy of ['steady', 'rush'] as const) {
      const v = viewOf(state, policy);
      expect(v.decision.kind).toBe('stop');
      if (v.decision.kind === 'stop') {
        expect(v.decision.code).toBe('no-action');
        expect(v.decision.reason).toContain('停手');
      }
      expect(v.allowedActionIds).toEqual([]);
      expect(v.actions.every((a) => !a.legal)).toBe(true);
    }
  });

  it('低血停：稳守在 35% 停手，抢攻只在 20% 以下停手；无资源/低血都给出可知理由', () => {
    const low35 = start({ hp: 34 });
    const sv = viewOf(low35, 'steady');
    expect(sv.hp.pct).toBeCloseTo(0.34, 2);
    expect(sv.decision.kind).toBe('stop');
    if (sv.decision.kind === 'stop') {
      expect(sv.decision.code).toBe('hp-low');
      expect(sv.decision.reason).toContain('35');
    }
    // 抢攻在 34% 仍可出手（没有将至的重击）
    const rv34 = viewOf(low35, 'rush');
    expect(rv34.decision.kind).toBe('action');

    const low19 = start({ hp: 19 });
    const rv = viewOf(low19, 'rush');
    expect(rv.decision.kind).toBe('stop');
    if (rv.decision.kind === 'stop') {
      expect(rv.decision.code).toBe('hp-low');
      expect(rv.decision.reason).toContain('20');
    }
  });

  it('关键威胁停：重击前最后输入窗口被标为 heavy，半自动 key moments 另含转段；抢攻在低血重击前只守不赌', () => {
    // 抢攻线走到第 18 拍：此时敌方的重击（第 20 拍）已排定，这是重击前最后一个可输入拍。
    const rush18 = runFight(start(), 'rush', 18).state;
    const vR18 = viewOf(rush18, 'rush');
    expect(vR18.clock).toBe(18);
    expect(vR18.canAct).toBe(true);
    expect(vR18.foeNextAt).toBe(20);
    expect(vR18.currentIntent?.heavy).toBe(true);
    expect(vR18.currentIntent?.damaging).toBe(true);
    // 这一拍没有赶得及（≤20 拍收招）的攻势：抢攻按设计停手，不空转等待、也不赌命。
    expect(vR18.decision.kind).toBe('stop');
    if (vR18.decision.kind === 'stop') expect(vR18.decision.code).toBe('no-action');

    const heavyView = viewOf(rush18, 'steady');
    const heavy = heavyView.keyMoments.find((m) => m.kind === 'heavy');
    expect(heavy).toBeTruthy();
    expect(heavy!.reason).toContain('最后');
    expect(heavy!.reason).toContain('第 20 拍');
    // 半自动：同一拍 baseline 相同 → 只有 heavy，没有 phase；baseline 不同 → 追加 phase（转段）
    const sameBase = combatSemiKeyMoments(heavyView, heavyView.turnKey);
    expect(sameBase.some((m) => m.kind === 'heavy')).toBe(true);
    expect(sameBase.some((m) => m.kind === 'phase')).toBe(false);
    const changedBase = combatSemiKeyMoments(heavyView, 'other|0|p1|别处的敌人');
    expect(changedBase.some((m) => m.kind === 'phase')).toBe(true);
    expect(changedBase.some((m) => m.kind === 'phase' && m.reason.includes('转段'))).toBe(true);

    // 稳守：重击将至且未设防 → 先防御卸力（唯一首选）。
    expect(heavyView.decision.kind).toBe('action');
    expect((heavyView.decision as { sub: string }).sub).toBe('defend');

    // 抢攻：把同一拍的气血压到 38%（不足四成）→ 重击将至，直接停手交还玩家，不赌命。
    // 气血在旧 S 视图里按域路由读写：用隔离的深拷贝 + gameView 写，绝不碰 rush18 本身。
    const weak = JSON.parse(JSON.stringify(rush18)) as GameState;
    gameView(weak).hp = 38;
    const rvWeak = viewOf(weak, 'rush');
    expect(rvWeak.hp.cur).toBe(38);
    expect(viewOf(rush18, 'rush').hp.cur).toBe(93);
    expect(rvWeak.decision.kind).toBe('stop');
    if (rvWeak.decision.kind === 'stop') {
      expect(rvWeak.decision.code).toBe('threat');
      expect(rvWeak.decision.reason).toContain('不赌命');
      expect(rvWeak.decision.reason).toContain('第 20 拍');
    }
    expect(rvWeak.keyMoments.some((m) => m.kind === 'heavy')).toBe(true);
    // 同一拍、同一低血：稳守则选择主动防御卸力（不是停手）。
    const svWeak = viewOf(weak, 'steady');
    expect(svWeak.decision.kind).toBe('action');
    expect((svWeak.decision as { sub: string }).sub).toBe('defend');

    // 开局（第 0 拍，来袭只是普通攻势）：抢攻照常普攻。
    const rvStrong = viewOf(start(), 'rush');
    expect((rvStrong.decision as { sub: string }).sub).toBe('attack');
  });

  it('停手交还：只有仍可出手时的主动停手（hp-low/threat/no-action）算交还，结算/手动视图不算', () => {
    // 稳守 34% 血 → 真实策略停手（hp-low），此时未结算、仍在我方战斗态。
    const low = start({ hp: 34 });
    const sv = viewOf(low, 'steady');
    expect(sv.decision.kind).toBe('stop');
    const handover = combatPolicyHandover(sv);
    expect(handover).toBeTruthy();
    expect(handover!.code).toBe('hp-low');
    if (sv.decision.kind === 'stop') expect(handover!.reason).toBe(sv.decision.reason);
    expect(sv.active).toBe(true);
    expect(sv.ended).toBe(false);
    // 同一低血抢攻在 34% 仍可出手 → 不是停手。
    expect(combatPolicyHandover(viewOf(low, 'rush'))).toBeNull();
    // 手动视图（不传策略）不替玩家做停手决定。
    expect(combatPolicyHandover(viewOf(low))).toBeNull();

    // 威胁停（threat）：抢攻线第 18 拍重击将至、血压到 38% → 交还玩家。
    const rush18 = runFight(start(), 'rush', 18).state;
    const weak = JSON.parse(JSON.stringify(rush18)) as GameState;
    gameView(weak).hp = 38;
    expect(combatPolicyHandover(viewOf(weak, 'rush'))?.code).toBe('threat');

    // 无合法动作停（no-action）：窗口太窄连防御都赶不上。
    const stuck = start();
    const sc = combatOf(stuck);
    sc.clock = 9;
    sc.playerNextAt = 9;
    sc.phase = 'player';
    ensureCombatClock(sc);
    expect(combatPolicyHandover(viewOf(stuck, 'steady'))?.code).toBe('no-action');

    // 非 stop 决策（正常出招）不是交还。
    expect(combatPolicyHandover(viewOf(start(), 'rush'))).toBeNull();

    // 已结算 / 未在战斗中 / 结算阶段：即使残留 stop 决策也不算交还。
    expect(combatPolicyHandover({ ...sv, ended: true })).toBeNull();
    expect(combatPolicyHandover({ ...sv, active: false })).toBeNull();
    expect(combatPolicyHandover({ ...sv, phase: 'settle' })).toBeNull();
  });
});

describe('B3 等待推进：自动等待 vs 主动等待，恢复/敌方行动真的前进', () => {
  it('恢复中：pace=recovery、等待为自动等待（代你等待），等待后时钟推进到可出手拍', () => {
    const afterAttack = apply(start(), cmdCombatAction, { sub: 'attack' }, options).state;
    const v = viewOf(afterAttack, 'steady');
    expect(v.clock).toBe(3);
    expect(v.playerNextAt).toBe(4);
    expect(v.canAct).toBe(false);
    expect(v.pace).toBe('recovery');
    expect(v.wait.auto).toBe(true);
    expect(v.wait.active).toBe(false);
    expect(v.decision.kind).toBe('wait');
    if (v.decision.kind === 'wait') {
      expect(v.decision.waitKind).toBe('recovery');
      expect(v.decision.reason.length).toBeGreaterThan(0);
    }
    // 手动视图也会如实说“正在恢复，请先等待”
    const manual = viewOf(afterAttack);
    expect(manual.decision.kind).toBe('manual');
    expect(manual.actions.every((a) => !a.legal)).toBe(true);
    expect(manual.actions.map((a) => a.reason).filter(Boolean).length).toBeGreaterThan(0);

    const afterWait = apply(afterAttack, cmdCombatWait, undefined, options).state;
    const v2 = viewOf(afterWait, 'steady');
    expect(v2.clock).toBe(4);
    expect(v2.canAct).toBe(true);
    expect(v2.pace).toBe('ready');
    expect(v2.wait.auto).toBe(false);
    expect(v2.wait.active).toBe(true);
    expect(v2.decision.kind).toBe('action');
  });

  it('第 8 拍防御：守势 expiresAt=10 拍，敌方第 10 拍行动结算后即散（不会一直有效）', () => {
    // 手动复刻关键战例：0 攻、3 等、4 攻、7 等 → 第 8 拍可出手
    let cur = start();
    cur = apply(cur, cmdCombatAction, { sub: 'attack' }, options).state;
    cur = apply(cur, cmdCombatWait, undefined, options).state;
    cur = apply(cur, cmdCombatAction, { sub: 'attack' }, options).state;
    cur = apply(cur, cmdCombatWait, undefined, options).state;
    const at8 = viewOf(cur, 'steady');
    expect(at8.clock).toBe(8);
    expect(at8.canAct).toBe(true);
    expect(at8.foeNextAt).toBe(10);
    expect(at8.guard.active).toBe(false);
    expect(at8.guard.expiresAt).toBeNull();
    const def = at8.actions.find((a) => a.sub === 'defend');
    expect(def?.legal).toBe(true);

    // 防御（耗时 2 拍）：内核把时钟推进到第 10 拍敌方行动前（phase='enemy'），守势仍在。
    cur = apply(cur, cmdCombatAction, { sub: 'defend' }, options).state;
    const guarding = viewOf(cur, 'steady');
    expect(guarding.clock).toBe(10);
    expect(guarding.phase).toBe('enemy');
    expect(guarding.canAct).toBe(false);
    expect(guarding.pace).toBe('holding');
    expect(guarding.guard.active).toBe(true);
    expect(guarding.guard.expiresAt).toBe(10);
    expect(guarding.guard.note).toContain('第 10 拍');
    expect(guarding.guard.note).toContain('消散');
    // 守势生效中 → 代你等待敌方行动；这是自动等待（无需输入），不是主动等待
    expect(guarding.wait.auto).toBe(true);
    expect(guarding.wait.active).toBe(false);
    expect(guarding.wait.label).toContain('持守待击');
    expect(guarding.decision.kind).toBe('wait');
    if (guarding.decision.kind === 'wait') expect(guarding.decision.waitKind).toBe('enemy');
    // 当前可见意图就是第 10 拍的来袭（还没结算）
    expect(guarding.currentIntent?.at).toBe(10);
    expect(guarding.currentIntent?.damaging).toBe(true);
    expect(guarding.nextHit).not.toBeNull();
    expect(guarding.nextHit!.in).toBe(0);
    expect(guarding.nextHit!.damageText).not.toMatch(/\d+\s*点/);
    // 敌方蓄势尚未结算时，守势的确还挂着（expiresAt=10）——它是在这一拍敌方行动“结算后”才散。
    const guardState = cur;

    // 等待敌方行动：第 10 拍行动结算 → 守势被清除，轮到我方；下一个重击在第 20 拍。
    cur = apply(cur, cmdCombatWait, undefined, options).state;
    const after = viewOf(cur, 'steady');
    expect(after.clock).toBe(10);
    expect(after.canAct).toBe(true);
    expect(after.guard.active).toBe(false);
    expect(after.guard.expiresAt).toBeNull();
    expect(after.guard.label).toBe('当前无守势');
    expect(after.pace).toBe('ready');
    expect(after.foeNextAt).toBe(20);
    expect(after.currentIntent?.at).toBe(20);
    expect(after.currentIntent?.heavy).toBe(true);
    expect(after.currentIntent?.damaging).toBe(true);
    expect(after.nextHit?.at).toBe(20);
    expect(after.wait.active).toBe(true);
    expect(after.wait.auto).toBe(false);
    // 此时手动视图给出“主动等待”文案，而恢复/敌方拍是自动等待
    const manualNow = viewOf(cur);
    expect(manualNow.wait.active).toBe(true);
    expect(manualNow.wait.auto).toBe(false);
    expect(manualNow.wait.label).toContain('主动等待');
    // 静息后的守势只能重新防御才续上（第 10 拍这次防御会撑到第 20 拍行动结算）
    expect(after.actions.find((a) => a.sub === 'defend')?.legal).toBe(true);
    const reGuard = apply(cur, cmdCombatAction, { sub: 'defend' }, options).state;
    const reView = viewOf(reGuard, 'steady');
    expect(reView.clock).toBe(12);
    expect(reView.guard.active).toBe(true);
    expect(reView.guard.expiresAt).toBe(20);

    // —— 演武/其他敌人若有“蓄势→释放”意图：同一套公开规则，不虚构机制 ——
    // 把刚防御完的那一帧（我方守势生效、敌方行动未结算）的公开意图换成“第 10 拍蓄势 + 第 14 拍释放”，
    // 仅改隔离副本，验证读数与提醒：守势会在第 10 拍蓄势结算后消散，不会留到第 14 拍释放。
    const synth = JSON.parse(JSON.stringify(guardState)) as GameState;
    const sc = combatOf(synth);
    const burstIntent = {
      id: 'synth_burst',
      srcId: 'synth',
      at: 14,
      type: 'burst',
      name: '蓄势·释放',
      tell: '重击将至',
      interruptible: false,
      mul: 1.8,
      hits: 1,
    };
    sc.intentQueue = [
      {
        id: 'synth_charge',
        srcId: 'synth',
        at: 10,
        type: 'charge',
        name: '蓄势',
        tell: '气机暗蓄',
        interruptible: true,
        mul: 1,
        hits: 1,
      },
      burstIntent,
    ];
    sc.foeNextAt = 10;
    const charging = viewOf(synth, 'steady');
    expect(charging.clock).toBe(10);
    expect(charging.phase).toBe('enemy');
    expect(charging.guard.active).toBe(true);
    expect(charging.guard.expiresAt).toBe(10);
    expect(charging.pace).toBe('holding');
    // 当前意图：蓄势（非伤害、目标自身）
    expect(charging.currentIntent?.type).toBe('charge');
    expect(charging.currentIntent?.kind).toBe('charge');
    expect(charging.currentIntent?.kindLabel).toBe('蓄势');
    expect(charging.currentIntent?.name).toBe('蓄势');
    expect(charging.currentIntent?.damaging).toBe(false);
    expect(charging.currentIntent?.heavy).toBe(false);
    expect(charging.currentIntent?.target).toBe('self');
    expect(charging.currentIntent?.targetLabel).toBe('自身');
    expect(charging.currentIntent?.interruptible).toBe(true);
    expect(charging.currentIntent?.at).toBe(10);
    // 后续释放：重击、目标我方、第 14 拍
    const release = charging.intents.find((i) => i.type === 'burst');
    expect(release).toBeTruthy();
    expect(release!.kind).toBe('release');
    expect(release!.kindLabel).toBe('释放');
    expect(release!.heavy).toBe(true);
    expect(release!.damaging).toBe(true);
    expect(release!.target).toBe('me');
    expect(release!.targetLabel).toBe('我方');
    expect(release!.at).toBe(14);
    expect(release!.in).toBe(4);
    // 下一真伤害：跳过第 10 拍的蓄势（不造成伤害），落在第 14 拍释放
    expect(charging.nextHit).not.toBeNull();
    expect(charging.nextHit!.at).toBe(14);
    expect(charging.nextHit!.in).toBe(4);
    expect(charging.nextHit!.heavy).toBe(true);
    expect(charging.nextHit!.damageText).not.toMatch(/\d+\s*点/);
    // 守势到期与提醒：明确写着第 10 拍蓄势结算后就散、不会保住到第 14 拍释放
    expect(charging.guard.note).toContain('蓄势');
    expect(charging.guard.note).toContain('不会延续到释放');
    expect(
      charging.warnings.some((w) => w.includes('蓄势') && w.includes('不会保住到 14 拍')),
    ).toBe(true);

    // 敌方第 10 拍蓄势结算后的帧（守势已被公开规则清掉）：释放仍在第 14 拍，守势状态必须显示“无”。
    const afterCharge = JSON.parse(JSON.stringify(synth)) as GameState;
    const ac = combatOf(afterCharge);
    ac.clock = 10;
    ac.playerNextAt = 10;
    ac.phase = 'player';
    ac.foeNextAt = 14;
    ac.intentQueue = [burstIntent];
    const meFx = (ac as unknown as { effects?: { me?: Array<Record<string, unknown>> } }).effects;
    if (meFx?.me) meFx.me = meFx.me.filter((e) => e.type !== 'defending');
    const releasing = viewOf(afterCharge, 'steady');
    expect(releasing.clock).toBe(10);
    expect(releasing.canAct).toBe(true);
    expect(releasing.guard.active).toBe(false);
    expect(releasing.guard.expiresAt).toBeNull();
    expect(releasing.pace).toBe('ready');
    expect(releasing.currentIntent?.type).toBe('burst');
    expect(releasing.currentIntent?.kind).toBe('release');
    expect(releasing.currentIntent?.kindLabel).toBe('释放');
    expect(releasing.currentIntent?.heavy).toBe(true);
    expect(releasing.currentIntent?.damaging).toBe(true);
    expect(releasing.currentIntent?.targetLabel).toBe('我方');
    expect(releasing.currentIntent?.at).toBe(14);
    expect(releasing.nextHit?.at).toBe(14);
    expect(releasing.wait.active).toBe(true);
    expect(releasing.wait.auto).toBe(false);
    // 重击将至：稳守须先重新防御（不能误以为第 8 拍的守势还在）。
    expect(releasing.decision.kind).toBe('action');
    expect((releasing.decision as { sub: string }).sub).toBe('defend');
    expect(releasing.warnings.some((w) => w.includes('不会保住到 14 拍'))).toBe(false);
  });
});
