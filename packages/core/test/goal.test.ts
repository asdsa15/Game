import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  breakStatusOf,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  deriveGoal,
  journeyView,
  migrateState,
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
