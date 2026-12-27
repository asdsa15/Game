import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  WORLD_ACTIONS,
  apply,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  toLegacyView,
  type GameState,
} from '@wendao/core';
import {
  buildAdvancedPanelsModel,
  buildFamilyModel,
  buildLifeModel,
  buildMetaModel,
  buildShintoModel,
  makeAdvancedWorldAction,
  type AdvancedAction,
  type AdvancedPageModel,
} from './advanced-panel-model';

function startedState(): GameState {
  let state = createGame({ seed: 'advanced-panel-test', contentVersion: CONTENT_VERSION });
  state = apply(
    state,
    cmdCreate,
    { name: '进阶面板测试', rootEls: ['wood'] },
    { content: CONTENT },
  ).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  return state;
}

function collectActions(page: AdvancedPageModel): AdvancedAction[] {
  const actions = [...page.actions];
  for (const section of page.sections) {
    for (const card of section.cards) if (card.action) actions.push(card.action);
  }
  return actions;
}

describe('advanced panel model', () => {
  it('未知动作降级为 null，已登记动作保留精确参数', () => {
    expect(makeAdvancedWorldAction('not_a_world_action', [], '未知', '')).toBeNull();
    const action = makeAdvancedWorldAction('do_clanluck', ['shen'], '族运泽信', '');
    expect(action).toMatchObject({ name: 'do_clanluck', args: ['shen'] });
    expect(WORLD_ACTIONS).toContain(action?.name);
  });

  it('家族空态从内容派生立族条件，不硬编码消耗', () => {
    const content = {
      CLAN: { foundCost: 1234, foundRealm: 4 },
      SECT: { name: '测试宗', ranks: [] },
    };
    const model = buildFamilyModel(
      { phase: 'play', cultivation: 'xian', xRealm: 3, stones: 9999, merit: 2 },
      content,
    );
    expect(model.empty?.title).toBe('尚未创立家族');
    expect(model.actions[0]).toMatchObject({
      name: 'do_clanfound',
      args: [],
      disabledReason: '需仙道境界 4',
    });
    const poor = buildFamilyModel(
      { phase: 'play', cultivation: 'xian', xRealm: 4, stones: 1233 },
      content,
    );
    expect(poor.actions[0]?.disabledReason).toBe('尚缺 1 灵石');
  });

  it('家族展示族阶、产业、成员与宗门贡献，并生成安全动作', () => {
    const model = buildFamilyModel({
      phase: 'play',
      cultivation: 'xian',
      xRealm: 3,
      stones: 100_000,
      merit: 88,
      sect: { rank: 1, contrib: 321 },
      clan: {
        name: '李氏',
        lv: 1,
        pop: 120,
        luck: 360,
        ident: 'di',
        rules: ['guard'],
        founded: 12,
        ind: { farm: 20, work: 10, trade: 0, study: 0 },
        elder: 'jin',
      },
      disciples: [{ id: '弟子甲', days: 30, stage: 1 }],
    });
    expect(model.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '宗门贡献', value: '321' }),
        expect.objectContaining({ label: '族人', value: '120' }),
        expect.objectContaining({ label: '族运', value: '360' }),
        expect.objectContaining({ label: '预计月产' }),
      ]),
    );
    expect(model.sections.find((section) => section.id === 'industries')?.cards[0]?.tags).toContain(
      '已分配 20 人',
    );
    expect(model.sections.find((section) => section.id === 'industries')?.cards[1]?.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '预计月产', value: '灵石 +10/月' }),
      ]),
    );
    expect(
      model.sections.find((section) => section.id === 'projects')?.cards[0]?.actions?.[0],
    ).toMatchObject({ name: 'do_clanproject', args: ['marriage'] });
    expect(model.sections.find((section) => section.id === 'members')?.cards[0]?.title).toBe(
      '弟子甲',
    );
    expect(model.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'do_clanup', args: [] }),
        expect.objectContaining({ name: 'do_clanabsorb', args: [] }),
      ]),
    );
    // B10：族运两键不再并入 actions，改由 luckActions 分段二选一。
    expect(model.actions.some((action) => action.name === 'do_clanluck')).toBe(false);
    expect(model.luckActions?.xiuwei).toMatchObject({ name: 'do_clanluck', args: ['xiuwei'] });
    expect(model.luckActions?.shen).toMatchObject({ name: 'do_clanluck', args: ['shen'] });

    const councilModel = buildFamilyModel({
      phase: 'play',
      cultivation: 'xian',
      xRealm: 3,
      stones: 1000,
      clan: {
        name: '李氏',
        lv: 1,
        pop: 120,
        luck: 100,
        ident: 'di',
        rules: ['guard'],
        founded: 1,
        ind: { farm: 0, work: 0, trade: 0, study: 0 },
        elder: 'shou',
        councilPending: true,
      },
    });
    expect(councilModel.sections[0]?.id).toBe('council');
    expect(councilModel.sections[0]?.cards).toHaveLength(3);
    expect(councilModel.sections[0]?.cards[0]?.action).toMatchObject({
      name: 'do_clancouncil',
      args: ['shou'],
    });

    const scarModel = buildFamilyModel({
      phase: 'play',
      cultivation: 'xian',
      xRealm: 3,
      stones: 500,
      breakScars: [{ id: 'destiny', realm: 2 }],
      clan: {
        name: '李氏',
        lv: 1,
        pop: 120,
        luck: 120,
        ident: 'di',
        rules: [],
        founded: 1,
        ind: { farm: 0, work: 0, trade: 0, study: 0 },
        elder: 'shou',
      },
    });
    expect(scarModel.actions).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'do_clearscar', args: ['clan'] })]),
    );
  });

  it('神道展示香火柱位，买香/宣道/化香火使用内容参数并禁用不足项', () => {
    const model = buildShintoModel({
      phase: 'play',
      cultivation: 'shen',
      xianghuo: 1000,
      followers: 500,
      stones: 1000,
      pillar: 1,
      pos: 0,
      merit: 20,
      karma: 3,
      miaoHao: '清微灵应公',
      guowei: { rank: '余位' },
      xiangExchangeMonth: 0,
      miaoUp: { box: 1 },
      votive: { xiangHui: 2 },
    });
    expect(model.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '香火', value: '1,000' }),
        expect.objectContaining({ label: '信徒', value: '500' }),
        expect.objectContaining({ label: '柱位', value: '二柱 · 初位' }),
        expect.objectContaining({ label: '果位', value: '余位' }),
        expect.objectContaining({ label: '祀脉判定' }),
      ]),
    );
    expect(model.sections.some((section) => section.id === 'orthodoxy')).toBe(true);
    expect(model.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'do_preach', args: [] }),
        expect.objectContaining({ name: 'do_exch', args: ['max'] }),
      ]),
    );
    const incense = model.sections.find((section) => section.id === 'incense')?.cards[0];
    expect(incense?.action).toMatchObject({ name: 'do_buyxiang', args: ['xianXiang'] });
    expect(
      model.sections.find((section) => section.id === 'promotion')?.cards[0]?.unavailableReason,
    ).toContain('主界面');

    const poor = buildShintoModel({
      phase: 'play',
      cultivation: 'xian',
      xianghuo: 0,
      followers: 0,
      stones: 0,
      xiangExchangeMonth: 999,
    });
    expect(poor.actions.find((action) => action.name === 'do_preach')?.disabledReason).toBe(
      '需神道之身',
    );
    expect(poor.actions.find((action) => action.name === 'do_exch')?.disabledReason).toBe(
      '需神道之身',
    );
    expect(
      poor.sections.find((section) => section.id === 'incense')?.cards[0]?.action?.disabledReason,
    ).toBe('需神道之身');
  });

  it('人生展示寿元与临终状态，只在合适阶段生成转世动作', () => {
    const dying = buildLifeModel({
      phase: 'dying',
      age: 80,
      lifeMax: 120,
      pages: 2,
      dying: { reason: '寿元耗尽' },
      deathReason: '',
      legacy: { kind: 'xiuwei' },
      bloodDebt: 0.2,
      reincShown: true,
    });
    expect(dying.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '余寿', value: '40 年' }),
        expect.objectContaining({ label: '临终状态', value: '寿元耗尽' }),
        expect.objectContaining({ label: '传承', value: '修为传承' }),
      ]),
    );
    expect(
      dying.actions.find((action) => action.name === 'do_burn')?.disabledReason,
    ).toBeUndefined();
    expect(dying.actions.find((action) => action.name === 'do_rebor')?.disabledReason).toContain(
      '2 页',
    );
    expect(dying.sections.find((section) => section.id === 'dying')?.cards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: expect.objectContaining({ name: 'do_die', args: ['close'] }),
        }),
        expect.objectContaining({
          action: expect.objectContaining({ name: 'do_die', args: ['stand'] }),
        }),
      ]),
    );
    expect(
      dying.sections.find((section) => section.id === 'legacy')?.cards[0]?.action,
    ).toMatchObject({
      name: 'do_legacy',
      args: ['treasure'],
    });

    const exhausted = buildLifeModel({ phase: 'over', age: 120, lifeMax: 120, pages: 0 });
    expect(
      exhausted.actions.find((action) => action.name === 'do_rebor')?.disabledReason,
    ).toBeUndefined();
    expect(exhausted.actions.find((action) => action.name === 'do_burn')?.disabledReason).toBe(
      '没有页可烧',
    );
  });

  it('真实成就表为可见成就生成 24 类图标，隐藏成就不泄漏图标', () => {
    const model = buildMetaModel({ phase: 'play', ach: {} });
    const cards = model.sections.find((section) => section.id === 'achievements')?.cards ?? [];
    expect(cards).toHaveLength(108);
    expect(cards.filter((card) => card.artKey).length).toBeGreaterThan(0);
    expect(cards.find((card) => card.title === '隐藏成就')?.artKey).toBeUndefined();
  });

  it('元系统派生成就、目标、纪事、教程和人情领取动作', () => {
    const content = {
      ACHIEVEMENTS: [
        { id: 'a1', cat: '道', tier: 'wen', name: '初成', cond: '开始', txt: '初成说明' },
        {
          id: 'a2',
          cat: '隐',
          tier: 'tian',
          name: '隐秘',
          cond: '隐藏',
          txt: '隐藏说明',
          hidden: true,
        },
      ],
      ACH_TIERS: [{ id: 'wen', name: '传闻' }],
      GOALS: {
        xian: [
          { id: 'x1', name: '入练气', hint: '打坐', kind: 'realm', n: 1, reward: { stones: 50 } },
        ],
        shen: [],
      },
      TUTORIAL_STEPS: [{ id: 't1', name: '指引', text: '教程内容' }],
      PILL_EXT: [{ id: 'pillMp', name: '回灵丹' }],
    };
    const model = buildMetaModel(
      {
        phase: 'play',
        cultivation: 'xian',
        xRealm: 1,
        ach: { a1: { age: 16, realm: '胎息' } },
        goals: [],
        chronicle: [{ turn: 1, year: 1, month: 1, age: 16, realm: '胎息', txt: '踏入仙途' }],
        tutStep: 0,
        hooksGiven: [{ to: '故人', what: '一枚玉佩', weight: 3, done: false }],
      },
      content,
    );
    expect(model.facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '成就', value: '1 / 2' }),
        expect.objectContaining({ label: '纪事', value: '1' }),
        expect.objectContaining({ label: '未还人情', value: '1' }),
      ]),
    );
    expect(model.sections.find((section) => section.id === 'achievements')?.cards[1]?.title).toBe(
      '隐藏成就',
    );
    expect(
      model.sections.find((section) => section.id === 'goals')?.cards[0]?.facts,
    ).toContainEqual({
      label: '奖励',
      value: '灵石 50',
    });
    expect(
      model.sections.find((section) => section.id === 'tutorial')?.cards[0]?.action,
    ).toMatchObject({
      name: 'do_tut',
      args: ['next'],
    });
    expect(
      model.sections.find((section) => section.id === 'rewards')?.cards[0]?.action,
    ).toMatchObject({
      name: 'do_claim',
      args: [0],
    });
  });

  it('模型生成的代表动作可直接被 core 接受', () => {
    const base = startedState();
    const cultivate = base.domains.cultivate as Record<string, unknown>;
    cultivate.cultivation = 'both';
    cultivate.xRealm = 3;
    cultivate.pillar = 1;
    cultivate.pos = 0;
    cultivate.xianghuo = 5000;
    const economy = base.domains.economy as Record<string, unknown>;
    economy.stones = 100_000;
    economy.votive = { xiangHui: 2 };
    economy.xiangExchangeMonth = 0;
    const clan = base.domains.clan as Record<string, unknown>;
    clan.clan = {
      name: '李氏',
      lv: 1,
      pop: 120,
      luck: 500,
      ident: 'di',
      rules: ['guard'],
      founded: 1,
      ind: { farm: 20, work: 10, trade: 0, study: 0 },
      elder: 'jin',
    };
    const shinto = base.domains.shinto as Record<string, unknown>;
    shinto.followers = 500;
    shinto.miaoUp = { box: 1 };
    shinto.merit = 100;
    shinto.karma = 0;

    const legacy = toLegacyView(base);
    const family = buildFamilyModel(legacy);
    const shintoModel = buildShintoModel(legacy);
    const life = buildLifeModel({ ...legacy, phase: 'dying', pages: 2, dying: { reason: '测试' } });
    const exhaustedLife = buildLifeModel({ ...legacy, phase: 'over', pages: 0 });
    const meta = buildMetaModel({
      ...legacy,
      tutStep: 0,
      hooksGiven: [{ to: '故人', what: '玉佩', weight: 1, done: false }],
    });
    const actions = [
      ...collectActions(family),
      ...collectActions(shintoModel),
      ...collectActions(life),
      ...collectActions(exhaustedLife),
      ...collectActions(meta),
    ].filter((action) => !action.disabledReason);

    expect(actions.length).toBeGreaterThan(10);
    for (const action of actions) {
      expect(WORLD_ACTIONS).toContain(action.name);
      const state = structuredClone(base);
      if (action.name === 'do_die') state.meta.phase = 'dying';
      expect(() =>
        apply(
          state,
          cmdWorldAction,
          { name: action.name, args: action.args },
          { content: CONTENT },
        ),
      ).not.toThrow();
    }
  });

  it('总模型覆盖四个页签且空存档不产生非法动作', () => {
    const model = buildAdvancedPanelsModel({ phase: 'create' });
    expect(Object.keys(model)).toEqual(['family', 'shinto', 'life', 'meta']);
    for (const page of Object.values(model)) {
      for (const action of collectActions(page)) expect(WORLD_ACTIONS).toContain(action.name);
    }
  });

  it('新 core 写入 meta.ach 的功过格成就经 toLegacyView 显示为已达成，未达成的仍为未达成', () => {
    const state = structuredClone(startedState());
    const artFirstCard = () =>
      buildMetaModel(toLegacyView(state))
        .sections.find((section) => section.id === 'achievements')!
        .cards.find((card) => card.id === 'art_first')!;

    // 开局由 core 的成就评估写入 dao_start；尚未成功炼制的 art_first 仍未达成。
    const meta = state.domains.meta as Record<string, unknown>;
    const ach = meta.ach as Record<string, unknown>;
    expect(ach.dao_start).toBeTruthy();
    expect(ach.art_first).toBeUndefined();
    const lockedCard = artFirstCard();
    expect(lockedCard.tags ?? []).toContain('未达成');
    expect((lockedCard.facts ?? []).some((f) => f.label === '达成年龄')).toBe(false);

    // 新存档字段 domains.meta.ach（即旧视图 legacy.ach）是面板唯一读取源。
    ach.art_first = {
      y: 1,
      m: 2,
      age: 18,
      realm: '胎息·玄景轮',
      turn: 7,
    };
    const card = artFirstCard();
    const facts = card.facts ?? [];
    expect(card.tags ?? []).toContain('已达成');
    expect(facts).toContainEqual({ label: '达成年龄', value: '18 岁' });
    expect(facts).toContainEqual({ label: '达成境界', value: '胎息·玄景轮' });
  });
});
