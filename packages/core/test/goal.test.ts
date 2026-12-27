import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  breakStatusOf,
  cmdAdvanceXun,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  deriveGoal,
  gameView,
  journeyView,
  migrateState,
  readFocus,
  storyFollowUps,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

const OPT = { content: CONTENT, now: () => 0 };

function fresh(overrides: Record<string, unknown> = {}): GameState {
  const state = migrateState(
    { ...(fixture.state as Record<string, unknown>), xiuwei: 0, ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
  (state.domains.meta as Record<string, unknown>).storyRules = { version: 2 };
  return state;
}

/** 真实新局（自然档：createGame → cmdCreate → cmdStart）。 */
function newPlay(seed = '20261227'): GameState {
  let state = createGame({ seed, contentVersion: 'test' });
  state = apply(state, cmdCreate, { mode: 'random', name: '测试修者', gender: '女' }, OPT).state;
  state = apply(state, cmdStart, undefined, OPT).state;
  (state.domains.meta as Record<string, unknown>).storyRules = { version: 2 };
  return state;
}

/** 把四条引导线都标成已了（旧档口径）→ 只保留非故事目标，便于测破境/时限/进度。 */
function noStory(state: GameState): GameState {
  const meta = state.domains.meta as Record<string, unknown>;
  const flags = { ...((meta.flags as Record<string, unknown>) ?? {}) };
  flags.eventChainDone = (CONTENT.EVENT_CHAINS as { id: string }[]).map((row) => row.id);
  meta.flags = flags;
  return state;
}

function cult(state: GameState, patch: Record<string, unknown>): GameState {
  const c = state.domains.cultivate as Record<string, unknown>;
  Object.assign(c, patch);
  return state;
}

function chain(state: GameState, args: unknown[]): GameState {
  return apply(state, cmdWorldAction, { name: 'do_chain', args }, OPT).state;
}

function world(state: GameState, name: string, args: unknown[] = []): GameState {
  return apply(state, cmdWorldAction, { name, args }, OPT).state;
}

function advance(state: GameState, xun: number): GameState {
  let next = state;
  let left = xun;
  while (left > 0) {
    const step = Math.min(12, left);
    next = apply(next, cmdAdvanceXun, { n: step }, OPT).state;
    left -= step;
  }
  return next;
}

const realms = CONTENT.XIAN_REALMS as { name: string; need: number }[];
const pillars = CONTENT.PILLARS as { name: string; need: number }[];
const stonesOf = (state: GameState): number =>
  Number((state.domains.economy as Record<string, unknown>).stones ?? 0);

function setStones(state: GameState, value: number): GameState {
  (state.domains.economy as Record<string, unknown>).stones = value;
  return state;
}

function domain(state: GameState, name: string): Record<string, unknown> {
  const domains = state.domains as Record<string, Record<string, unknown> | undefined>;
  domains[name] = domains[name] ?? {};
  return domains[name]!;
}

describe('G9 目标推导器（故事幕优先 / 破境真实资格 / 纯神双修 / 退路）', () => {
  it('真实新局：默认开篇《青岳药路》，目标先给合法下一步，不提前说闭关/破境', () => {
    const state = newPlay();
    const before = structuredClone(state);
    const view = journeyView(state, CONTENT);
    expect(state).toEqual(before); // 纯只读，不污染状态

    expect(view.stage).toBe('offer');
    expect(view.offer?.id).toBe('qingyue_yaolu');
    expect(view.offer?.volume).toBeTruthy();
    expect(view.actions.map((item) => item.id)).toEqual([
      'start',
      'preview',
      'decline',
      'practice',
    ]);
    // 真实代价与阻碍来自 core
    const cost = view.cost;
    const tableCost = Number(
      (CONTENT.EVENT_CHAINS as { id: string; steps: { cost?: { stones?: number } }[] }[]).find(
        (row) => row.id === 'qingyue_yaolu',
      )?.steps[0]?.cost?.stones ?? 0,
    );
    expect(cost.required).toBe(tableCost);
    expect(cost.paid).toBe(0);
    expect(cost.stones).toBe(stonesOf(state));
    expect(cost.affordable).toBe(stonesOf(state) >= tableCost);
    if (!cost.affordable) {
      expect(view.blockers[0]?.id).toBe('stones');
      expect(view.blockers[0]?.text).toContain(`还差 ${cost.shortfall}`);
    }
    const goal = deriveGoal(state, CONTENT);
    expect(goal.text).toBe('青岳药路 · 应下药路');
    expect(goal.cta).toEqual({ kind: 'tab', ref: 'trial·actions' });
    expect(goal.text).not.toContain('闭关');
    expect(goal.text).not.toContain('破境');
  });

  it('旧档有 active 链：续原链，不换新篇；查看/这次不去/收起零扣款', () => {
    const state = noStory(setStones(newPlay(), 500));
    (state.domains.meta as Record<string, unknown>).flags = {
      eventChainDone: ['qingfu', 'qingyue_yaolu', 'luoyan_yexing'],
      eventChain: { id: 'fangshi_caitou', step: 2, startedAt: 3, depositPaid: 10 },
    };
    const view = journeyView(state, CONTENT);
    expect(view.stage).toBe('active');
    expect(view.active?.id).toBe('fangshi_caitou');
    expect(view.active?.step).toBe(2);
    expect(view.cost.paid).toBe(10);
    expect(view.cost.required).toBe(0);
    expect(view.active?.objective).toBeTruthy();
    expect(deriveGoal(state, CONTENT).text).toBe(`演武彩头 · ${view.active!.objective}`);
  });

  it('有 offer 但灵石不足：目标给出缺口与可达来源，行动禁用并写明还差多少（不循环灰按钮）', () => {
    const state = setStones(newPlay(), 5);
    const view = journeyView(state, CONTENT);
    const start = view.actions.find((item) => item.id === 'start');
    expect(view.stage).toBe('offer');
    expect(view.cost.shortfall).toBe(15);
    expect(start?.enabled).toBe(false);
    expect(start?.disabledReason).toBe('灵石不足，还差 15（现 5）');
    expect(view.blockers[0]?.hint).toContain('历练');
    expect(view.actions.find((item) => item.id === 'practice')?.enabled).toBe(true);
    expect(deriveGoal(state, CONTENT).text).toBe('青岳药路 · 先攒 15 灵石');
  });

  it('start 只激活不扣款；advance 首幕才垫 20；二幕再 advance 不再扣；完成/结果保留可见', () => {
    let state = setStones(noStory(newPlay()), 100);
    (state.domains.meta as Record<string, unknown>).flags = {}; // 新局开篇
    state = chain(state, ['start', 'qingyue_yaolu']);
    expect(stonesOf(state)).toBe(100);
    const started = journeyView(state, CONTENT);
    expect(started.stage).toBe('active');
    expect(started.active?.step).toBe(1);
    expect(started.cost.paid).toBe(0);
    expect(started.cost.required).toBe(20);
    expect(deriveGoal(state, CONTENT).text).toBe('青岳药路 · 应下药路（应下药路）');

    state = chain(state, ['advance']);
    expect(stonesOf(state)).toBe(80);
    const step2 = journeyView(state, CONTENT);
    expect(step2.active?.step).toBe(2);
    expect(step2.cost.paid).toBe(20);
    expect(step2.cost.required).toBe(0);
    expect(step2.cost.text).toContain('已垫 20 灵石');

    state = chain(state, ['advance']);
    expect(stonesOf(state)).toBe(80); // 第二幕推进到第三幕不扣款
    const step3 = journeyView(state, CONTENT);
    expect(step3.active?.step).toBe(3);
    expect(step3.risk?.foe.name).toBe('劫道散修');
    expect(step3.actions.map((item) => item.id)).toEqual(['fight', 'practice', 'abandon']);
    expect(deriveGoal(state, CONTENT).text).toBe('青岳药路 · 护药过关（山道劫药）');

    // 第四幕：只能抉择，不自动交付
    const step4 = structuredClone(state);
    ((step4.domains.meta as Record<string, unknown>).flags as Record<string, unknown>).eventChain =
      {
        id: 'qingyue_yaolu',
        step: 4,
        startedAt: 1,
        depositPaid: 20,
      };
    const at4 = journeyView(step4, CONTENT);
    expect(at4.actions.map((item) => item.id)).toEqual([
      'choose:deliver',
      'choose:keep',
      'abandon',
    ]);
    expect(deriveGoal(step4, CONTENT).text).toBe('青岳药路 · 作出抉择：照数交付 / 私留一半');
  });

  it('结果确认前目标显示已了结果；resultDismissedSeq 后才回落；结果保留在 journey.result', () => {
    let state = setStones(noStory(newPlay()), 100);
    (state.domains.meta as Record<string, unknown>).flags = {};
    state = chain(state, ['start', 'qingyue_yaolu']);
    state = chain(state, ['advance']);
    state = chain(state, ['advance']);
    ((state.domains.meta as Record<string, unknown>).flags as Record<string, unknown>).eventChain =
      {
        id: 'qingyue_yaolu',
        step: 4,
        startedAt: 1,
        depositPaid: 20,
      };
    const meritBefore = Number((state.domains.shinto as Record<string, unknown>).merit ?? 0);
    const stonesBefore = stonesOf(state);
    state = chain(state, ['choose', 'deliver']);
    expect(stonesOf(state)).toBe(stonesBefore); // 交付不返定金
    expect(Number((state.domains.shinto as Record<string, unknown>).merit ?? 0)).toBe(
      meritBefore + 10,
    );

    const shown = journeyView(state, CONTENT);
    expect(shown.stage).toBe('result');
    expect(shown.result?.kind).toBe('chosen');
    expect(shown.result?.deposit.paid).toBe(20);
    expect(shown.result?.deposit.retained).toBe(true);
    expect(shown.result?.deposit.summary).toBe('已垫 20 灵石不退');
    expect(shown.result?.netDeltas.find((d) => d.key === 'merit')?.value).toBe(10);
    expect(shown.result?.choiceLabel).toBe('照数交付');
    expect(shown.result?.text.length).toBeGreaterThan(0);
    expect(shown.result?.note).toContain('青岳药路走到了头');
    expect(shown.result?.kindLabel).toBeTruthy();
    expect(shown.actions.map((item) => item.id)).toEqual(['continue']);
    const seq = shown.result!.seq;
    const resultText = `青岳药路 · ${shown.result!.kindLabel}`;
    expect(deriveGoal(state, CONTENT).text).toBe(resultText);

    // 客户端确认阅毕：只影响投影 stage，不改存档
    const snapshot = structuredClone(state);
    const dismissed = journeyView(state, CONTENT, { resultDismissedSeq: seq });
    expect(state).toEqual(snapshot);
    expect(dismissed.result?.seq).toBe(seq); // 结果仍保留可回看
    expect(dismissed.stage).not.toBe('result');
    const after = deriveGoal(state, CONTENT, { resultDismissedSeq: seq });
    expect(after.text).not.toBe(resultText);
  });

  it('旧档只有 eventChainDone：不靠余额猜选择，只按原规则推荐下一条；全已了则说已了/走到了头', () => {
    const state = setStones(noStory(newPlay()), 9999);
    (state.domains.meta as Record<string, unknown>).flags = { eventChainDone: ['qingyue_yaolu'] };
    const view = journeyView(state, CONTENT);
    expect(view.result).toBeNull();
    expect(view.legacyDone?.id).toBe('qingyue_yaolu');
    expect(view.legacyDone?.label).toBe('已了 · 走到了头');
    expect(view.offer?.id).toBe('qingfu');
    expect(deriveGoal(state, CONTENT).text).toBe('青蚨引 · 买下铜钱');

    const allDone = noStory(newPlay());
    const done = journeyView(allDone, CONTENT);
    expect(done.stage).toBe('legacy-done');
    expect(done.legacyDone?.label).toBe('已了 · 走到了头');
    expect(done.legacyDone?.text).toBe('演武台收了彩头。赢的是谁，台下自有公论。');
    expect(done.result).toBeNull();
  });

  it('零扣款的查看/这次不去：不激活、不扣灵石；decline 只记未接结果', () => {
    let state = setStones(newPlay(), 100);
    (state.domains.meta as Record<string, unknown>).flags = {};
    const before = structuredClone(state);
    // 查看是纯客户端，不调用命令也不写入任何状态
    expect(state).toEqual(before);
    state = chain(state, ['decline']);
    expect(stonesOf(state)).toBe(100);
    const view = journeyView(state, CONTENT);
    expect(view.stage).toBe('result');
    expect(view.result?.kind).toBe('declined');
    expect(view.result?.id).toBe('qingyue_yaolu');
    expect(view.result?.deposit.paid).toBe(0);
    expect(view.result?.deposit.summary).toBe('未扣灵石');
    expect(view.cost.affordable).toBe(true);
    expect(view.actions[0]?.id).toBe('continue');
  });

  // ---- 以下用夹具 + 全已了 flags，专门测非故事目标的优先级与口径 ----
  it('trib 优先提示备劫（已了故事后）', () => {
    expect(deriveGoal(noStory(fresh({ trib: { id: 't' } })), CONTENT)).toEqual({
      text: '备劫',
      cta: { kind: 'modal', ref: 'break' },
    });
  });

  it('只设 prep（丹药/护法/地点）不等于可破境：按真实修为进度给目标', () => {
    const goal = deriveGoal(noStory(fresh({ prep: { place: 'cave' } })), CONTENT);
    expect(goal.text).not.toBe('可破境');
    expect(goal.text).not.toBe('备破境');
    expect(goal.text).toMatch(/^闭关 0\//);
  });

  it('仙道修为满且资格全过才说可破境；资格未足说尚缺什么', () => {
    // 胎息圆满（xRealm=0 无门槛）→ 可破境
    const ready = noStory(fresh({ xRealm: 0, xiuwei: realms[0]!.need }));
    const st = breakStatusOf(ready, CONTENT);
    expect(st.resourceFull).toBe(true);
    expect(st.ready).toBe(true);
    expect(st.text).toBe('可破境');
    expect(deriveGoal(ready, CONTENT)).toEqual({
      text: '可破境',
      cta: { kind: 'modal', ref: 'break' },
    });

    // 练气圆满但功法与主灵根不合 → 尚缺：功法与灵根不合
    const badRoots = noStory(
      fresh({ xRealm: 1, xiuwei: realms[1]!.need, gongfa: ['liehuo'], rootEls: ['不存在之根'] }),
    );
    const s1 = breakStatusOf(badRoots, CONTENT);
    expect(s1.ready).toBe(false);
    expect(s1.resourceFull).toBe(true);
    expect(s1.blocked.map((b) => b.id)).toEqual(['roots']);
    expect(s1.text).toBe('尚缺：功法与灵根不合');
    expect(s1.hint ?? '').toBe('');
    const g1 = deriveGoal(badRoots, CONTENT);
    expect(g1).toEqual({
      text: '尚缺：功法与灵根不合',
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
    expect(g1.text).not.toContain('备破境');

    // 筑基圆满但没读通道书 → 尚缺：尚未读通道书
    const noBook = noStory(fresh({ xRealm: 2, xiuwei: realms[2]!.need, gongfa: ['juqi'] }));
    const s2 = breakStatusOf(noBook, CONTENT);
    expect(s2.ready).toBe(false);
    expect(s2.blocked.map((b) => b.id)).toEqual(['book']);
    expect(s2.text).toBe('尚缺：尚未读通道书');
    expect(s2.blocked[0]?.hint ?? '').toContain('道书');
    expect(deriveGoal(noBook, CONTENT).text).toBe('尚缺：尚未读通道书');
  });

  it('纯神按香火/柱位门槛，不套仙道修为分母；神道资格未足说尚缺哪项', () => {
    const base = noStory(fresh());
    const shen = cult(base, {
      cultivation: 'shen',
      xRealm: 0,
      xiuwei: 0,
      xianghuo: 0,
      pillar: 0,
    });
    expect(deriveGoal(shen, CONTENT).text).toBe('守庙 0/400');
    expect(deriveGoal(shen, CONTENT).text).not.toContain('修为');

    const ready = cult(structuredClone(base), {
      cultivation: 'shen',
      xRealm: 0,
      xiuwei: 0,
      xianghuo: pillars[0]!.need,
      pillar: 0,
    });
    const st = breakStatusOf(ready, CONTENT);
    expect(st.line).toBe('shen');
    expect(st.ready).toBe(true);
    expect(deriveGoal(ready, CONTENT).text).toBe('可破境');

    // 二柱香火已满，但虔诚不足（当前「常来上香」未达「日日供奉」）→ 尚缺
    const blocked = cult(structuredClone(base), {
      cultivation: 'shen',
      xRealm: 0,
      xiuwei: 0,
      xianghuo: pillars[1]!.need,
      pillar: 1,
    });
    domain(blocked, 'shinto').piety = 1;
    const sb = breakStatusOf(blocked, CONTENT);
    expect(sb.ready).toBe(false);
    expect(sb.resourceFull).toBe(true);
    expect(sb.blocked.map((b) => b.id)).toEqual(['piety']);
    expect(sb.text).toBe('尚缺：香火虔诚不足');
    expect(sb.blocked[0]?.hint ?? '').toContain('虔诚');
    expect(deriveGoal(blocked, CONTENT).text).toBe('尚缺：香火虔诚不足');
  });

  it('双修两条真实资源并列；资格各线各取 gate（神道侧不被仙道 gate 顶替）', () => {
    const base = noStory(fresh());
    const both = cult(structuredClone(base), {
      cultivation: 'both',
      xRealm: 0,
      xiuwei: 0,
      xianghuo: 0,
      pillar: 0,
      gongfa: ['liehuo'],
      rootEls: ['不存在之根'],
    });
    expect(deriveGoal(both, CONTENT).text).toBe(
      `双修 修为 0/${realms[0]!.need} · 香火 0/${pillars[0]!.need}`,
    );

    // 仙道修为未满、神道二柱香火已满但虔诚不足 → 未可破境，阻碍来自神道侧 piety（非仙道 roots）
    const shenBlocked = cult(structuredClone(both), {
      xRealm: 0,
      xiuwei: 0,
      xianghuo: pillars[1]!.need,
      pillar: 1,
    });
    domain(shenBlocked, 'shinto').piety = 1;
    const sb = breakStatusOf(shenBlocked, CONTENT);
    expect(sb.line).toBe('both');
    expect(sb.ready).toBe(false);
    expect(sb.resourceFull).toBe(true);
    expect(sb.blocked.map((b) => b.id)).toEqual(['shen:piety']);
    expect(sb.text).toBe('尚缺：香火虔诚不足');
    const shenLine = sb.lines.find((item) => item.line === 'shen')!;
    expect(shenLine.gateOk).toBe(false);
    expect(shenLine.canBreak).toBe(false);

    // 仙道练气圆满、功法与主灵根不合 → 尚缺：功法与灵根不合（来自仙道侧）
    const xianBlocked = cult(structuredClone(both), {
      xRealm: 1,
      xiuwei: realms[1]!.need,
      xianghuo: 0,
      pillar: 0,
    });
    const xb = breakStatusOf(xianBlocked, CONTENT);
    expect(xb.ready).toBe(false);
    expect(xb.blocked.map((b) => b.id)).toEqual(['xian:roots']);
    expect(xb.text).toBe('尚缺：功法与灵根不合');
    expect(xb.lines.find((item) => item.line === 'xian')!.canBreak).toBe(false);
    expect(deriveGoal(xianBlocked, CONTENT).text).toBe('尚缺：功法与灵根不合');

    // 神道侧仍被虔诚卡住，但仙道侧资格已过 → 可破境（各线独立）
    const halfReady = cult(structuredClone(both), {
      xRealm: 0,
      xiuwei: realms[0]!.need,
      xianghuo: pillars[1]!.need,
      pillar: 1,
    });
    domain(halfReady, 'shinto').piety = 1;
    const hr = breakStatusOf(halfReady, CONTENT);
    expect(hr.ready).toBe(true);
    expect(hr.blocked).toEqual([]);
    expect(hr.text).toBe('可破境');
    expect(hr.lines.find((item) => item.line === 'xian')!.canBreak).toBe(true);
    expect(hr.lines.find((item) => item.line === 'shen')!.canBreak).toBe(false);
    expect(deriveGoal(halfReady, CONTENT).text).toBe('可破境');
  });

  it('秘境窗口引导秘境页', () => {
    const state = noStory(fresh());
    state.domains.encounter = {
      ...(state.domains.encounter as object),
      dungeonWindow: { d1: state.meta.turn + 3 },
    };
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: '秘境',
      cta: { kind: 'tab', ref: 'trial·dungeon' },
    });
  });

  it('时限事件在窗引导时限页', () => {
    const state = noStory(fresh());
    domain(state, 'event').timed = {
      id: 'evt',
      name: '灵田将熟',
      exp: state.meta.turn + 2,
    };
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: '时限',
      cta: { kind: 'tab', ref: 'trial·timed' },
    });
  });

  it('无故事、无劫、无窗口时兜底显示真实资源进度并引导行动页', () => {
    const need = realms[0]!.need;
    const state = noStory(fresh({ xRealm: 0, xiuwei: 0 }));
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: `闭关 0/${need}`,
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
  });

  it('缺内容表时不虚构门槛：兜底为 闭关 0/—', () => {
    expect(deriveGoal(noStory(fresh()), {})).toEqual({
      text: '闭关 0/—',
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
  });

  it('无规则版本标记的旧档不走新故事：offer 恒为空，保留原 G9 备破境口径', () => {
    const legacy = newPlay();
    delete (legacy.domains.meta as Record<string, unknown>).storyRules;
    expect(journeyView(legacy, CONTENT).stage).toBe('idle');
    expect(journeyView(legacy, CONTENT).offer).toBeNull();
    const legacyFull = noStory(fresh({ xRealm: 0, xiuwei: realms[0]!.need }));
    delete (legacyFull.domains.meta as Record<string, unknown>).storyRules;
    expect(deriveGoal(legacyFull, CONTENT)).toEqual({
      text: '备破境',
      cta: { kind: 'modal', ref: 'break' },
    });
  });
});

describe('D类 · 可破境、后续承诺与真实选择后果', () => {
  /** 真实新局走到《青岳药路》第四幕并作出选择。 */
  function atQingyueResult(choice: 'deliver' | 'keep'): GameState {
    let state = setStones(noStory(newPlay()), 100);
    (state.domains.meta as Record<string, unknown>).flags = {};
    state = chain(state, ['start', 'qingyue_yaolu']);
    state = chain(state, ['advance']);
    state = chain(state, ['advance']);
    ((state.domains.meta as Record<string, unknown>).flags as Record<string, unknown>).eventChain =
      {
        id: 'qingyue_yaolu',
        step: 4,
        startedAt: 1,
        depositPaid: 20,
      };
    return chain(state, ['choose', choice]);
  }

  /** 关闭结果后按原逻辑应得到的邀约目标（数据驱动，不硬编码章节文案）。 */
  function offerGoalAfter(state: GameState, seq: number) {
    const view = journeyView(state, CONTENT, { resultDismissedSeq: seq });
    expect(view.stage).toBe('offer');
    const first = view.actions.find((item) => item.id === 'start');
    return {
      text: `${view.offer!.title} · ${first?.label ?? '应邀'}`,
      cta: { kind: 'tab' as const, ref: 'trial·actions' },
    };
  }

  it('可破境不被未接受且仍需攒钱的邀约压住；资源满资格未足先给真实缺口', () => {
    // 新局开篇《青岳药路》仍需攒 15 灵石，但修为已满且胎息无资格门槛 → 可破境。
    const ready = cult(setStones(newPlay(), 5), { xRealm: 0, xiuwei: realms[0]!.need });
    const view = journeyView(ready, CONTENT);
    expect(view.stage).toBe('offer');
    expect(view.offer?.id).toBe('qingyue_yaolu');
    expect(view.cost.shortfall).toBeGreaterThan(0);
    const status = breakStatusOf(ready, CONTENT);
    expect(status.resourceFull).toBe(true);
    expect(status.ready).toBe(true);
    expect(deriveGoal(ready, CONTENT)).toEqual({
      text: '可破境',
      cta: { kind: 'modal', ref: 'break' },
    });

    // 资源已满但资格未足：说尚缺什么，同样不能要求继续攒灵石，更不能谎称可破境。
    const blocked = cult(structuredClone(ready), {
      xRealm: 1,
      xiuwei: realms[1]!.need,
      gongfa: ['liehuo'],
      rootEls: ['不存在之根'],
    });
    const blockedStatus = breakStatusOf(blocked, CONTENT);
    expect(blockedStatus.resourceFull).toBe(true);
    expect(blockedStatus.ready).toBe(false);
    const blockedGoal = deriveGoal(blocked, CONTENT);
    expect(blockedGoal.text).toMatch(/^尚缺：/);
    expect(blockedGoal.text).not.toContain('先攒');
    expect(blockedGoal.text).not.toBe('可破境');
  });

  it('有进行中的故事幕时仍优先推进它，不被可破境抢位', () => {
    const state = cult(setStones(noStory(newPlay()), 100), {
      xRealm: 0,
      xiuwei: realms[0]!.need,
    });
    (state.domains.meta as Record<string, unknown>).flags = {
      eventChainDone: ['qingfu', 'luoyan_yexing'],
      eventChain: { id: 'qingyue_yaolu', step: 2, startedAt: 1, depositPaid: 20 },
    };
    const view = journeyView(state, CONTENT);
    expect(view.stage).toBe('active');
    expect(view.active?.id).toBe('qingyue_yaolu');
    expect(breakStatusOf(state, CONTENT).ready).toBe(true);
    expect(deriveGoal(state, CONTENT)).toEqual({
      text: `${view.title} · ${view.active!.objective}`,
      cta: { kind: 'tab', ref: 'trial·actions' },
    });

    // 上一幕留下的承诺仍在可履行期内时，进行中的新一幕同样优先于承诺。
    const withFollowUp = atQingyueResult('deliver');
    (withFollowUp.domains.meta as Record<string, unknown>).flags = {
      eventChainDone: ['qingfu', 'luoyan_yexing'],
      eventChain: { id: 'qingyue_yaolu', step: 2, startedAt: 1, depositPaid: 20 },
    };
    const activeWithFollow = journeyView(withFollowUp, CONTENT);
    expect(storyFollowUps(withFollowUp, CONTENT)).toHaveLength(1);
    expect(activeWithFollow.stage).toBe('active');
    expect(deriveGoal(withFollowUp, CONTENT)).toEqual({
      text: `${activeWithFollow.title} · ${activeWithFollow.active!.objective}`,
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
  });

  it('结果页按 choice 展示不同真实后续；关闭后活跃承诺成为下一步，优先于下一段邀约', () => {
    const deliver = atQingyueResult('deliver');
    const keep = atQingyueResult('keep');
    const deliverView = journeyView(deliver, CONTENT);
    const keepView = journeyView(keep, CONTENT);
    expect(deliverView.stage).toBe('result');
    expect(keepView.stage).toBe('result');
    expect(deliverView.result?.choiceId).toBe('deliver');
    expect(keepView.result?.choiceId).toBe('keep');
    expect(deliverView.result?.followUps).toHaveLength(1);
    expect(keepView.result?.followUps).toHaveLength(1);

    const deliverFollow = deliverView.result!.followUps[0]!;
    const keepFollow = keepView.result!.followUps[0]!;
    expect(deliverFollow.kind).toBe('ask_supply');
    expect(keepFollow.kind).toBe('cash_only');
    expect(deliverFollow.choiceId).toBe('deliver');
    expect(keepFollow.choiceId).toBe('keep');
    // 两种选择的后续文本不同，且就是从真实账本/内容渲染出的那条，不是本地另写的文案。
    expect(deliverFollow.text).not.toBe(keepFollow.text);
    expect(deliverFollow.text).toBe(storyFollowUps(deliver, CONTENT)[0]!.text);
    expect(keepFollow.text).toBe(storyFollowUps(keep, CONTENT)[0]!.text);
    expect(deliverFollow.text).toContain(deliverFollow.npcName);
    expect(deliverFollow.text).toContain(String(deliverFollow.until.year));
    expect(keepFollow.text).toContain(keepFollow.untilLabel);

    // 结果确认前仍优先结果，即使此刻修为已满足破境条件。
    const readyDeliver = cult(structuredClone(deliver), {
      xRealm: 0,
      xiuwei: realms[0]!.need,
    });
    expect(breakStatusOf(readyDeliver, CONTENT).ready).toBe(true);
    expect(deriveGoal(readyDeliver, CONTENT).text).toBe(
      `${deliverView.result!.title} · ${deliverView.result!.kindLabel}`,
    );

    // 关闭结果：下一段邀约已真实存在，但主目标先给承诺的下一步（找谁/做什么/期限）。
    const deliverSeq = deliverView.result!.seq;
    const deliverAfter = journeyView(deliver, CONTENT, { resultDismissedSeq: deliverSeq });
    expect(deliverAfter.stage).toBe('offer');
    expect(deliverAfter.offer?.id).not.toBe('qingyue_yaolu');
    const deliverGoal = deriveGoal(deliver, CONTENT, { resultDismissedSeq: deliverSeq });
    expect(deliverGoal).toEqual({
      text: deliverFollow.text,
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
    expect(deliverGoal.text).not.toContain(deliverAfter.offer!.title);

    const keepSeq = keepView.result!.seq;
    const keepAfter = journeyView(keep, CONTENT, { resultDismissedSeq: keepSeq });
    expect(keepAfter.stage).toBe('offer');
    expect(keepAfter.offer?.id).not.toBe('qingyue_yaolu');
    expect(deriveGoal(keep, CONTENT, { resultDismissedSeq: keepSeq })).toEqual({
      text: keepFollow.text,
      cta: { kind: 'tab', ref: 'trial·actions' },
    });
  });

  it('过期承诺不再展示：到期月内仍有效，越过到期月后结果与主目标都走原逻辑', () => {
    const state = atQingyueResult('deliver');
    const shown = journeyView(state, CONTENT);
    const follow = shown.result!.followUps[0]!;
    const seq = shown.result!.seq;

    // 到期月内仍可履行。
    const inWindow = structuredClone(state);
    inWindow.meta.year = follow.until.year;
    inWindow.meta.month = follow.until.month;
    expect(storyFollowUps(inWindow, CONTENT)).toHaveLength(1);
    expect(journeyView(inWindow, CONTENT).result?.followUps).toHaveLength(1);

    // 越过到期月：过期，不得继续挂在结果页或主目标。
    const expired = structuredClone(state);
    expired.meta.year = follow.until.year + (follow.until.month === 12 ? 1 : 0);
    expired.meta.month = follow.until.month === 12 ? 1 : follow.until.month + 1;
    expect(storyFollowUps(expired, CONTENT)).toEqual([]);
    const view = journeyView(expired, CONTENT);
    expect(view.stage).toBe('result');
    expect(view.result?.followUps).toEqual([]);
    const goal = deriveGoal(expired, CONTENT, { resultDismissedSeq: seq });
    expect(goal).toEqual(offerGoalAfter(expired, seq));
    expect(goal.text).not.toContain(follow.npcName);
  });

  it('条件不满足（买家已知身故）的承诺不展示也不成为目标', () => {
    const state = atQingyueResult('deliver');
    const shown = journeyView(state, CONTENT);
    const follow = shown.result!.followUps[0]!;
    const seq = shown.result!.seq;

    const npcDomain = domain(state, 'npc');
    const npcs = (npcDomain.npcs as Record<string, unknown> | undefined) ?? {};
    npcDomain.npcs = npcs;
    npcs[follow.npcId] = { ...((npcs[follow.npcId] as object | undefined) ?? {}), alive: false };

    expect(storyFollowUps(state, CONTENT)).toEqual([]);
    expect(journeyView(state, CONTENT).result?.followUps).toEqual([]);
    const goal = deriveGoal(state, CONTENT, { resultDismissedSeq: seq });
    expect(goal).toEqual(offerGoalAfter(state, seq));
    expect(goal.text).not.toContain(follow.npcName);
  });

  it('私留承诺经真实现货交付结算后不再展示，关闭结果后回到原邀约逻辑', () => {
    let state = atQingyueResult('keep');
    const shown = journeyView(state, CONTENT);
    const follow = shown.result!.followUps[0]!;
    const seq = shown.result!.seq;
    expect(follow.kind).toBe('cash_only');

    // 真实推进到二月供药缺口开启，交货前承诺仍在。
    const view = gameView(state);
    view.bagMat = { ...((view.bagMat as Record<string, number> | undefined) ?? {}), buqiCao: 6 };
    state = advance(state, 3); // 1月 → 2月
    const slot = readFocus(toLegacyView(state)).slots.find(
      (item) => item.kind === 'supply_gap' && item.status === 'open',
    );
    expect(slot).toBeTruthy();
    expect(storyFollowUps(state, CONTENT)).toHaveLength(1);
    expect(journeyView(state, CONTENT).result?.followUps).toHaveLength(1);

    // 接单 → 交付真实材料：一次真实现货交易把 cash_only 标成 settled。
    state = world(state, 'do_supply_accept', [slot!.id]);
    state = world(state, 'do_supply_deliver', [slot!.id]);
    expect(storyFollowUps(state, CONTENT)).toEqual([]);
    expect(journeyView(state, CONTENT).result?.followUps).toEqual([]);
    const goal = deriveGoal(state, CONTENT, { resultDismissedSeq: seq });
    expect(goal).toEqual(offerGoalAfter(state, seq));
    expect(goal.text).not.toContain(follow.npcName);
  });

  it('没有 followUp 的选择不编造承诺：结果无后续项，关闭后按原邀约逻辑', () => {
    let state = setStones(newPlay(), 100);
    (state.domains.meta as Record<string, unknown>).flags = {};
    state = chain(state, ['decline']);
    const view = journeyView(state, CONTENT);
    expect(view.stage).toBe('result');
    expect(view.result?.kind).toBe('declined');
    expect(view.result?.followUps).toEqual([]);
    expect(storyFollowUps(state, CONTENT)).toEqual([]);
    expect(deriveGoal(state, CONTENT, { resultDismissedSeq: view.result!.seq })).toEqual(
      offerGoalAfter(state, view.result!.seq),
    );
  });
});
