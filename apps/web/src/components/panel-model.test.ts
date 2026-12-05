import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  WORLD_ACTIONS,
  apply,
  buyPriceOf,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  salePriceRow,
  sellUnitPriceOf,
  toLegacyView,
  type GameState,
} from '@wendao/core';
import {
  buildCraftModel,
  buildMarketModel,
  buildSectModel,
  makeWorldAction,
  type ContentSource,
} from './panel-model';

function startedState(): GameState {
  let state = createGame({ seed: 'panel-test', contentVersion: CONTENT_VERSION });
  state = apply(
    state,
    cmdCreate,
    { name: '面板测试', rootEls: ['wood'] },
    { content: CONTENT },
  ).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  return state;
}

function startedLegacy(): Record<string, unknown> {
  return toLegacyView(startedState());
}

describe('panel model', () => {
  it('只生成 core 已登记的世界动作，未知动作降级为 null', () => {
    expect(makeWorldAction('not_a_world_action', [], '未知', '')).toBeNull();
    const action = makeWorldAction('do_buy', ['pillHp'], '购买', '');
    expect(action).toMatchObject({ name: 'do_buy', args: ['pillHp'] });
    expect(WORLD_ACTIONS).toContain(action?.name);
  });

  it('坊市价格与 core 一致，余额不足时禁用，并按行囊分类出售', () => {
    const model = buildMarketModel({
      ...startedLegacy(),
      stones: 60,
      fame: 0,
      fate: { id: 'fuxin' },
      bag: { pillHp: 2, unknown: 4 },
      bagMat: { buqiCao: 3 },
      talismans: { fuHuo: 1 },
    });
    expect(model.buy.find((item) => item.id === 'pillHp')?.price).toBe(65);
    expect(model.buy.find((item) => item.id === 'pillHp')?.disabledReason).toBe('灵石不足');
    expect(model.buy.find((item) => item.id === 'ningYing')?.disabledReason).toBe('灵石不足');
    expect(model.sell).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'pillHp', category: 'pill', count: 2, unitPrice: 7 }),
        expect.objectContaining({ id: 'buqiCao', category: 'mat', count: 3, unitPrice: 5 }),
        expect.objectContaining({ id: 'fuHuo', category: 'tal', count: 1, unitPrice: 44 }),
      ]),
    );
    expect(model.sell.some((item) => item.id === 'unknown')).toBe(false);
  });

  it('出售显示价与买入显示价都直接读取 core 口径，不复制规则', () => {
    const legacy = {
      ...startedLegacy(),
      stones: 1000,
      month: 12,
      merit: 120,
      karma: 0,
      bag: { pillHp: 2 },
      bagMat: { buqiCao: 3 },
      talismans: { fuHuo: 1 },
    };
    const model = buildMarketModel(legacy);
    const rowsOf = (key: string) => CONTENT[key] as Record<string, unknown>[];
    const shop = rowsOf('SHOP');
    const sourceOf = (id: string, category: string) =>
      category === 'pill'
        ? rowsOf('PILL_EXT').find((row) => row.id === id)
        : category === 'tal'
          ? rowsOf('TALISMANS').find((row) => row.id === id)
          : rowsOf('MATERIAL_EXT').find((row) => row.id === id);
    for (const item of model.sell) {
      const quote = salePriceRow(
        sourceOf(item.id, item.category),
        shop.find((row) => row.id === item.id),
      );
      expect(item.unitPrice).toBe(sellUnitPriceOf(quote));
    }
    const material = shop.find((row) => row.id === 'buqiCao')!;
    expect(model.buy.find((item) => item.id === 'buqiCao')?.price).toBe(
      buyPriceOf(material, {
        fateId: '',
        fame: 0,
        month: 12,
        merit: 120,
        karma: 0,
      }),
    );
  });

  it('声望折扣和空数据不会产生非法动作', () => {
    const model = buildMarketModel({ stones: 1000, fame: 1000, bag: {}, bagMat: {} });
    expect(model.buy.find((item) => item.id === 'pillHp')?.price).toBe(48);
    expect(buildMarketModel({}, {}).sell).toEqual([]);
    expect(buildMarketModel({}, {}).buy).toEqual([]);
  });

  it('四艺从内容派生等级、材料、典籍与精确的动作参数', () => {
    const content: ContentSource = {
      CRAFT_LEVELS: [
        { lv: 1, need: 0 },
        { lv: 2, need: 100 },
      ],
      CRAFT_ARTS: [{ id: 'dan', name: '炼丹', stat: 'insight', desc: '炼丹说明' }],
      CRAFT_BOOKS: [{ id: 'book_dan', art: 'dan', name: '丹经', tier: 'huang', price: 200 }],
      MATERIAL_EXT: [{ id: 'cao', name: '灵草', price: 10 }],
      RECIPES: [
        {
          id: 'dan_test',
          kind: 'dan',
          name: '试丹',
          lv: 1,
          base: 0.75,
          mats: { cao: 2 },
          note: '试炼配方',
        },
      ],
      GATHER_SPOTS: [{ id: 'spot', name: '药谷', drops: ['cao'] }],
    };
    const model = buildCraftModel(
      {
        stones: 500,
        craftLv: { dan: 1 },
        craft: { dan: 20 },
        learnedArts: [],
        stats: { insight: 12 },
        bagMat: { cao: 1 },
      },
      content,
    );
    const art = model.arts[0];
    expect(art).toMatchObject({ level: 1, experience: 20, nextNeed: 100, statValue: 12 });
    expect(art?.recipes[0]?.action).toMatchObject({ name: 'do_craftgo', args: ['dan_test'] });
    expect(art?.recipes[0]?.action?.disabledReason).toContain('灵草');
    expect(art?.books[0]?.action).toMatchObject({ name: 'do_learnart', args: ['book_dan'] });
    // B9：双键合一后只保留单个 action；一趟/采尽由前端步进器决定参数。
    expect(model.spots[0]?.action).toMatchObject({ name: 'do_gather', args: ['spot', 1] });
    expect(buildCraftModel({}, CONTENT).spots).toEqual([]);
  });

  it('宗门空态安全，入宗后任务索引、晋升和术法参数与 core 一致', () => {
    expect(buildSectModel({ sect: null })).toMatchObject({
      joined: false,
      tasks: [],
      skills: [],
      promotion: null,
    });
    const model = buildSectModel({
      ...startedLegacy(),
      sect: { rank: 0, hall: 1, peak: null, contrib: 120 },
      skillsKnown: [],
    });
    expect(model).toMatchObject({
      joined: true,
      name: '青云宗',
      rankName: '记名弟子',
      hallName: '炼丹殿',
      contribution: 120,
      nextRankName: '外门弟子',
      nextRankNeed: 500,
    });
    expect(model.tasks[0]?.action).toMatchObject({ name: 'do_secttask', args: [0] });
    expect(model.promotion).toMatchObject({ name: 'do_sectup', args: [] });
    expect(model.promotion?.disabledReason).toContain('380');
    const skill = model.skills.find((item) => item.price === 120);
    expect(skill?.action).toMatchObject({ name: 'do_libskill', args: [skill?.id] });
  });

  it('模型生成的代表动作可直接被 core 接受', () => {
    const base = startedState();
    (base.domains.economy as Record<string, unknown>).stones = 100_000;
    (base.domains.economy as Record<string, unknown>).bagMat = {
      lanyouCao: 5,
      buqiCao: 5,
    };
    (base.domains.sect as Record<string, unknown>).sect = {
      rank: 0,
      hall: 0,
      peak: null,
      contrib: 500,
    };
    const legacy = toLegacyView(base);
    const market = buildMarketModel(legacy);
    const craft = buildCraftModel(legacy);
    const actions = [
      { name: 'do_buy', args: [market.buy[0]?.id] },
      { name: 'do_selldan', args: ['pillHp'] },
      { name: 'do_craftgo', args: [craft.arts[0]?.recipes[0]?.id] },
      { name: 'do_learnart', args: [craft.arts[0]?.books[0]?.id] },
      { name: 'do_secttask', args: [0] },
      { name: 'do_sectup', args: [] },
    ];
    for (const action of actions) {
      expect(WORLD_ACTIONS).toContain(action.name);
      expect(() =>
        apply(structuredClone(base), cmdWorldAction, action, { content: CONTENT }),
      ).not.toThrow();
    }
  });
});
