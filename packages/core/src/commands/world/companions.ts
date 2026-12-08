import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdCompleteAfterBreak } from '../cultivate/break.ts';
import { doCbt } from '../combat/index.ts';
import { requireCombat } from '../../state/combat.ts';
import { arr, num, rec, warBeast } from '../../rules/companions.ts';
import { advance, log, set, spend, v, vn } from '../../rules/world.ts';
import { batchResult, type BatchResult } from '../../rules/batch.ts';
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
const rows = (ctx: CmdCtx, key: string): Record<string, unknown>[] =>
  Array.isArray(ctx.c[key]) ? (ctx.c[key] as Record<string, unknown>[]) : [];

export const cmdBeastFeed: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const care = rec(ctx.c.BEAST_CARE);
  const cost = num(care.feedStone, 120);
  if (!spend(ctx, cost, '喂养妖物'))
    throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}`);
  for (const value of list) {
    const beast = rec(value);
    beast.bond = clamp(num(beast.bond) + num(care.feedBond, 6), -99, 100);
  }
  set(ctx, 'barn', list);
  set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + num(care.feedBond, 6), -99, 100));
  set(ctx, 'beastFedMonth', ctx.s.meta.turn);
  log(ctx, '兽栏里响起满足的低鸣。', 'good', 'misc');
};

export interface FeedBatchArgs {
  ids: string[];
}

/** 批量喂养：先按输入顺序预校验并预留灵石，再执行可成功项。 */
export function cmdFeedBatch(ctx: CmdCtx, args: FeedBatchArgs): BatchResult {
  requirePlay(ctx);
  const ids = Array.isArray(args?.ids) ? args.ids.map(String) : [];
  if (!ids.length) return batchResult(0, [{ id: '', reason: '未选择灵兽' }]);
  const list = arr(v(ctx).barn);
  const care = rec(ctx.c.BEAST_CARE);
  const cost = num(care.feedStone, 120);
  const bond = num(care.feedBond, 6);
  const seen = new Set<string>();
  const selected: number[] = [];
  const fail: BatchResult['fail'] = [];
  let budget = vn(ctx, 'stones');
  for (const id of ids) {
    if (seen.has(id)) {
      fail.push({ id, reason: '重复灵兽' });
      continue;
    }
    seen.add(id);
    const index = list.findIndex((value) => rec(value).id === id);
    if (index < 0) {
      fail.push({ id, reason: '没有这头灵兽' });
      continue;
    }
    if (budget < cost) {
      fail.push({ id, reason: `灵石不足 ${cost}` });
      continue;
    }
    budget -= cost;
    selected.push(index);
  }
  let ok = 0;
  for (const index of selected) {
    if (!spend(ctx, cost, '喂养妖物')) {
      fail.push({ id: String(rec(list[index]).id ?? ''), reason: `灵石不足 ${cost}` });
      continue;
    }
    const beast = rec(list[index]);
    beast.bond = clamp(num(beast.bond) + bond, -99, 100);
    set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + bond, -99, 100));
    ok += 1;
  }
  if (ok) {
    set(ctx, 'barn', list);
    set(ctx, 'beastFedMonth', ctx.s.meta.turn);
    log(ctx, '兽栏里响起满足的低鸣。', 'good', 'misc');
  }
  return batchResult(ok, fail);
}

export interface EquipSwapArgs {
  slot: string;
  id: string;
}

/** 单件佩戴/换位共用规则；失败项在任何写入前返回。 */
export function cmdEquipSwap(ctx: CmdCtx, args: EquipSwapArgs): BatchResult {
  requirePlay(ctx);
  const slot = String(args?.slot ?? '');
  const id = String(args?.id ?? '');
  const artifact = rows(ctx, 'ARTIFACT_EXT').find((row) => row.id === id);
  if (!artifact) return batchResult(0, [{ id, reason: '法宝不存在' }]);
  if (!arr(v(ctx).arts).includes(id)) return batchResult(0, [{ id, reason: '尚未拥有此法宝' }]);
  if (artifact.slot === 'once') return batchResult(0, [{ id, reason: '一次性法宝不可佩戴' }]);
  if (!slot || artifact.slot !== slot) {
    return batchResult(0, [{ id, reason: `法宝只能佩戴在 ${String(artifact.slot ?? '未知')} 位` }]);
  }
  const equipped = rec(v(ctx).equipped);
  if (equipped[slot] === id) return batchResult(1);
  for (const key of Object.keys(equipped)) if (equipped[key] === id) delete equipped[key];
  equipped[slot] = id;
  set(ctx, 'equipped', equipped);
  log(ctx, `祭起「${String(artifact.name ?? id)}」。`, 'good', 'misc');
  return batchResult(1);
}

export const cmdBeastTrain: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const care = rec(ctx.c.BEAST_CARE);
  for (const value of list) {
    const beast = rec(value);
    beast.bond = clamp(num(beast.bond) + num(care.trainBond, -2), -99, 100);
  }
  set(ctx, 'barn', list);
  set(
    ctx,
    'beastPower',
    clamp(
      vn(ctx, 'beastPower', 1) * (1 + num(care.trainPower, 0.06)),
      0.5,
      num(care.powerCap, 1.8),
    ),
  );
  set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + num(care.trainBond, -2), -99, 100));
  log(ctx, '你以神识引着妖力沿周天运转。', 'good', 'misc');
  advance(ctx, 1);
};

export const cmdBeastWar: Command<{ index: number }> = (ctx, args) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  const index = Math.trunc(args?.index ?? 0);
  if (index < 0 || index >= list.length)
    throw new CoreError('COMMAND_PRECONDITION', '没有这头灵兽');
  set(ctx, 'warBeast', index);
  const beast = rec(list[index]);
  log(ctx, `主战 · ${String(beast.name ?? '灵兽')}。`, 'good', 'misc');
};

/** 灵兽六类：斗兽/坐骑/伴灵/护山/采灵/阵眼。 */
export const cmdBeastClass: Command<{ cls: string }> = (ctx, args) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const row = rows(ctx, 'BEAST_GROWTH').find((item) => item.id === args?.cls);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `未知灵兽定位：${String(args?.cls)}`);
  const index = clamp(Math.trunc(num(v(ctx).warBeast)), 0, list.length - 1);
  const beast = rec(list[index]);
  beast.cls = row.id;
  set(ctx, 'barn', list);
  log(ctx, `灵兽定位：${String(row.name ?? row.id)}。`, 'good', 'misc');
};

export const cmdBeastOfficer: Command = (ctx) => {
  const c = requirePlay(ctx);
  if (c.cultivation !== 'shen') throw new CoreError('COMMAND_PRECONDITION', '仙道无此职');
  if (v(ctx).beastOfficer) throw new CoreError('COMMAND_PRECONDITION', '已有兽官');
  if (!warBeast(v(ctx))) throw new CoreError('COMMAND_PRECONDITION', '兽栏里得先有一头');
  if (vn(ctx, 'xianghuo') < 30) throw new CoreError('COMMAND_PRECONDITION', '香火不足 30');
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 30);
  set(ctx, 'beastOfficer', true);
  log(ctx, '你奏请一道兽官敕牒，从此有俸有职。', 'good', 'npc');
};

export interface BenmingForgeArgs {
  form: string;
  el: string;
  name?: string;
}
export const cmdBenmingForge: Command<BenmingForgeArgs> = (ctx, args) => {
  const c = requirePlay(ctx);
  if (v(ctx).benming) throw new CoreError('COMMAND_PRECONDITION', '本命已铸，终身不换');
  if (c.cultivation === 'shen') throw new CoreError('COMMAND_PRECONDITION', '神道不铸仙道本命');
  if (c.xRealm < 2) throw new CoreError('COMMAND_PRECONDITION', '筑基时可铸');
  const form = rows(ctx, 'NATAL_FORMS').find((row) => row.id === args?.form);
  if (!form) throw new CoreError('COMMAND_PRECONDITION', '无此器形');
  const elements = rec(ctx.c.ELEMENTS);
  const mutations = rec(ctx.c.MUT_ELEMENTS);
  if (!elements[args?.el ?? ''] && !mutations[args?.el ?? ''])
    throw new CoreError('COMMAND_PRECONDITION', '无此五行');
  const bare = String(form.name ?? '本命').replace('本命', '');
  const element = rec(elements[args?.el ?? ''] ?? mutations[args?.el ?? '']);
  const defaultName = `${bare}·${String(element.name ?? args?.el ?? '')}`;
  const name =
    String(args?.name ?? '')
      .trim()
      .slice(0, 12) || defaultName;
  set(ctx, 'benming', {
    ver: 2,
    form: args?.form,
    el: args?.el,
    name,
    tier: 1,
    xp: 0,
    dmg: 0,
    quality: 'normal',
    forgedRealm: clamp(c.xRealm, 1, 9),
    skillsUsed: 0,
  });
  log(
    ctx,
    `你以血点睛，${name}（${String(form.name)}·${String(element.name ?? args?.el)}）嗡鸣一声——从今往后，它就是你。`,
    'good',
    'cult',
  );
  if (arr(v(ctx).afterBreak).includes('forge')) cmdCompleteAfterBreak(ctx, { step: 'forge' });
};

export const cmdBenmingRefine: Command = (ctx) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form) throw new CoreError('COMMAND_PRECONDITION', '本命未铸');
  if (!spend(ctx, 15, '本命温养')) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  advance(ctx, 1);
  benming.xp = Math.min(100, num(benming.xp) + 20 + Math.round(ctx.rng.next() * 10));
  set(ctx, 'benming', benming);
  log(ctx, `你以本命血温养${String(benming.name ?? '本命')}，器身渐通灵性。`, 'good', 'cult');
};

export const cmdBenmingAdvance: Command = (ctx) => {
  const c = requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  const tier = num(benming.tier, 1);
  if (!benming.form || tier >= 4) throw new CoreError('COMMAND_PRECONDITION', '本命未铸或已至合道');
  if (num(benming.xp) < 100) throw new CoreError('COMMAND_PRECONDITION', '祭炼未圆');
  if ((tier === 2 && c.xRealm < 2) || (tier === 3 && c.xRealm < 3))
    throw new CoreError('COMMAND_PRECONDITION', '境界未至');
  benming.tier = tier + 1;
  benming.xp = 0;
  set(ctx, 'benming', benming);
  log(ctx, `本命进阶：${['认主', '通灵', '共命', '合道'][tier]}。`, 'good', 'cult');
};

export const cmdBenmingRepair: Command = (ctx) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form || num(benming.dmg) <= 0)
    throw new CoreError('COMMAND_PRECONDITION', '器身无损');
  if (!spend(ctx, 30, '修复本命')) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  advance(ctx, 1);
  benming.dmg = 0;
  set(ctx, 'benming', benming);
  log(ctx, '你以温玉粉末填了裂纹，器身复光。', 'good', 'cult');
};

export const cmdBenmingName: Command<{ name: string }> = (ctx, args) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  const name = String(args?.name ?? '')
    .trim()
    .slice(0, 12);
  if (!benming.form || !name) throw new CoreError('COMMAND_PRECONDITION', '总要有个名字');
  benming.name = name;
  set(ctx, 'benming', benming);
  log(ctx, `正名 · ${name}。`, 'good', 'cult');
};

export const cmdBenmingPre: Command = (ctx) => {
  if (ctx.s.meta.phase === 'combat') {
    doCbt(ctx, { sub: 'ext', arg: 'bm_pre' });
    return;
  }
  const combat = requireCombat(ctx.s);
  const benming = rec(v(ctx).benming);
  if (!benming.form || num(benming.tier) < 3 || combat.bmPreUsed)
    throw new CoreError('COMMAND_PRECONDITION', '本命尚未共命或本场已出鞘');
  combat.bmPreUsed = true;
  combat.bmVeil = 1;
  log(ctx, `你把${String(benming.name ?? '本命')}悬在身前。它认得这个姿势。`, 'good');
};
