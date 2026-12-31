import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  apply,
  cmdCreate,
  cmdEquipShentong,
  cmdEquipSkill,
  cmdPrepareBreak,
  cmdStart,
  cmdWorldAction,
  createGame,
  toLegacyView,
  type GameState,
} from '@wendao/core';
import { useModals } from '../stores/modals';
import { formatItemQuantity } from '../content-name';
import {
  buildArtsModel,
  buildBagModel,
  buildBreakModel,
  buildEncounterModel,
  buildSocialModel,
  makeModalWorldAction,
} from './modal-model';

function startedState(): GameState {
  let state = createGame({ seed: 'modal-test', contentVersion: CONTENT_VERSION });
  state = apply(
    state,
    cmdCreate,
    { name: '弹窗测试', rootEls: ['wood'] },
    { content: CONTENT },
  ).state;
  return apply(state, cmdStart, undefined, { content: CONTENT }).state;
}

function startedLegacy(): Record<string, unknown> {
  return toLegacyView(startedState());
}

describe('modal model', () => {
  it('未知世界动作降级为 null，已登记动作保留精确参数', () => {
    expect(makeModalWorldAction('not_real', [], '未知')).toBeNull();
    expect(makeModalWorldAction('do_favor', [], '偿还')).toMatchObject({
      kind: 'world',
      command: 'do_favor',
      args: [],
    });
  });

  it('物品数量只读取内容表单位，未知物品不裸露 ID', () => {
    const content = {
      SHOP: [
        { id: 'pill', name: '回春丹', unit: '丸' },
        { id: 'core', name: '核心法宝' },
      ],
    };
    expect(formatItemQuantity('pill', 3, content)).toBe('回春丹 ×3（丸）');
    expect(formatItemQuantity('core', 1, content)).toBe('核心法宝 ×1');
    expect(formatItemQuantity('missing', 2, content)).toBe('未名之物 ×2');
  });

  it('行囊合并丹药、材料、符箓，并展示装备与已装术法神通', () => {
    const model = buildBagModel({
      ...startedLegacy(),
      stones: 88,
      bag: { pillHp: 2 },
      bagMat: { lanyouCao: 3 },
      talismans: { fuHuo: 1 },
      equipped: { move: 'qingyezhou' },
      skillsEquip: ['zhiquan', 'fa:liuhuo'],
      stEquip: ['分阳钗（命）', 'fenshan'],
    });
    expect(model.stones).toBe(88);
    expect(model.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'pillHp', count: 2, category: 'item' }),
        expect.objectContaining({ id: 'lanyouCao', count: 3, category: 'material' }),
        expect.objectContaining({ id: 'fuHuo', count: 1, category: 'talisman' }),
      ]),
    );
    expect(model.equipped[0]).toMatchObject({ slot: 'move', id: 'qingyezhou', name: '青叶舟' });
    expect(model.skillsEquip).toEqual([
      { id: 'zhiquan', name: '直取', kind: '术法', label: '直取 · 术法' },
      { id: 'fa:liuhuo', name: '流火剑诀', kind: '术法', label: '流火剑诀 · 术法' },
    ]);
    expect(model.stEquip).toEqual([
      { id: '分阳钗（命）', name: '分阳钗', kind: '神通', label: '分阳钗 · 神通' },
      { id: 'fenshan', name: '焚山煮海', kind: '杀招', label: '焚山煮海 · 杀招' },
    ]);
  });

  it('术法与神通生成可逆装卸动作，直取已释放可自由卸下', () => {
    const model = buildArtsModel({
      ...startedLegacy(),
      skillsKnown: ['jianqi'],
      skillsEquip: ['zhiquan', 'jianqi'],
      shenTong: ['分阳钗（命）', '郁仪文'],
      stEquip: ['分阳钗（命）'],
    });
    expect(model.skills.find((art) => art.id === 'jianqi')?.artKey).toBe('skill_jianqi');
    expect(model.shentong.find((art) => art.id === '分阳钗（命）')?.name).toBe('分阳钗');
    expect(model.shentong.find((art) => art.id === '郁仪文')?.artKey).toBe('st_solar');
    expect(model.skills.find((art) => art.id === 'jianqi')?.action).toMatchObject({
      kind: 'core',
      command: 'equip-skill',
      args: ['jianqi'],
    });
    expect(
      model.skills.find((art) => art.id === 'zhiquan')?.action?.disabledReason,
    ).toBeUndefined();
    expect(model.shentong.find((art) => art.id === '郁仪文')?.action).toMatchObject({
      command: 'equip-shentong',
      args: ['郁仪文'],
    });
  });

  it('破境准备与淬体消耗从内容和存档派生，动作交给 core', () => {
    const model = buildBreakModel({
      ...startedLegacy(),
      body: 'plain',
      stones: 2_000,
      bag: { xiaoPo: 1 },
      bagMat: { lanyouCao: 6 },
      xiuwei: 30,
      prep: { place: 'cave', pill: 'xiaoPo', guard: 'guard' },
    });
    expect(model).toMatchObject({ realmName: '胎息', xiuwei: 30, need: 30, quenchLevel: 0 });
    expect(model.places.find((option) => option.value === 'cave')?.selected).toBe(true);
    expect(model.pills.find((option) => option.value === 'xiaoPo')?.action).toMatchObject({
      command: 'prepare-break',
      args: [{ kind: 'pill', value: 'xiaoPo' }],
    });
    expect(model.quenchNext).toMatchObject({ level: 1, stones: 1_200, herbNeed: 6, herbOwned: 6 });
    expect(model.quenchAction).toMatchObject({ command: 'quench', args: [] });
  });

  it('破境面板列出供药照应：可请托时占护法位，失败后可求援', () => {
    const base = {
      ...startedLegacy(),
      xRealm: 1,
      xStage: 8,
      npcs: { yaochenzi: { id: 'yaochenzi', met: true, fav: 10 } },
      flags: {
        supplyFavors: [
          {
            slotId: 'qingyue_herb_gap:1',
            buyer: 'yaochenzi',
            waivedReward: 70,
            createdTurn: 2,
            expiresTurn: 40,
            status: 'active',
          },
        ],
      },
    };
    const ready = buildBreakModel(base);
    const favor = ready.favors[0]!;
    expect(favor).toMatchObject({
      slotId: 'qingyue_herb_gap:1',
      buyerName: '药尘子',
      active: true,
    });
    expect(favor.canPrepare).toBe(true);
    expect(favor.prepareAction).toMatchObject({
      kind: 'core',
      command: 'prepare-break',
      args: [{ kind: 'favor', value: 'qingyue_herb_gap:1' }],
    });
    expect(favor.rescueAction).toMatchObject({
      kind: 'world',
      command: 'do_supply_favor_rescue',
      args: ['qingyue_herb_gap:1'],
    });
    expect(favor.rescueAction?.disabledReason).toBe('近期没有破境失败');

    const selected = buildBreakModel({
      ...base,
      prep: { place: 'wild', pill: null, guard: null, favor: 'qingyue_herb_gap:1' },
      breakScars: [{ id: 'destiny', realm: 2 }],
      flags: {
        supplyFavors: [
          {
            slotId: 'qingyue_herb_gap:1',
            buyer: 'yaochenzi',
            waivedReward: 70,
            createdTurn: 2,
            expiresTurn: 40,
            status: 'active',
          },
        ],
        supplyFavorLastFail: {
          turn: 5,
          hpLost: 60,
          scarsAdded: 1,
          scarsCleared: 0,
          hpRescued: false,
        },
      },
    });
    expect(selected.favors[0]).toMatchObject({ selected: true, canRescue: true });
    expect(selected.favors[0]?.prepareAction).toMatchObject({
      args: [{ kind: 'favor', value: 'none' }],
    });
    expect(selected.favors[0]?.rescueAction?.disabledReason).toBeUndefined();
  });

  it('人情面板生成 NPC 问答、待办与钩子，未知动作不会泄漏', () => {
    const model = buildSocialModel({
      ...startedLegacy(),
      stones: 500,
      npcs: {
        guqingxuan: { met: true, fav: 12, alive: true },
        missing_npc: { met: true, fav: 0, alive: true },
      },
      favorPending: { to: 'guqingxuan' },
      hookPending: { from: '柳姓散修' },
      pendingTx: 'stele',
      hooks: [{ id: 'hook_umbrella', done: false }],
    });
    expect(model.npcs[0]).toMatchObject({ id: 'guqingxuan', name: '顾清玄', favor: 12 });
    expect(model.npcs.find((npc) => npc.id === 'missing_npc')?.name).toBe('无名故人');
    expect(model.npcs[0]?.asks[0]?.action).toMatchObject({
      command: 'do_ia',
      args: ['guqingxuan', 0],
    });
    expect(model.todos.map((todo) => todo.id)).toEqual(['favor', 'hookpay', 'transmission']);
    expect(model.todos[0]?.actions[0]?.command).toBe('do_favor');
    // 因果钩到期：接受/拒绝为主，仍保留"以灵石偿还"兜底。
    expect(model.todos[1]?.actions.map((action) => action.command)).toEqual([
      'do_hook',
      'do_hook',
      'do_hookpay',
    ]);
    expect(model.todos[1]?.actions[0]?.args).toEqual(['accept']);
    expect(model.todos[1]?.actions[1]?.args).toEqual(['refuse']);
    expect(model.todos[2]?.actions[0]?.command).toBe('do_tx');
    expect(model.hooks[0]).toMatchObject({ id: 'hook_umbrella', from: '柳姓散修', done: false });
  });

  it('NPC_EXT 二十六条全部成册，立绘走 front_npc_* 且与旧 19 条不混', () => {
    const model = buildSocialModel({
      ...startedLegacy(),
      npcs: { luzhiwei: { met: true, fav: 3, alive: true } },
    });
    // 五州人物志：26 条，steam 里没相识的也要在册（人物志不是"已相识列表"）。
    expect(model.npcExt).toHaveLength(26);
    expect(new Set(model.npcExt.map((person) => person.id)).size).toBe(26);
    expect(model.npcExt.every((person) => person.art?.startsWith('front_npc_'))).toBe(true);
    // 老 19 条走 plan-b 的 npc_<id>，不得被当成 512 方图接走。
    expect(model.npcExt.some((person) => person.id === 'guqingxuan')).toBe(false);
    const luzhiwei = model.npcExt.find((person) => person.id === 'luzhiwei');
    expect(luzhiwei).toMatchObject({
      name: '陆知微',
      met: true,
      art: 'front_npc_luzhiwei',
      locationName: '青云宗',
    });
    expect(luzhiwei?.regionName).toContain('东洲');
    // 五个州都要有人，否则人物志会出现空州。
    expect(new Set(model.npcExt.map((person) => person.regionName)).size).toBe(5);
  });

  it('奇遇选项与旧怨动作参数正确，未知事件动作降级', () => {
    const model = buildEncounterModel({
      ...startedLegacy(),
      pendingEnc: 'oldman',
      pendingVengeance: true,
      vengeanceSrc: 'person',
      event: { id: 'pilgrim', name: '有人来上香', action: 'do_not_real', args: [1] },
    });
    expect(model.pending).toBe(true);
    expect(model.options[0]?.action).toMatchObject({ command: 'do_enc', args: ['oldman', 'ask'] });
    expect(model.vengeanceActions.map((action) => action.args[0])).toEqual(['fight', 'pay']);
    expect(model.eventAction).toBeNull();
    expect(model.unknownAction).toBe('do_not_real');
    expect(buildEncounterModel({}).pending).toBe(false);
  });

  it('模型生成的核心与世界动作可被 core 直接接受', () => {
    const base = startedState();
    (base.domains.combat as Record<string, unknown>).skillsKnown = ['jianqi'];
    (base.domains.cultivate as Record<string, unknown>).shenTong = ['分阳钗（命）'];
    const legacy = toLegacyView(base);
    const arts = buildArtsModel(legacy);
    expect(() => apply(base, cmdEquipSkill, { id: 'jianqi' }, { content: CONTENT })).not.toThrow();
    expect(() =>
      apply(base, cmdEquipShentong, { id: '分阳钗（命）' }, { content: CONTENT }),
    ).not.toThrow();
    expect(() =>
      apply(base, cmdPrepareBreak, { kind: 'place', value: 'cave' }, { content: CONTENT }),
    ).not.toThrow();
    const encounter = buildEncounterModel({ ...legacy, pendingEnc: 'oldman' });
    expect(() =>
      apply(
        base,
        cmdWorldAction,
        { name: 'do_enc', args: ['oldman', 'ask'] },
        { content: CONTENT },
      ),
    ).not.toThrow();
    expect(arts.skills.length).toBeGreaterThan(0);
    expect(encounter.options.length).toBeGreaterThan(0);
  });
});

describe('useModals', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('open/close 维护 activeId、payload 与 isOpen', () => {
    const modals = useModals();
    expect(modals.isOpen).toBe(false);
    modals.open('bag', { focus: 'materials' });
    expect(modals.activeId).toBe('bag');
    expect(modals.payload).toEqual({ focus: 'materials' });
    expect(modals.isOpen).toBe(true);
    modals.close();
    expect(modals.activeId).toBeNull();
    expect(modals.payload).toBeNull();
    expect(modals.isOpen).toBe(false);
  });
});
