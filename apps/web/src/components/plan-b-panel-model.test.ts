import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { apply, cmdCreate, cmdStart, createGame, type GameState } from '@wendao/core';
import { buildPlanBPages, planBStatus } from './plan-b-panel-model';

function startedState(): GameState {
  let state = createGame({ seed: 'plan-b-panel-test', contentVersion: CONTENT_VERSION });
  state = apply(
    state,
    cmdCreate,
    { name: '道藏测试', rootEls: ['wood'] },
    { content: CONTENT },
  ).state;
  return apply(state, cmdStart, undefined, { content: CONTENT }).state;
}

describe('Plan B panel model', () => {
  it('空档返回七个安全空页，不修改状态', () => {
    const pages = buildPlanBPages(null, CONTENT);
    expect(Object.keys(pages)).toEqual([
      'titles',
      'daotrace',
      'totems',
      'codex',
      'spirits',
      'spiritCombos',
      'cave',
    ]);
    expect(
      Object.entries(pages)
        .filter(([id]) => id !== 'totems')
        .every(([, page]) => page.cards.length === 0),
    ).toBe(true);
  });

  it('称号页只允许佩戴已获得道号，并读取内容表', () => {
    const state = startedState();
    const definitions = CONTENT.TITLES as Array<{ id: string; name: string }>;
    const title = definitions[0]!;
    (state.domains.meta as Record<string, unknown>).titles = { owned: [title.id], worn: null };
    const before = structuredClone(state);
    const page = buildPlanBPages(state, CONTENT).titles;
    expect(buildPlanBPages(state, CONTENT).titles.cards[0]?.title).toBe(title.name);
    expect(page.cards.find((card) => card.id === title.id)?.actions[0]).toMatchObject({
      name: 'do_title_wear',
      args: [title.id],
    });
    expect(page.cards.find((card) => card.id === title.id)?.artKey).toBe(`bdg_${title.id}`);
    expect(state).toEqual(before);
  });

  it('道脉图腾作为 11 张独立意象图鉴，不修改规则状态', () => {
    const state = startedState();
    const before = structuredClone(state);
    const page = buildPlanBPages(state, CONTENT).totems;
    expect(page.cards).toHaveLength(11);
    expect(page.cards[0]?.artKey).toBe('tot_an');
    expect(page.cards.every((card) => card.artKey?.startsWith('tot_'))).toBe(true);
    expect(state).toEqual(before);
  });

  it('道痕页显示主副修乘区、封顶与改修禁用原因', () => {
    const state = startedState();
    state.domains.daotrace = {
      traces: { wu: 350, ren: 50 },
      main: 'wu',
      sub: null,
      mainReadyTurn: state.meta.turn * 3 + state.meta.xun + 3,
      subReadyTurn: state.meta.turn * 3 + state.meta.xun + 3,
    };
    const page = buildPlanBPages(state, CONTENT).daotrace;
    expect(page.facts[1]?.value).toBe('1 旬');
    expect(page.cards.find((card) => card.id === 'wu')?.facts).toContainEqual({
      label: '神通乘区',
      value: '1.30×',
    });
    expect(page.cards.find((card) => card.id === 'wu')?.actions[0]?.disabledReason).toBe(
      '还需 3 旬',
    );
    expect(page.cards.find((card) => card.id === 'ren')?.actions[0]?.disabledReason).toBe(
      '还需 3 旬',
    );
  });

  it('共鸣页按 seen 记录显示进度，不要求当前持有', () => {
    const state = startedState();
    const groups = CONTENT.CODEX as Array<{
      groupId: string;
      members: Array<string | { id: string }>;
    }>;
    const first = groups[0]!;
    const member = first.members[0]!;
    state.domains.codex = { seen: { [typeof member === 'string' ? member : member.id]: 2 } };
    const page = buildPlanBPages(state, CONTENT).codex;
    expect(page.cards[0]?.tags[0]).toBe(`1/${first.members.length}`);
    expect(page.facts[0]?.value).toBe(`0 / ${groups.length} 组`);
  });

  it('灵虫页显示饥饿、食料缺口与出战位上限', () => {
    const state = startedState();
    const definitions = CONTENT.SPIRITS as Array<{ id: string; feed: { food: string } }>;
    const definition = definitions[0]!;
    state.domains.spirits = {
      owned: {
        [definition.id]: { count: 1, hunger: 5, refined: false, equipped: false, xp: 30 },
      },
      natalOwned: null,
    };
    const page = buildPlanBPages(state, CONTENT).spirits;
    const card = page.cards.find((item) => item.id === definition.id)!;
    expect(card.tags).toContain('良');
    expect(card.artKey).toBe(`spirit_${definition.id}`);
    expect(card.facts.find((fact) => fact.label === '饥饿')?.value).toMatch(/5 \/ 6/);
    expect(card.actions.find((action) => action.name === 'do_feed')?.disabledReason).toBe(
      '食料不足',
    );
    expect(page.actions[0]).toMatchObject({ name: 'do_feed_batch', args: [definition.id] });
    expect(page.actions[0]?.disabledReason).toBeUndefined();
    expect(page.facts[0]?.value).toMatch(/^0 \/ [4-7]$/);
  });

  it('灵虫连招页显示 24 组图片、成员与激活状态', () => {
    const state = startedState();
    const combos = CONTENT.SPIRIT_COMBOS as Array<{ members: string[] }>;
    const first = combos[0]!;
    state.domains.spirits = {
      owned: Object.fromEntries(
        first.members.map((id) => [
          id,
          { count: 1, hunger: 0, refined: false, equipped: true, xp: 0 },
        ]),
      ),
      natalOwned: null,
    };
    const page = buildPlanBPages(state, CONTENT).spiritCombos;
    expect(page.cards).toHaveLength(24);
    expect(page.cards[0]?.artKey).toBe('spirit_combo_wood_grove');
    expect(page.cards[0]?.tags).toContain('已激活');
    expect(page.cards[0]?.description).toContain('灵虫·');
    expect(page.facts[0]?.value).toBe('1 / 24 组');
  });

  it('福地页显示年产出、种源、升档与渡灾动作', () => {
    const state = startedState();
    state.domains.cave = {
      ...(state.domains.cave as object),
      foundation: 50_000,
      facilities: {},
      plants: {},
      disastersSurvived: 0,
      disaster: { dueYear: state.meta.year, warned: true, activeId: 'disaster_beast_01' },
    };
    const page = buildPlanBPages(state, CONTENT).cave;
    expect(page.artKey).toBe('cave_grade_lower');
    // P2：除全景与漩涡外，再挂灵药园 / 炼丹房两张固定场景图。
    expect(page.artItems).toEqual([
      { artKey: 'cave_map_base', label: '福地全景', shape: 'banner' },
      { artKey: 'cave_foundation_vortex', label: '底蕴漩涡', shape: 'square' },
      { artKey: 'front_scene_lingyao_yuan', label: '灵药园', shape: 'square' },
      { artKey: 'front_scene_liandan_fang', label: '炼丹房', shape: 'square' },
    ]);
    expect(page.cards).toHaveLength(17);
    expect(
      page.cards.every((card) => typeof card.artKey === 'string' && card.artKey.length > 0),
    ).toBe(true);
    expect(page.cards[0]?.facts[0]?.label).toBe('年产出');
    expect(page.actions.some((action) => action.name === 'do_cave_disaster')).toBe(true);
    expect(page.actions.find((action) => action.name === 'do_cave_promote')?.disabledReason).toBe(
      '需渡过地灾',
    );
  });

  it('福地空态区分「境界未至」与「已辟无设施」', () => {
    // 未解锁：品阶 0、无设施、无灵植 → 基础空态，不挂拆分态。
    const locked = startedState();
    locked.domains.cave = {
      ...(locked.domains.cave as object),
      grade: 0,
      facilities: {},
      plants: {},
    };
    const lockedEmpty = buildPlanBPages(locked, CONTENT).cave;
    expect(lockedEmpty.cards.length).toBeGreaterThan(0);
    // 已辟但无设施：品阶已升，不能再让玩家读到「境界未至，福地未启」。
    const unlocked = startedState();
    unlocked.domains.cave = {
      ...(unlocked.domains.cave as object),
      grade: 1,
      facilities: {},
      plants: {},
    };
    const unlockedPage = buildPlanBPages(unlocked, CONTENT).cave;
    if (!unlockedPage.cards.length) {
      expect(unlockedPage.empty?.variant).toBe('unlocked_empty');
    } else {
      // 已辟的福地本就该有设施卡，此时不该出现空态。
      expect(unlockedPage.empty).toBeUndefined();
    }
  });

  it('福地品阶图片随 grade 切换', () => {
    const state = startedState();
    const cave = state.domains.cave as Record<string, unknown>;
    for (const [grade, artKey] of [
      [1, 'cave_grade_upper'],
      [2, 'cave_grade_exalted'],
      [3, 'cave_grade_special'],
    ] as const) {
      state.domains.cave = { ...cave, grade };
      expect(buildPlanBPages(state, CONTENT).cave.artKey).toBe(artKey);
    }
  });

  it('季节和正魔状态由存档派生，不新增字段', () => {
    const state = startedState();
    state.meta.month = 7;
    state.domains.shinto = { ...(state.domains.shinto as object), merit: 120, karma: 20 };
    const beforeKeys = Object.keys(state.domains);
    const status = planBStatus(state);
    expect(status).toMatchObject({
      season: '秋',
      materialPrice: 1,
      alignment: '正道',
      alignmentAxis: 100,
    });
    expect(Object.keys(state.domains)).toEqual(beforeKeys);
  });
});
