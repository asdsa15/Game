import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdCompleteAfterBreak } from '../cultivate/break.ts';
import { doCbt } from '../combat/index.ts';
import { requireCombat } from '../../state/combat.ts';
import {
  arr,
  beastEvolNext,
  beastFormationRows,
  benmingTrialRate,
  num,
  rec,
  warBeast,
} from '../../rules/companions.ts';
import { advance, log, set, spend, v, vn } from '../../rules/world.ts';
import { sectPerks } from '../../rules/sect.ts';
import { shenOrderPerks } from '../../rules/shenorder.ts';
import { shenxingMortal } from '../../rules/shenxing.ts';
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
  const cost = Math.max(
    1,
    Math.round(num(care.feedStone, 120) * (1 - sectPerks(ctx).feedDiscount)),
  );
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
  const cost = Math.max(
    1,
    Math.round(num(care.feedStone, 120) * (1 - sectPerks(ctx).feedDiscount)),
  );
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
  const activeIdx = clamp(Math.trunc(num(v(ctx).warBeast)), 0, list.length - 1);
  const activeBeast = rec(list[activeIdx]);
  activeBeast.trainCount = num(activeBeast.trainCount) + 1;
  const newlyLearned = num(activeBeast.trainCount) >= 3 && !activeBeast.learnedOrder;
  if (newlyLearned) activeBeast.learnedOrder = true;
  set(ctx, 'barn', list);
  set(
    ctx,
    'beastPower',
    clamp(
      vn(ctx, 'beastPower', 1) * (1 + num(care.trainPower, 0.06) * shenxingMortal(ctx).train),
      0.5,
      num(care.powerCap, 1.8),
    ),
  );
  set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + num(care.trainBond, -2), -99, 100));
  log(
    ctx,
    newlyLearned
      ? `你以神识引着妖力沿周天运转，「${String(activeBeast.name ?? '灵兽')}」已熟谙兽令协同，战中施令威力再增！`
      : '你以神识引着妖力沿周天运转。',
    'good',
    'misc',
  );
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
  // 合道后祭炼兼养器域感悟，为开层/渡器劫积势。
  if (num(benming.tier, 1) >= 4) benming.domainXp = Math.min(100, num(benming.domainXp) + 20);
  set(ctx, 'benming', benming);
  // 器域温养反馈（增量文本第二批）：已开器域后按层取文，未开域沿用通用句。
  const domainRow = natalRows(ctx, 'domain').find(
    (item) => num(item.level) === num(benming.domain),
  );
  const warm = arr(rec(domainRow?.texts).warm).map(String).filter(Boolean);
  if (warm.length) {
    const pick = warm[Math.min(warm.length - 1, Math.floor(ctx.rng.next() * warm.length))];
    log(ctx, String(pick ?? ''), 'good', 'cult');
  } else {
    log(ctx, `你以本命血温养${String(benming.name ?? '本命')}，器身渐通灵性。`, 'good', 'cult');
  }
};

/** 器质门槛：进阶到下一阶所需 temper（v6.2 本命器质，W4-1）。 */
export const NATAL_TEMPER_GATES: Record<number, number> = { 1: 20, 2: 45, 3: 70 };

export const cmdBenmingAdvance: Command = (ctx) => {
  const c = requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  const tier = num(benming.tier, 1);
  if (!benming.form || tier >= 4) throw new CoreError('COMMAND_PRECONDITION', '本命未铸或已至合道');
  if (num(benming.xp) < 100) throw new CoreError('COMMAND_PRECONDITION', '祭炼未圆');
  const temperNeed = NATAL_TEMPER_GATES[tier] ?? 0;
  if (num(benming.temper) < temperNeed)
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `器质不足 ${temperNeed}（现 ${num(benming.temper)}）`,
    );
  if ((tier === 2 && c.xRealm < 2) || (tier === 3 && c.xRealm < 4))
    throw new CoreError('COMMAND_PRECONDITION', '境界未至');
  benming.tier = tier + 1;
  benming.xp = 0;
  if (tempterRow(ctx, String(benming.form ?? '')) && benming.temper === undefined)
    benming.temper = 0;
  set(ctx, 'benming', benming);
  log(ctx, `本命进阶：${['认主', '通灵', '共命', '合道'][tier]}。`, 'good', 'cult');
};

function tempterRow(ctx: CmdCtx, form: string): Record<string, unknown> | undefined {
  return rows(ctx, 'NATAL_GROWTH').find((row) => row.kind === 'temper' && row.form === form);
}

/** 器路：通灵（tier 2）时五形各择一路，共 15 条；择定不改。 */
export const cmdBenmingPath: Command<{ path: string }> = (ctx, args) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form) throw new CoreError('COMMAND_PRECONDITION', '本命未铸');
  if (num(benming.tier, 1) < 2) throw new CoreError('COMMAND_PRECONDITION', '通灵时方可择路');
  if (benming.path) throw new CoreError('COMMAND_PRECONDITION', '器路已定，终身不改');
  const row = rows(ctx, 'NATAL_GROWTH').find(
    (item) =>
      item.kind === 'path' && item.form === benming.form && item.path === String(args?.path ?? ''),
  );
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `无此器路：${String(args?.path ?? '')}`);
  benming.path = row.path;
  if (benming.temper === undefined) benming.temper = 0;
  set(ctx, 'benming', benming);
  log(ctx, `器路既定：${String(row.name)}——${String(row.passive)}。`, 'good', 'cult');
};

/** 器质：以对应材料淬炼 0→100，决定进阶门槛与品级。 */
export const cmdBenmingTemper: Command = (ctx) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form) throw new CoreError('COMMAND_PRECONDITION', '本命未铸');
  const row = tempterRow(ctx, String(benming.form));
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '此器形暂无淬炼法');
  if (num(benming.temper, 0) >= 100) throw new CoreError('COMMAND_PRECONDITION', '器质已满');
  const itemId = String(row.itemId);
  const count = Math.max(
    1,
    Math.floor(
      num(row.count, 1) *
        (1 - Math.max(sectPerks(ctx).temperDiscount, shenOrderPerks(ctx).temperDiscount)),
    ),
  );
  const bag = rec(v(ctx).bagMat);
  if (num(bag[itemId]) < count)
    throw new CoreError('COMMAND_PRECONDITION', `材料不足：${itemId} × ${count}`);
  bag[itemId] = num(bag[itemId]) - count;
  set(ctx, 'bagMat', bag);
  const temper = clamp(
    num(benming.temper, 0) +
      Math.max(1, Math.round(num(row.gain, 12) * shenxingMortal(ctx).temper)),
    0,
    100,
  );
  benming.temper = temper;
  benming.quality = temper >= 70 ? 'fine' : temper >= 40 ? 'normal' : 'rough';
  set(ctx, 'benming', benming);
  log(
    ctx,
    `以${String(row.name)}淬炼${String(benming.name ?? '本命')}，器质 ${temper}/100（${String(benming.quality)}）。`,
    'good',
    'cult',
  );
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

function natalRows(ctx: CmdCtx, kind: string): Record<string, unknown>[] {
  return rows(ctx, 'NATAL_GROWTH').filter((row) => row.kind === kind);
}

/** 器劫预兆：只报成算与裂纹，不掷骰。 */
export const cmdBenmingTrial: Command = (ctx) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form) throw new CoreError('COMMAND_PRECONDITION', '本命未铸');
  if (num(benming.tier, 1) < 4) throw new CoreError('COMMAND_PRECONDITION', '合道之后才有器域可渡');
  const level = clamp(num(benming.domain) + 1, 1, 3);
  const row = natalRows(ctx, 'trial').find((item) => num(item.level) === level);
  const rate = benmingTrialRate(benming, num(row?.base, 0.5));
  // 器劫文案（增量文本第二批）：pre-warn 与临头提示，先报势再报算。
  const trialTexts = rec(row?.texts);
  if (String(trialTexts.warn ?? '')) log(ctx, String(trialTexts.warn), '', 'cult');
  if (String(trialTexts.prompt ?? '')) log(ctx, String(trialTexts.prompt), '', 'cult');
  log(
    ctx,
    `器身夜里自己响了三次。下一重器劫成算约 ${Math.round(rate * 100)}%（裂纹 ${num(benming.scar)} 道，器质 ${num(benming.temper)}）。`,
    '',
    'cult',
  );
};

/** 器域突破：器域感悟满 100 后以材料渡器劫，失败只涨器损/裂纹，不毁本命。 */
export const cmdBenmingDomain: Command = (ctx) => {
  requirePlay(ctx);
  const benming = rec(v(ctx).benming);
  if (!benming.form) throw new CoreError('COMMAND_PRECONDITION', '本命未铸');
  if (num(benming.tier, 1) < 4) throw new CoreError('COMMAND_PRECONDITION', '合道之后方可开器域');
  const domain = clamp(num(benming.domain), 0, 3);
  if (domain >= 3) throw new CoreError('COMMAND_PRECONDITION', '器域已满');
  if (num(benming.domainXp) < 100)
    throw new CoreError('COMMAND_PRECONDITION', `器域感悟未满（${num(benming.domainXp)}/100）`);
  const row = natalRows(ctx, 'domain').find((item) => num(item.level) === domain + 1);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '器域表缺此层');
  const itemId = String(row.itemId);
  const count = num(row.count, 2);
  const bag = rec(v(ctx).bagMat);
  if (num(bag[itemId]) < count)
    throw new CoreError('COMMAND_PRECONDITION', `材料不足：${itemId} × ${count}`);
  bag[itemId] = num(bag[itemId]) - count;
  set(ctx, 'bagMat', bag);
  const rate = benmingTrialRate(benming, num(row.base, 0.5));
  const trialTexts = rec(
    natalRows(ctx, 'trial').find((item) => num(item.level) === domain + 1)?.texts,
  );
  if (ctx.rng.next() < rate) {
    benming.domain = domain + 1;
    benming.domainXp = 0;
    if (String(trialTexts.success ?? '')) log(ctx, String(trialTexts.success), 'good', 'cult');
    log(ctx, `器劫既过，器域开至 ${domain + 1} 层：${String(row.passive)}。`, 'good', 'cult');
  } else {
    benming.dmg = num(benming.dmg) + 20;
    benming.domainXp = Math.max(0, num(benming.domainXp) - 30);
    benming.scar = clamp(num(benming.scar) + 1, 0, 3);
    if (String(trialTexts.fail ?? '')) log(ctx, String(trialTexts.fail), 'danger', 'cult');
    log(ctx, '器劫未过：器损 +20，感悟 −30，器身多一道裂纹。', 'danger', 'cult');
  }
  set(ctx, 'benming', benming);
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

/** W4-4 带兽探索：耗灵石一旬，涨亲密。 */
export const cmdBeastExplore: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const care = rec(ctx.c.BEAST_CARE);
  const cost = Math.max(
    1,
    Math.round(num(care.exploreStone, 30) * (1 - sectPerks(ctx).feedDiscount)),
  );
  if (!spend(ctx, cost, '与灵兽同行'))
    throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}`);
  const index = clamp(Math.trunc(num(v(ctx).warBeast)), 0, list.length - 1);
  const beast = rec(list[index]);
  beast.bond = clamp(num(beast.bond) + 4 + Math.round(ctx.rng.next() * 4), -99, 100);
  set(ctx, 'barn', list);
  set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + 4, -99, 100));
  advance(ctx, 1);
  log(ctx, `你带着${String(beast.name ?? '灵兽')}出山走了旬日，它一路嗅嗅停停。`, 'good', 'misc');
};

/** W4-4 梳养：每攒满 100 点梳养，妖力 +2%（不超 BEAST_CARE.powerCap）。 */
export const cmdBeastGroom: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const care = rec(ctx.c.BEAST_CARE);
  const cost = Math.max(
    1,
    Math.round(num(care.groomStone, 60) * (1 - sectPerks(ctx).feedDiscount)),
  );
  if (!spend(ctx, cost, '为灵兽梳养'))
    throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}`);
  const index = clamp(Math.trunc(num(v(ctx).warBeast)), 0, list.length - 1);
  const beast = rec(list[index]);
  beast.groomXp = num(beast.groomXp) + 25;
  const cap = num(care.powerCap, 1.8);
  let raised = false;
  while (num(beast.groomXp) >= 100) {
    beast.groomXp = num(beast.groomXp) - 100;
    if (vn(ctx, 'beastPower') < cap) {
      set(ctx, 'beastPower', Math.min(cap, Math.round((vn(ctx, 'beastPower') + 0.02) * 100) / 100));
      raised = true;
    }
  }
  set(ctx, 'barn', list);
  advance(ctx, 1);
  log(
    ctx,
    raised
      ? `${String(beast.name ?? '灵兽')}筋骨渐壮，气息沉了一分。`
      : `你为${String(beast.name ?? '灵兽')}梳毛理爪，它眯起眼不动。`,
    'good',
    'misc',
  );
};

/** W4-4 进化：按 BEAST_GROWTH 的 evol 行校验亲密/灵石，成功后形态升阶。 */
export const cmdBeastEvol: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).barn);
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏是空的');
  const index = clamp(Math.trunc(num(v(ctx).warBeast)), 0, list.length - 1);
  const beast = rec(list[index]);
  const next = beastEvolNext(ctx, beast);
  if (!next) throw new CoreError('COMMAND_PRECONDITION', '此兽已至形态尽头');
  const needBond = num(next.bond);
  if (num(beast.bond) < needBond)
    throw new CoreError('COMMAND_PRECONDITION', `亲密不足 ${needBond}（现 ${num(beast.bond)}）`);
  const cost = num(next.stones);
  if (!spend(ctx, cost, '灵兽进化'))
    throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}`);
  beast.evol = num(next.stage);
  set(ctx, 'barn', list);
  advance(ctx, Math.max(1, num(next.months, 2)));
  // 进化判词与宿命短注（增量文本第二批）：先出蜕变异象，再报形态与被动，末附短注。
  const evolTexts = rec(next.texts);
  if (String(evolTexts.evol ?? '')) log(ctx, String(evolTexts.evol), 'good', 'misc');
  const label = String(next.epithet ?? '') || String(next.name ?? '');
  log(
    ctx,
    `${String(beast.name ?? '灵兽')}褪去旧形——${label}：${String(next.passive)}。`,
    'good',
    'misc',
  );
  if (String(evolTexts.note ?? '')) log(ctx, String(evolTexts.note), '', 'misc');
};

/** W6-2 布阵 / 拆阵：兽数须达阵位，阵 id 须在 BEAST_FORMATION 内；空 id 表示散阵。 */
export const cmdBeastFormation: Command<{ id?: string }> = (ctx, args) => {
  requirePlay(ctx);
  const id = String(args?.id ?? '');
  const flags = rec(v(ctx).flags);
  if (!id) {
    set(ctx, 'flags', { ...flags, beastFormation: '' });
    log(ctx, '你把兽阵散了。', '', 'misc');
    return;
  }
  const row = beastFormationRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `没有这路兽阵：${id}`);
  const slots = Math.max(0, num(row.slots, 3));
  const barn = arr(v(ctx).barn);
  if (barn.length < slots)
    throw new CoreError('COMMAND_PRECONDITION', `兽数不足 ${slots}（现 ${barn.length}）`);
  set(ctx, 'flags', { ...flags, beastFormation: id });
  log(ctx, `兽阵既成——${String(row.name ?? id)}。`, 'good', 'misc');
};
