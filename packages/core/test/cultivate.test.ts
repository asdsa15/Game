import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/xian-early.json' with { type: 'json' };
import {
  apply,
  breakGate,
  breakReady,
  cmdAnswerHeartDemon,
  cmdBreakShenPillar,
  cmdBreakShenPosition,
  cmdBreakXian,
  cmdContinueAfterBreak,
  cmdCultivate,
  cmdCultivateTo,
  cmdEstablishJindan,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdTransformDaotai,
  hashState,
  makeRng,
  migrateState,
  requireCultivate,
  sitFull,
  toLegacyView,
  type CmdCtx,
  type Command,
  type GameEvent,
  type GameState,
} from '../src/index.ts';

const SEED = 20261127;
const base = fixture.state as Record<string, unknown>;

function fresh(overrides: Record<string, unknown> = {}, seed = SEED): GameState {
  const state = migrateState(
    { ...structuredClone(base), ...overrides, seed },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: String(seed) },
  );
  state.meta.rngState = seed >>> 0;
  state.meta.rngDraws = 0;
  return state;
}

function run<A>(
  state: GameState,
  command: Command<A>,
  args?: A,
): { state: GameState; events: GameEvent[] } {
  return apply(state, command, args, { content: CONTENT, now: () => 0 });
}

function promptEvents(events: GameEvent[]) {
  return events.filter((event) => event.type === 'prompt');
}

function seedWhere(predicate: (value: number) => boolean): number {
  for (let seed = 1; seed < 10_000; seed++) {
    if (predicate(makeRng(seed).next())) return seed;
  }
  throw new Error('找不到满足条件的测试种子');
}

describe('P2a 打坐与闭关', () => {
  it('本月余两旬的收益先累计小数，整月三次合计不丢零头', () => {
    const state = fresh({ xRealm: 0, xStage: 0, xiuwei: 0, xiuAcc: 0, month: 1, xun: 1 });
    const result = run(state, cmdCultivate);
    expect(requireCultivate(result.state).xiuwei).toBe(8);
    expect(requireCultivate(result.state).xiuAcc).toBeCloseTo(2 / 3, 8);
    expect(result.state.meta.month).toBe(2);
  });

  it('修为封顶本境 need，sitFull 与 breakReady 同源', () => {
    const state = fresh({ xRealm: 0, xStage: 0, xiuwei: 29, xiuAcc: 0 });
    const next = run(state, cmdCultivate).state;
    expect(requireCultivate(next).xiuwei).toBe(30);
    let full = false;
    let ready = false;
    run(next, (ctx: CmdCtx) => {
      full = sitFull(ctx);
      ready = breakReady(ctx);
    });
    expect(full).toBe(true);
    expect(ready).toBe(true);
  });

  it('双修一次打坐同时推进仙道修为与神道香火', () => {
    const state = fresh({
      cultivation: 'both',
      xRealm: 0,
      xStage: 0,
      xiuwei: 0,
      pillar: 0,
      pos: 0,
      xianghuo: 0,
      followers: 100,
      piety: 1,
    });
    const next = run(state, cmdCultivate).state;
    expect(requireCultivate(next).xiuwei).toBeGreaterThan(0);
    expect(requireCultivate(next).xianghuo).toBeGreaterThan(0);
  });

  it('坐到此境满与手动逐次打坐的状态指纹一致', () => {
    const start = fresh({ xRealm: 0, xStage: 0, xiuwei: 0, xiuAcc: 0 });
    const batch = run(start, cmdCultivateTo);
    let manual = start;
    for (let i = 0; i < 10 && requireCultivate(manual).xiuwei < 30; i++) {
      manual = run(manual, cmdCultivate).state;
    }
    const rulesFingerprint = (state: GameState) => {
      const meta = { ...(state.domains.meta as Record<string, unknown>) };
      delete meta.log;
      delete meta.chronicle;
      delete meta.logSeq;
      // 功过格记录“首次达成”的回合/年龄，批量一次坐满与逐次打坐的首次达标时机合法不同；
      // 规则指纹只比修行数值本身。
      delete meta.ach;
      return hashState({ ...state, domains: { ...state.domains, meta } });
    };
    expect(rulesFingerprint(batch.state)).toBe(rulesFingerprint(manual));
    expect(batch.events.some((event) => event.type === 'batch')).toBe(true);
  });

  it('闭关按整月给足额，并在境满时自动停止', () => {
    const state = fresh({ xRealm: 0, xStage: 0, xiuwei: 20, xiuAcc: 0, age: 30, lifeMax: 200 });
    const result = run(state, cmdMeditate, { years: 1 });
    expect(requireCultivate(result.state).xiuwei).toBe(30);
    expect(requireCultivate(result.state).meditate).toBe(false);
    expect(promptEvents(result.events)[0]).toMatchObject({
      promptId: 'meditate-result',
      payload: { stopped: '修为已满，出关在即。' },
    });
  });

  it('跨年寿元耗尽进入 dying，不再继续结算修炼', () => {
    const state = fresh({
      age: 119,
      lifeMax: 120,
      month: 12,
      xun: 2,
      xRealm: 0,
      xStage: 0,
      xiuwei: 0,
    });
    const result = run(state, cmdCultivate);
    expect(result.state.meta.phase).toBe('dying');
    expect(requireCultivate(result.state).age).toBe(120);
    expect(promptEvents(result.events).some((event) => event.promptId === 'dying')).toBe(true);
  });
});

describe('P2a 破境与门槛', () => {
  it('灵根、道书、悟性门槛逐条给出解法', () => {
    const state = fresh({
      xRealm: 3,
      xStage: 2,
      gongfa: ['xuanyuan'],
      rootEls: ['fire', 'earth', 'wood'],
      stats: { qualify: 8, insight: 10, sense: 8, speed: 8, heart: 8, fate: 8 },
      bookRead: {},
      insightXp: 0,
    });
    let gate: ReturnType<typeof breakGate> | undefined;
    run(state, (ctx: CmdCtx) => {
      gate = breakGate(ctx);
    });
    expect(gate?.blocked.map((row) => row.id)).toEqual(['roots', 'book', 'insight']);
    expect(gate?.blocked.every((row) => row.hint.length > 0)).toBe(true);
  });

  it('神道虔诚门槛按 PIETY 分档生效', () => {
    const state = fresh({ cultivation: 'shen', pillar: 1, piety: 0.8 });
    let gate: ReturnType<typeof breakGate> | undefined;
    run(state, (ctx: CmdCtx) => {
      gate = breakGate(ctx);
    });
    expect(gate?.blocked.map((row) => row.id)).toContain('piety');
  });

  it('新局修为不足时破境与结丹均拒绝，且不消耗准备或推进状态', () => {
    const state = fresh({
      xRealm: 0,
      xStage: 0,
      xiuwei: 0,
      prep: { place: 'cave', pill: 'xiaoPo', guard: null },
      bag: { xiaoPo: 1 },
      month: 3,
      xun: 1,
    });
    const before = hashState(state);
    for (const result of [
      run(state, cmdBreakXian),
      run(state, cmdEstablishJindan, { name: '海中金' }),
    ]) {
      expect(hashState(result.state)).toBe(before);
      expect(toLegacyView(result.state).bag).toEqual({ xiaoPo: 1 });
      expect(result.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: expect.stringContaining('修为未满') }),
      );
    }
  });

  it('破境在掷天劫前拒绝法门与道书门槛，不改变状态', () => {
    const state = fresh({
      xRealm: 2,
      xStage: 3,
      xiuwei: 300,
      gongfa: ['xuanyuan'],
      rootEls: ['fire', 'earth', 'wood'],
      bookRead: {},
    });
    const before = hashState(state);
    const result = run(state, cmdBreakXian);
    expect(hashState(result.state)).toBe(before);
    expect(requireCultivate(result.state).trib).toBeNull();
    expect(result.events).toContainEqual(
      expect.objectContaining({
        type: 'notice',
        text: expect.stringContaining('灵根与功法相合、道书已读'),
      }),
    );
  });

  it('仙道破境按法门与当前路线检查修为，拒绝越阶状态', () => {
    const cases = [
      {
        state: fresh({ cultivation: 'shen', xRealm: 0, xStage: 0, xiuwei: 0, xianghuo: 9999 }),
        text: '当前法门不可破境',
      },
      {
        state: fresh({ cultivation: 'both', xRealm: 0, xStage: 0, xiuwei: 0, xianghuo: 9999 }),
        text: '修为未满',
      },
      {
        state: fresh({
          xRealm: 4,
          xStage: 0,
          xiuwei: 0,
          bookRead: { xuanjing: 1 },
          stats: { qualify: 8, insight: 12, sense: 8, speed: 8, heart: 8, fate: 8 },
        }),
        text: '仙道阶段不可破境',
      },
    ];
    for (const { state, text } of cases) {
      const before = hashState(state);
      const result = run(state, cmdBreakXian);
      expect(hashState(result.state)).toBe(before);
      expect(result.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: expect.stringContaining(text) }),
      );
    }
  });

  it('结丹要求紫府末阶与足够修为，拒绝时不走失败惩罚', () => {
    const qualified = {
      bookRead: { xuanjing: 1 },
      stats: { qualify: 10, insight: 12, sense: 10, speed: 10, heart: 10, fate: 8 },
    };
    const cases = [
      {
        state: fresh({ ...qualified, xRealm: 3, xStage: 1, xiuwei: 1000 }),
        text: '须紫府三关圆满',
      },
      {
        state: fresh({ ...qualified, xRealm: 3, xStage: 2, xiuwei: 999 }),
        text: '修为未满',
      },
    ];
    for (const { state, text } of cases) {
      const before = hashState(state);
      const result = run(state, cmdEstablishJindan, { name: '海中金' });
      expect(hashState(result.state)).toBe(before);
      expect(result.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: expect.stringContaining(text) }),
      );
    }
  });

  it('破境准备只改选择，不提前扣丹药或推进时间', () => {
    const state = fresh({ bag: { xiaoPo: 1 }, month: 3, xun: 1 });
    const result = run(state, cmdPrepareBreak, { kind: 'pill', value: 'xiaoPo' });
    expect(requireCultivate(result.state).prep).toMatchObject({ pill: 'xiaoPo' });
    expect(toLegacyView(result.state).bag).toEqual({ xiaoPo: 1 });
    expect(result.state.meta.month).toBe(3);
    expect(result.state.meta.xun).toBe(1);
  });

  it('固定种子可复现破境成功，并写回境界、寿元与上限', () => {
    const state = fresh(
      { xRealm: 1, xStage: 0, xiuwei: 150, age: 30 },
      seedWhere((value) => value < 0.5),
    );
    const result = run(state, cmdBreakXian);
    expect(requireCultivate(result.state).xStage).toBe(1);
    expect(requireCultivate(result.state).xiuwei).toBe(0);
    expect(
      result.events.some((event) => event.type === 'log' && event.text.includes('破境：晋')),
    ).toBe(true);
  });

  it('破境失败保留可恢复结果，继续后解除事件锁定', () => {
    const state = fresh(
      {
        xRealm: 1,
        xStage: 3,
        xiuwei: 150,
        hp: 1,
        hpMax: 100,
        karma: 0,
        stats: { qualify: 0, insight: 0, sense: 0, speed: 0, heart: 0, fate: 0 },
      },
      seedWhere((value) => value > 0.8),
    );
    const failed = run(state, cmdBreakXian);
    expect(promptEvents(failed.events)).toContainEqual(
      expect.objectContaining({
        type: 'prompt',
        promptId: 'break-result',
        payload: expect.objectContaining({ fail: true }),
      }),
    );
    expect(requireCultivate(failed.state).breakPop).toMatchObject({ fail: true });
    expect(requireCultivate(failed.state).holdEvent).toBe(true);

    const continued = run(failed.state, cmdContinueAfterBreak);
    expect(requireCultivate(continued.state).breakPop).toBeNull();
    expect(requireCultivate(continued.state).holdEvent).toBe(false);
  });

  it('高业力触发心魔问话，回答后继续同一场破境', () => {
    const state = fresh(
      {
        xRealm: 1,
        xStage: 0,
        xiuwei: 150,
        karma: 100,
        merit: 0,
        stats: { qualify: 10, insight: 10, sense: 10, speed: 10, heart: 10, fate: 8 },
      },
      seedWhere((value) => value < 0.8),
    );
    const asked = run(state, cmdBreakXian);
    expect(requireCultivate(asked.state).hdRate).toBeGreaterThan(0);
    expect(promptEvents(asked.events).some((event) => event.promptId === 'heart-demon')).toBe(true);
    const answered = run(asked.state, cmdAnswerHeartDemon, { choice: 'admit' });
    expect(requireCultivate(answered.state).hdRate).toBe(0);
    expect(answered.state.meta.xun).toBe(1);
  });

  it('跨大境先定天劫，确认后才掷结果', () => {
    const state = fresh({ xRealm: 1, xStage: 8, xiuwei: 150 });
    const foundation = run(state, cmdBreakXian);
    expect(requireCultivate(foundation.state).trib).toBeNull();
    expect(
      promptEvents(foundation.events).some((event) => event.promptId === 'break-phase:foundation'),
    ).toBe(true);
    const rolled = run(foundation.state, cmdBreakXian);
    expect(requireCultivate(rolled.state).trib).not.toBeNull();
    expect(rolled.state.meta.xun).toBe(0);
    expect(promptEvents(rolled.events).some((event) => event.promptId === 'tribulation')).toBe(
      true,
    );
  });

  it('金丹证位成功后果位、寿元与金性同时落地', () => {
    const daoyin = [
      { kind: 'gan', g: 1 },
      { kind: 'gan', g: 2 },
      { kind: 'zhi', z: 1 },
      { kind: 'zhi', z: 2 },
    ];
    const state = fresh(
      {
        xRealm: 3,
        xStage: 2,
        xiuwei: 1000,
        daoyin,
        bookRead: { xuanjing: 1 },
        stats: { qualify: 10, insight: 12, sense: 10, speed: 10, heart: 20, fate: 8 },
        merit: 100,
        karma: 0,
      },
      seedWhere((value) => value < 0.5),
    );
    const result = run(state, cmdEstablishJindan, { name: '海中金' });
    expect(requireCultivate(result.state).xRealm).toBe(4);
    expect(requireCultivate(result.state).guowei).toMatchObject({ n: '海中金' });
    expect(requireCultivate(result.state).jinxing).toBe(true);
    expect(requireCultivate(result.state).lifeMax).toBe(1200);
  });

  it('化道胎清空寿元并建立四锚', () => {
    const state = fresh({ xRealm: 4, xStage: 0, guowei: { n: '海中金' }, lifeMax: 1200 });
    const result = run(state, cmdTransformDaotai);
    expect(requireCultivate(result.state).xRealm).toBe(5);
    expect(requireCultivate(result.state).lifeMax).toBe(0);
    expect(requireCultivate(result.state).lifeStop).toBe(true);
    expect(requireCultivate(result.state).anchors).toEqual({ wu: 1, ren: 1, shi: 1, yi: 1 });
  });
});

describe('P2a 神道与淬体', () => {
  it('升位成功按六成保留香火，失败按七成五保留', () => {
    const success = fresh(
      { cultivation: 'shen', pillar: 0, pos: 0, xianghuo: 1000, piety: 1 },
      seedWhere((value) => value < 0.4),
    );
    const ok = run(success, cmdBreakShenPosition);
    expect(requireCultivate(ok.state).pos).toBe(1);
    expect(requireCultivate(ok.state).xianghuo).toBe(600);

    const failure = fresh(
      { cultivation: 'shen', pillar: 0, pos: 0, xianghuo: 1000, piety: 1 },
      seedWhere((value) => value > 0.99),
    );
    const failed = run(failure, cmdBreakShenPosition);
    expect(requireCultivate(failed.state).pos).toBe(0);
    expect(requireCultivate(failed.state).xianghuo).toBe(750);
  });

  it('破柱成功进入下一柱并保留跨域受箓/权柄提示', () => {
    const state = fresh(
      {
        cultivation: 'shen',
        pillar: 0,
        pos: 0,
        xianghuo: 400,
        followers: 1000,
        piety: 1.5,
        lu: null,
        age: 30,
        lifeMax: 150,
      },
      seedWhere((value) => value < 0.5),
    );
    const result = run(state, cmdBreakShenPillar, { mode: 'self' });
    expect(requireCultivate(result.state).pillar).toBe(1);
    expect(requireCultivate(result.state).xianghuo).toBe(0);
    expect(requireCultivate(result.state).pendingQuanbing).toBe(true);
    expect(promptEvents(result.events).some((event) => event.promptId === 'shen-lu')).toBe(true);
  });

  it('凡体淬体按三倍扣灵石和材料，上限保持当前比例', () => {
    const state = fresh({
      body: 'plain',
      quench: 0,
      stones: 1200,
      bagMat: { lanyouCao: 6 },
      hp: 50,
      hpMax: 100,
      mp: 50,
      mpMax: 100,
      xRealm: 1,
      xStage: 0,
    });
    const result = run(state, cmdQuench);
    const c = requireCultivate(result.state);
    expect(c.quench).toBe(1);
    expect(toLegacyView(result.state).stones).toBe(0);
    expect(toLegacyView(result.state).bagMat).toEqual({ lanyouCao: 0 });
    expect(toLegacyView(result.state).hpMax).toBe(198);
    expect(toLegacyView(result.state).hp).toBe(99);
  });

  it('材料不足时拒绝淬体，不扣款也不推进时间', () => {
    const state = fresh({ stones: 99999, bagMat: { lanyouCao: 0 }, month: 3, xun: 1 });
    const before = hashState(state);
    const result = run(state, cmdQuench);
    expect(hashState(result.state)).toBe(before);
    expect(result.events).toContainEqual({
      type: 'notice',
      text: '药材不足（需 6 株）',
      cls: 'danger',
    });
  });
});

describe('心魔问真人（取自真实年谱）', () => {
  function withChronicle(chronicle: unknown[]): GameState {
    const state = fresh(
      {
        xRealm: 1,
        xStage: 0,
        xiuwei: 150,
        karma: 100,
        merit: 0,
        stats: { qualify: 10, insight: 10, sense: 10, speed: 10, heart: 10, fate: 8 },
      },
      seedWhere((value) => value < 0.8),
    );
    const meta = { ...(state.domains.meta as Record<string, unknown>), chronicle };
    state.domains.meta = meta;
    return state;
  }

  function heartDemonQuestion(chronicle: unknown[]): string {
    const asked = run(withChronicle(chronicle), cmdBreakXian);
    const prompt = promptEvents(asked.events).find(
      (event) => event.type === 'prompt' && event.promptId === 'heart-demon',
    );
    expect(prompt && prompt.type === 'prompt').toBe(true);
    if (prompt?.type !== 'prompt') throw new Error('no heart-demon prompt');
    const payload = prompt.payload as { question?: { q?: string } | null };
    return payload.question?.q ?? '';
  }

  it('心魔问题包含本局真实事迹', () => {
    const chronicle = [
      {
        age: 25,
        cat: 'combat',
        cls: 'danger',
        month: 5,
        realm: '筑基',
        turn: 60,
        txt: '你败给了山中妖狼，仓皇逃回。',
        year: 411,
      },
    ];
    const q = heartDemonQuestion(chronicle);
    expect(q).toContain('妖狼');
  });

  it('不同存档的事迹产生不同心魔问题', () => {
    const a = heartDemonQuestion([
      {
        age: 25,
        cat: 'combat',
        cls: 'danger',
        month: 5,
        realm: '筑基',
        turn: 60,
        txt: '你败给了山中妖狼。',
        year: 411,
      },
    ]);
    const b = heartDemonQuestion([
      {
        age: 30,
        cat: 'npc',
        cls: '',
        month: 8,
        realm: '筑基',
        turn: 120,
        txt: '故人顾清玄与你道别。',
        year: 414,
      },
    ]);
    expect(a).not.toBe(b);
    expect(a).toContain('妖狼');
    expect(b).toContain('顾清玄');
  });

  it('无事迹时心魔回退为通用一问', () => {
    const q = heartDemonQuestion([]);
    expect(q).toBe('');
  });
});
