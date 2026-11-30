import { describe, expect, it } from 'vitest';
import { createGame } from '../src/create.ts';
import type { Rng } from '../src/engine/rng.ts';
import type { GameEvent } from '../src/engine/events.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import { apply } from '../src/engine/apply.ts';
import { CoreError } from '../src/errors.ts';
import type { SpiritEntry } from '../src/state/spirits.ts';
import { CULTIVATE_DEFAULTS } from '../src/state/cultivate.ts';
import {
  EQUIP_XP,
  FEED_XP,
  REFINE_XP,
  acquireSpirit,
  activeSpiritCombos,
  addSpiritXp,
  drawSpirit,
  normalizeSpirit,
  pickWeightedSpirit,
  settleSpiritsXun,
  spiritBase,
  spiritCombatModifiers,
  spiritComboDefinitions,
  spiritDefinition,
  spiritDiversityMultiplier,
  spiritEquipLimit,
  spiritEquipLimitFor,
  spiritHungerMultiplier,
  spiritName,
  spiritPowerBonus,
  spiritQuality,
  type SpiritDefinition,
} from '../src/rules/spirits.ts';
import {
  cmdEquipSpirit,
  cmdFeed,
  cmdFeedBatch,
  cmdNatalBind,
  cmdRefineSpirit,
  cmdTryRefine,
  cmdUnequipSpirit,
  feedSpiritBatch,
  spiritCommandState,
  tryRefineSpirits,
} from '../src/commands/world/spirits.ts';

const spirit = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `灵虫·${id}`,
  desc: `数值表描述·${id}`,
  art: `spirit_${id}`,
  turn: 1,
  daotong: 100,
  role: 'combat',
  rarity: '凡',
  feed: { food: 'herb', per: 2 },
  hungerLimit: 10,
  base: { pow: 10, heal: 2, ward: 3 },
  spirit_sources: { drop: 0.5, shop: 0.3, auction: 0.1, dungeon: 0.1, refine: 0 },
  ...extra,
});

const content = {
  SPIRITS: [
    spirit('a'),
    spirit('b', {
      turn: 2,
      base: { pow: 20, heal: 4, ward: 6 },
      feed: { food: 'herb', per: 1 },
      recipe: { mats: [{ id: 'herb', n: 2 }], craft: 'dan', lv: 1, out: 'pill' },
      spirit_sources: { drop: 0.2, shop: 0.5, auction: 0.2, dungeon: 0.1, refine: 1 },
    }),
    spirit('hidden', {
      turn: 3,
      natal: true,
      recipe: { mats: [{ id: 'herb', n: 1 }], craft: 'qi', lv: 1 },
      spirit_sources: { drop: 0, shop: 0, auction: 0, dungeon: 0, refine: 1 },
    }),
  ],
  SPIRITS_TEXTS: [
    { id: 'a', name: '青木雀', desc: '木属灵虫，振翅可聚青气。' },
    { id: 'b', desc: '白灵鹤善于护持。' },
  ],
  SPIRIT_COMBOS: Array.from({ length: 24 }, (_, index) => ({
    id: `combo_${index + 1}`,
    name: `连招${index + 1}`,
    turn: 1 + (index % 6),
    dao: index % 2 ? 480 : 240,
    members: index < 2 ? ['a', 'b'] : [`missing_${index}`, 'a'],
    keep: index === 0 ? ['hidden'] : [],
    art: `combo_art_${index + 1}`,
  })),
  BEAST_STOCK: [{ id: 'huyao', name: '狐妖', atk: 0.8, hp: 1.2 }],
};

function entry(extra: Partial<SpiritEntry> = {}): SpiritEntry {
  return { count: 1, hunger: 0, refined: false, equipped: false, xp: 0, ...extra };
}

function sequence(values: number[]): Rng {
  let at = 0;
  return {
    next: () => values[Math.min(at++, values.length - 1)] ?? 0,
    state: () => at,
    draws: () => at,
  };
}

function ctx(rolls: number[] = [0]): CmdCtx & { events: GameEvent[] } {
  const state = createGame({ seed: 'spirits', contentVersion: 'test', now: 0 });
  state.meta.phase = 'play';
  state.meta.started = true;
  state.domains.spirits = { owned: {}, natalOwned: null };
  state.domains.cultivate = structuredClone(CULTIVATE_DEFAULTS);
  const events: GameEvent[] = [];
  return {
    s: state,
    c: content,
    rng: sequence(rolls),
    emit: (event) => events.push(event),
    now: () => 0,
    events,
  };
}

function own(value: CmdCtx, owned: Record<string, SpiritEntry>, natalOwned: string | null = null) {
  value.s.domains.spirits = { owned, natalOwned };
}

function bag(value: CmdCtx, mats: Record<string, number>) {
  value.s.domains.economy = { ...(value.s.domains.economy as object), bagMat: mats };
}

function mats(value: CmdCtx): Record<string, number> {
  return (value.s.domains.economy as { bagMat: Record<string, number> }).bagMat;
}

describe('F3 G1 灵虫内容与饥饿', () => {
  it('规范化任务约定字段', () => {
    expect(normalizeSpirit(spirit('x'))).toMatchObject({
      id: 'x',
      feed: { food: 'herb', per: 2 },
      base: { pow: 10, heal: 2, ward: 3 },
      hungerLimit: 10,
    });
  });

  it('兼容已生成内容的字符串饲料与 power 基础', () => {
    expect(
      normalizeSpirit({
        id: 'generated',
        name: '青木雀',
        turn: 1,
        feed: 'buqiCao',
        base: { power: 8, life: 60, speed: 5 },
        hungerLimit: 6,
        recipe: { mats: { herb: 2 }, out: 'pill', cost: 20 },
      }),
    ).toMatchObject({
      feed: { food: 'buqiCao', per: 1 },
      base: { pow: 8 },
      recipe: { mats: [{ id: 'herb', n: 2 }], out: 'pill', cost: 20 },
    });
  });

  it('双表优先文案并回退数值表名称/描述', () => {
    const value = ctx();
    expect(spiritDefinition(value, 'a')).toMatchObject({
      name: '青木雀',
      desc: '木属灵虫，振翅可聚青气。',
      art: 'spirit_a',
    });
    expect(spiritDefinition(value, 'b')).toMatchObject({
      name: '灵虫·b',
      desc: '白灵鹤善于护持。',
    });
    expect(spiritDefinition(value, 'hidden')).toMatchObject({
      name: '灵虫·hidden',
      desc: '数值表描述·hidden',
    });
    expect(spiritName(value, 'a')).toBe('青木雀');
  });

  it('每旬按 feed.per 增加饥饿', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 3 }) });
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { hunger: 5 } } });
  });

  it('未到上限不死亡', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 7 }) });
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { count: 1 } } });
  });

  it('达到上限死亡一只并写日志和 notice', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 8 }) });
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toEqual({ owned: {}, natalOwned: null });
    expect(
      value.events.some((event) => event.type === 'log' && event.text.includes('饥饿死去')),
    ).toBe(true);
    expect(
      value.events.some((event) => event.type === 'notice' && event.text.includes('饥饿死去')),
    ).toBe(true);
  });

  it('数量堆叠每次旬结只死一只', () => {
    const value = ctx();
    own(value, { a: entry({ count: 2, hunger: 8 }) });
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { count: 1, hunger: 10 } } });
    expect(value.events.filter((event) => event.type === 'log')).toHaveLength(1);
  });

  it('最后一只死亡时移除条目并清除本命', () => {
    const value = ctx();
    own(value, { hidden: entry({ hunger: 9 }) }, 'hidden');
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toEqual({ owned: {}, natalOwned: null });
  });

  it('恰好 60% 饥饿时战力减半', () => {
    expect(spiritHungerMultiplier(6, 10)).toBe(0.5);
    expect(spiritHungerMultiplier(5.999, 10)).toBe(1);
  });

  it('旧战兽没有新饥饿规则时不被旬结饿死', () => {
    const value = ctx();
    own(value, { huyao: entry({ hunger: 999 }) });
    settleSpiritsXun(value);
    expect(value.s.domains.spirits).toMatchObject({ owned: { huyao: { count: 1 } } });
  });
});

describe('F3 G1 喂养、品质与炼化', () => {
  it('喂养按 per 耗材、饥饿归零并加 xp', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 7 }) });
    bag(value, { herb: 3 });
    cmdFeed(value, { id: 'a' });
    expect(mats(value).herb).toBe(1);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { hunger: 0, xp: FEED_XP } } });
  });

  it('支持一次喂养多份', () => {
    const value = ctx();
    own(value, { b: entry({ hunger: 7 }) });
    bag(value, { herb: 3 });
    cmdFeed(value, { id: 'b', n: 2 });
    expect(mats(value).herb).toBe(1);
    expect(value.s.domains.spirits).toMatchObject({ owned: { b: { hunger: 0, xp: FEED_XP * 2 } } });
  });

  it('饲料不足时不修改状态', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 7 }) });
    bag(value, { herb: 1 });
    expect(() => cmdFeed(value, { id: 'a' })).toThrow(CoreError);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { hunger: 7, xp: 0 } } });
    expect(mats(value).herb).toBe(1);
  });

  it('xp 在凡良珍边界阶升', () => {
    expect([0, 29, 30, 89, 90].map(spiritQuality)).toEqual(['凡', '凡', '良', '良', '珍']);
  });

  it('品质小幅提高三项基础', () => {
    const value = ctx();
    expect(spiritBase(value, 'a', 0).pow).toBe(10);
    expect(spiritBase(value, 'a', 30).pow).toBeCloseTo(10.8);
    expect(spiritBase(value, 'a', 90).pow).toBeCloseTo(11.6);
    expect(spiritBase(value, 'a', 90).heal).toBeCloseTo(2.32);
    expect(spiritBase(value, 'a', 90).ward).toBeCloseTo(3.48);
  });

  it('重复获得累加数量且直接加 xp 可阶升', () => {
    const value = ctx();
    acquireSpirit(value, 'a');
    acquireSpirit(value, 'a', 2);
    addSpiritXp(value, 'a', 30);
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { count: 3, xp: 30 } } });
  });

  it('炼化消耗材料、标记 refined、加 xp 并产出丹药', () => {
    const value = ctx();
    own(value, { b: entry() });
    bag(value, { herb: 2 });
    value.s.domains.craft = { craftLv: { dan: 1, qi: 1 } };
    value.s.domains.economy = {
      ...(value.s.domains.economy as object),
      bag: {},
    };
    cmdRefineSpirit(value, { id: 'b' });
    expect(mats(value).herb).toBe(0);
    expect(value.s.domains.spirits).toMatchObject({
      owned: { b: { refined: true, xp: REFINE_XP } },
    });
    expect((value.s.domains.economy as { bag: unknown }).bag).toEqual({ pill: 1 });
  });

  it('炼化技艺等级不足时拒绝', () => {
    const value = ctx();
    own(value, { b: entry() });
    bag(value, { herb: 2 });
    value.s.domains.craft = { craftLv: { dan: 0, qi: 1 } };
    expect(() => cmdRefineSpirit(value, { id: 'b' })).toThrow(/技艺/);
    expect(mats(value).herb).toBe(2);
  });

  it('已炼化灵虫不能重复炼化', () => {
    const value = ctx();
    own(value, { b: entry({ refined: true }) });
    bag(value, { herb: 2 });
    expect(() => cmdRefineSpirit(value, { id: 'b' })).toThrow(/已经炼化/);
  });
});

describe('F3 G1 批量喂养与概率试炼', () => {
  it('批量部分失败返回 ok/fail 且成功项保留', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 5 }), b: entry({ hunger: 5 }) });
    bag(value, { herb: 3 });
    const result = cmdFeedBatch(value, { ids: ['a', 'missing', 'b'] });
    expect(result).toEqual({ ok: 2, fail: [{ id: 'missing', reason: '未拥有此灵虫' }] });
    expect(value.s.domains.spirits).toMatchObject({
      owned: { a: { hunger: 0 }, b: { hunger: 0 } },
    });
    expect(mats(value).herb).toBe(0);
    expect(
      value.events.some(
        (event) => event.type === 'notice' && event.text.includes('成功 2，失败 1'),
      ),
    ).toBe(true);
  });

  it('批量饲料不足计入失败且继续处理后续条目', () => {
    const value = ctx();
    own(value, { a: entry(), b: entry() });
    bag(value, { herb: 3 });
    const result = feedSpiritBatch(value, ['a', 'a', 'b']);
    expect(result.ok).toBe(2);
    expect(result.fail).toEqual([{ id: 'a', reason: '饲料不足：herb' }]);
    expect(mats(value).herb).toBe(0);
  });

  it('试炼失败返还 50% 材料并给线索', () => {
    const value = ctx([0.08]);
    bag(value, { herb: 4, ore: 3 });
    const result = tryRefineSpirits(value, { herb: 4, ore: 3 });
    expect(result).toEqual({
      ok: false,
      id: null,
      refunded: [
        { id: 'herb', n: 2 },
        { id: 'ore', n: 1 },
      ],
    });
    expect(mats(value)).toEqual({ herb: 2, ore: 1 });
    expect(value.events.some((event) => event.type === 'log' && event.text.includes('线索'))).toBe(
      true,
    );
  });

  it('概率上边界 0.08 判失败', () => {
    const value = ctx([0.08]);
    bag(value, { herb: 2 });
    expect(tryRefineSpirits(value, { herb: 2 }).ok).toBe(false);
  });

  it('概率 0 判成功并取得隐藏灵虫', () => {
    const value = ctx([0, 0]);
    bag(value, { herb: 2 });
    expect(tryRefineSpirits(value, { herb: 2 })).toEqual({ ok: true, id: 'hidden', refunded: [] });
    expect(mats(value).herb).toBe(0);
    expect(value.s.domains.spirits).toMatchObject({ owned: { hidden: { count: 1 } } });
  });

  it('略低于概率边界判成功', () => {
    const value = ctx([0.079999, 0.5]);
    bag(value, { herb: 2 });
    expect(tryRefineSpirits(value, { herb: 2 }).ok).toBe(true);
  });

  it('材料不足时试炼不掷骰不扣料', () => {
    const value = ctx([0]);
    bag(value, { herb: 1 });
    expect(() => cmdTryRefine(value, { mats: { herb: 2 } })).toThrow(/材料不足/);
    expect(mats(value).herb).toBe(1);
    expect(value.rng.draws()).toBe(0);
  });
});

describe('F3 G1 编队、本命与战斗乘区', () => {
  it('出战上限按转数 4+floor(turn/2)', () => {
    expect([1, 2, 3, 4, 5, 6].map(spiritEquipLimit)).toEqual([4, 5, 5, 6, 6, 7]);
    const value = ctx();
    expect(spiritEquipLimitFor(value)).toBe(4);
    (value.s.domains.cultivate as { xRealm: number }).xRealm = 5;
    expect(spiritEquipLimitFor(value)).toBe(7);
  });

  it('达到编队上限后拒绝继续出战', () => {
    const value = ctx();
    own(value, {
      a: entry({ equipped: true }),
      b: entry({ equipped: true }),
      x1: entry({ equipped: true }),
      x2: entry({ equipped: true }),
      hidden: entry(),
    });
    expect(() => cmdEquipSpirit(value, { id: 'hidden' })).toThrow(/上限/);
    expect(value.s.domains.spirits).toMatchObject({ owned: { hidden: { equipped: false } } });
  });

  it('首次出战加 xp，重复操作不重复刷取', () => {
    const value = ctx();
    own(value, { a: entry() });
    cmdEquipSpirit(value, { id: 'a' });
    cmdEquipSpirit(value, { id: 'a' });
    expect(value.s.domains.spirits).toMatchObject({
      owned: { a: { equipped: true, xp: EQUIP_XP } },
    });
  });

  it('卸下出战不删除拥有数量', () => {
    const value = ctx();
    own(value, { a: entry({ count: 2, equipped: true }) });
    cmdUnequipSpirit(value, { id: 'a' });
    expect(value.s.domains.spirits).toMatchObject({ owned: { a: { count: 2, equipped: false } } });
  });

  it('本命唯一，不能绑定第二只', () => {
    const value = ctx();
    own(value, { hidden: entry({ equipped: true }), a: entry() }, 'hidden');
    expect(() => cmdNatalBind(value, { id: 'a' })).toThrow(/本命灵虫唯一/);
    expect(value.s.domains.spirits).toMatchObject({ natalOwned: 'hidden' });
  });

  it('只有 natal 灵虫可绑定且重复绑定幂等', () => {
    const value = ctx();
    own(value, { hidden: entry(), a: entry() });
    expect(() => cmdNatalBind(value, { id: 'a' })).toThrow(/无法结为本命/);
    cmdNatalBind(value, { id: 'hidden' });
    cmdNatalBind(value, { id: 'hidden' });
    expect(value.s.domains.spirits).toMatchObject({
      natalOwned: 'hidden',
      owned: { hidden: { equipped: true, xp: EQUIP_XP } },
    });
  });

  it('饥饿减半计入总基础战力', () => {
    const value = ctx();
    own(value, { a: entry({ equipped: true, hunger: 6 }) });
    expect(spiritPowerBonus(value)).toBe(5);
    expect(spiritCombatModifiers(value)).toEqual({
      powerBonus: 5,
      powerMultiplier: 1,
      healBonus: 1,
      wardBonus: 1.5,
      activeCombos: [],
    });
  });

  it('品质增幅进入总基础战力', () => {
    const value = ctx();
    own(value, { a: entry({ equipped: true, xp: 30 }) });
    expect(spiritPowerBonus(value)).toBeCloseTo(10.8);
  });

  it('多样性按不同出战种类增加且有上限', () => {
    const value = ctx();
    own(value, { a: entry({ equipped: true }), b: entry({ equipped: true }) });
    expect(spiritDiversityMultiplier(value)).toBeCloseTo(1.03);
    value.s.domains.spirits = {
      owned: Object.fromEntries(
        ['a', 'b', 'hidden', 'x1', 'x2', 'x3', 'x4'].map((id) => [id, entry({ equipped: true })]),
      ),
      natalOwned: null,
    };
    expect(spiritDiversityMultiplier(value)).toBeCloseTo(1.15);
  });

  it('旧 id 回退 BEAST_STOCK 基础', () => {
    const value = ctx();
    own(value, { huyao: entry({ equipped: true }) });
    expect(spiritBase(value, 'huyao')).toEqual({ pow: 0.8, heal: 0, ward: 1.2 });
    expect(spiritPowerBonus(value)).toBeCloseTo(0.8);
  });
});

describe('F3 G1 二十四连招纯查询', () => {
  it('规范化 24 条连招并保留 art', () => {
    const value = ctx();
    expect(spiritComboDefinitions(value)).toHaveLength(24);
    expect(spiritComboDefinitions(value)[0]).toMatchObject({
      id: 'combo_1',
      dao: 240,
      members: ['a', 'b'],
      keep: ['hidden'],
      art: 'combo_art_1',
      bonus: { powerMultiplier: 0.02, healBonus: 1, wardBonus: 2 },
    });
  });

  it('members 全出战才触发，查询不修改状态', () => {
    const value = ctx();
    own(value, { a: entry({ equipped: true }) });
    const before = structuredClone(value.s);
    expect(activeSpiritCombos(value)).toEqual([]);
    expect(value.s).toEqual(before);
    own(value, { a: entry({ equipped: true }), b: entry({ equipped: true }) });
    expect(activeSpiritCombos(value).map((combo) => combo.id)).toEqual(['combo_2']);
  });

  it('keep 必须在场，卸下 keep 或 member 都会中断连招', () => {
    const value = ctx();
    own(value, {
      a: entry({ equipped: true }),
      b: entry({ equipped: true }),
      hidden: entry({ equipped: true }),
    });
    expect(activeSpiritCombos(value).map((combo) => combo.id)).toEqual(['combo_1', 'combo_2']);
    cmdUnequipSpirit(value, { id: 'hidden' });
    expect(activeSpiritCombos(value).map((combo) => combo.id)).toEqual(['combo_2']);
    cmdUnequipSpirit(value, { id: 'a' });
    expect(activeSpiritCombos(value)).toEqual([]);
  });

  it('连招威力/治疗/护盾加成进入战斗修正并限制威力上限', () => {
    const value = ctx();
    own(value, {
      a: entry({ equipped: true }),
      b: entry({ equipped: true }),
      hidden: entry({ equipped: true }),
    });
    expect(spiritCombatModifiers(value)).toMatchObject({
      powerBonus: 40,
      powerMultiplier: 1.1,
      healBonus: 10,
      wardBonus: 16,
      activeCombos: [{ id: 'combo_1' }, { id: 'combo_2' }],
    });
    cmdUnequipSpirit(value, { id: 'hidden' });
    value.c = {
      ...content,
      SPIRIT_COMBOS: Array.from({ length: 24 }, (_, index) => ({
        id: `all_${index}`,
        members: ['a', 'b'],
        art: `all_art_${index}`,
      })),
    };
    expect(spiritCombatModifiers(value).powerMultiplier).toBeCloseTo(1.13);
  });

  it('UI 查询暴露双表定义、art、活动连招与战斗修正', () => {
    const value = ctx();
    own(value, { a: entry({ equipped: true }), b: entry({ equipped: true }) });
    const before = structuredClone(value.s);
    const view = spiritCommandState(value);
    expect(view.definitions[0]).toMatchObject({ name: '青木雀', art: 'spirit_a' });
    expect(view.activeCombos[0]).toMatchObject({ id: 'combo_2', art: 'combo_art_2' });
    expect(view.combatModifiers.healBonus).toBe(7);
    expect(value.s).toEqual(before);
  });
});

describe('F3 G1 来源抽取与事务边界', () => {
  const rows: SpiritDefinition[] = content.SPIRITS.map((row) =>
    spiritDefinition(ctx(), row.id)!,
  ).map((row, index): SpiritDefinition => ({
    ...row,
    spirit_sources:
      index === 0 ? { drop: 0.5 } : index === 1 ? { drop: 0.5, refine: 1 } : { drop: 0, refine: 1 },
  }));

  it('roll=0 抽中首个正权重灵虫', () => {
    expect(pickWeightedSpirit(rows, 'drop', 0)?.id).toBe('a');
  });

  it('累计权重边界归下一项', () => {
    expect(pickWeightedSpirit(rows, 'drop', 0.5)?.id).toBe('b');
  });

  it('roll 接近 1 抽中最后一个正权重项', () => {
    expect(pickWeightedSpirit(rows, 'drop', 0.999999)?.id).toBe('b');
  });

  it('零总权重返回 null', () => {
    expect(pickWeightedSpirit(rows, 'refine', 0)?.id).toBe('b');
    expect(pickWeightedSpirit([rows[0]!], 'refine', 0)).toBeNull();
  });

  it('drawSpirit 使用来源别名且 refine 只抽可炼制灵虫', () => {
    const value = ctx([0]);
    expect(drawSpirit(value, 'drop')).toBe('a');
    expect(drawSpirit(value, 'refine')).toBe('b');
  });

  it('命令经 apply 保持入参不可变且只生成一次结果', () => {
    const value = ctx();
    own(value, { a: entry({ hunger: 5 }) });
    bag(value, { herb: 2 });
    const before = structuredClone(value.s);
    const result = apply(value.s, cmdFeed, { id: 'a' }, { content, now: () => 0 });
    expect(value.s).toEqual(before);
    expect(result.state.domains.spirits).toMatchObject({ owned: { a: { hunger: 0 } } });
    expect(result.events).toHaveLength(1);
  });

  it('导出内容定义可读取隐藏池', () => {
    const value = ctx();
    expect(spiritDefinition(value, 'hidden')).toMatchObject({ natal: true, turn: 3 });
    expect(spiritDefinition(value, 'missing')).toBeNull();
  });

  it('战斗纯函数不初始化或修改灵虫域', () => {
    const value = ctx();
    delete value.s.domains.spirits;
    const before = structuredClone(value.s);
    expect(spiritPowerBonus(value)).toBe(0);
    expect(spiritDiversityMultiplier(value)).toBe(1);
    expect(spiritCombatModifiers(value).powerBonus).toBe(0);
    expect(value.s).toEqual(before);
  });
});
