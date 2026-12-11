import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { destinyBonusOf, destinyScarPenalty } from './destiny.ts';
import { shenxingBreakBonus } from './shenxing.ts';
import {
  clamp,
  emitLog,
  getDaogong,
  hasShenLine,
  hasXianLine,
  hpRatio,
  isBoth,
  isShen,
  legacyOf,
  num,
  maxXianghuo,
  pillar,
  requireCultivate,
  sharedNum,
  stat,
  table,
  xrealm,
  type CultivateState,
} from './cultivate.ts';

export interface BreakGateRow {
  id: string;
  label: string;
  ok: boolean;
  text: string;
  hint: string;
}

export interface BreakGateResult {
  ok: boolean;
  blocked: BreakGateRow[];
  rows: BreakGateRow[];
}

export interface Tribulation {
  id: string;
  name: string;
  test: string;
  line: string;
}

export function realmName(ctx: CmdCtx, c = requireCultivate(ctx.s)): string {
  if (hasXianLine(c)) {
    const realm = xrealm(ctx, c);
    const stage = realm.stages[c.xStage] ?? '';
    return realm.name + (stage ? `·${stage}` : '');
  }
  const positions = table<string[]>(ctx, 'POSITIONS');
  return `${pillar(ctx, c).name}·${positions[c.pos] ?? ''}`;
}

export function isMajorXianBreak(ctx: CmdCtx, c = requireCultivate(ctx.s)): boolean {
  return c.xStage >= xrealm(ctx, c).stages.length - 1;
}

export function breakReady(
  ctx: CmdCtx,
  c = requireCultivate(ctx.s),
  line?: 'xian' | 'shen',
): boolean {
  const xianReady =
    hasXianLine(c) && (c.xRealm >= 4 || (!!xrealm(ctx, c).need && c.xiuwei >= xrealm(ctx, c).need));
  const shenReady =
    hasShenLine(c) &&
    (c.pillar >= table<unknown[]>(ctx, 'PILLARS').length - 1 || c.xianghuo >= pillar(ctx, c).need);
  if (line === 'xian') return xianReady;
  if (line === 'shen') return shenReady;
  return isBoth(c) ? xianReady || shenReady : isShen(c) ? shenReady : xianReady;
}

export function sitFull(ctx: CmdCtx, c = requireCultivate(ctx.s)): boolean {
  let lines = 0;
  let full = 0;
  if (hasXianLine(c)) {
    lines += 1;
    const realm = xrealm(ctx, c);
    if (!realm.need || c.xiuwei >= realm.need) full += 1;
  }
  if (hasShenLine(c)) {
    lines += 1;
    if (c.xianghuo >= maxXianghuo(ctx, c)) full += 1;
  }
  return lines > 0 && full === lines;
}

export function daoyinPaired(c: CultivateState): boolean {
  let gan = 0;
  let zhi = 0;
  for (const mark of c.daoyin) {
    if (mark.kind === 'gan') gan += 1;
    else if (mark.kind === 'zhi') zhi += 1;
  }
  if (c.daoyin.length !== 4 || gan !== 2 || zhi !== 2) return false;
  return c.daoyin.some(
    (g) =>
      g.kind === 'gan' && c.daoyin.some((z) => z.kind === 'zhi' && num(g.g) % 2 === num(z.z) % 2),
  );
}

export function daogongCapInfo(ctx: CmdCtx, c = requireCultivate(ctx.s)) {
  const gongfa = getDaogong(ctx, c);
  const caps = table<Record<string, { cap: number; to: string; why: string }>>(ctx, 'DAOGONG_CAP');
  const cap = caps[gongfa.tier] ?? caps.huang;
  if (!cap) throw new CoreError('COMMAND_PRECONDITION', `道基境界上限不存在：${gongfa.tier}`);
  const realm = xrealm(ctx, c);
  const lastStage = clamp(realm.stages.length - 1, 0, 99);
  return {
    ...cap,
    tierName: gongfa.tier,
    atLast: c.xRealm >= cap.cap && c.xStage >= lastStage,
  };
}

function insightWithXp(ctx: CmdCtx): number {
  return stat(ctx, 'insight') + Math.floor(sharedNum(ctx, 'insightXp') / 20);
}

function prepState(ctx: CmdCtx, c: CultivateState): Record<string, unknown> {
  if (!c.prep) c.prep = { place: 'wild', pill: null, guard: null };
  if (c.prep.place === undefined) c.prep.place = 'wild';
  return c.prep;
}

function prepPlaceBonus(ctx: CmdCtx, c: CultivateState): number {
  const place = prepState(ctx, c).place;
  if (place === 'cave') return 0.03 + 0.015 * (sharedNum(ctx, 'lingqi', 1) || 1);
  if (place === 'sect') return legacyOf(ctx.s).sect ? 0.05 : 0;
  return 0;
}

function prepPillBonus(ctx: CmdCtx, c: CultivateState): number {
  const id = prepState(ctx, c).pill;
  if (!id) return 0;
  const pill = table<{ id: string; v?: number }[]>(ctx, 'PILL_EXT').find((item) => item.id === id);
  return pill?.v ?? 0;
}

function prepGuardBonus(ctx: CmdCtx, c: CultivateState): number {
  return prepState(ctx, c).guard ? 0.08 : 0;
}

export function prepBonus(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  return prepPlaceBonus(ctx, c) + prepPillBonus(ctx, c) + prepGuardBonus(ctx, c);
}

export function xianBreakRate(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  const base = [0.72, 0.62, 0.5, 0.36, 0.22][clamp(c.xRealm, 0, 4)] ?? 0.22;
  let rate = base;
  rate += stat(ctx, 'heart') * 0.012;
  rate += insightWithXp(ctx) * 0.006;
  rate -= c.xStage * 0.03;
  if (sharedNum(ctx, 'karma') > 30) rate -= 0.06;
  if (sharedNum(ctx, 'merit') > 20) rate += 0.04;
  const lingqi = table<{ v: number }[]>(ctx, 'LINGQI')[sharedNum(ctx, 'lingqi', 1)]?.v ?? 1;
  if (lingqi >= 2) rate += 0.04;
  if (daoyinPaired(c)) rate += 0.06;
  rate += c.breakBonus;
  rate += prepBonus(ctx, c);
  // 道果是**永久被动**：与 breakBonus（每次尝试清零的临时加成）分开算，不被重置冲掉。
  rate += destinyBonusOf(ctx, c).breakRate;
  // 道伤：每道伤 -5% 破境成功率（至多 3 道）。
  rate -= destinyScarPenalty(c);
  if (hpRatio(ctx) < 0.33) rate -= 0.15;
  if (hpRatio(ctx) < 0.66) rate -= 0.06;
  const hooks = legacyOf(ctx.s).hooks;
  const karmaTangle =
    Array.isArray(hooks) &&
    hooks.some((hook) => {
      if (!hook || typeof hook !== 'object') return false;
      const row = hook as Record<string, unknown>;
      return (
        !row.done &&
        ((row.refused && row.refuseDebuff === 'karma_tangle') ||
          (row.overdue && row.dueDebuff === 'karma_tangle'))
      );
    });
  if (karmaTangle) rate -= 0.08;
  return clamp(rate, 0.05, 0.95);
}

export function posRate(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  const hard = 20 + (c.pillar + 1) * 5;
  let rate = 0.5 + stat(ctx, 'heart') * 0.03 - (hard - 25) * 0.01;
  const hooks = legacyOf(ctx.s).hooks;
  const karmaTangle =
    Array.isArray(hooks) &&
    hooks.some((hook) => {
      if (!hook || typeof hook !== 'object') return false;
      const row = hook as Record<string, unknown>;
      return (
        !row.done &&
        ((row.refused && row.refuseDebuff === 'karma_tangle') ||
          (row.overdue && row.dueDebuff === 'karma_tangle'))
      );
    });
  if (karmaTangle) rate -= 0.08;
  return clamp(rate, 0.1, 0.95);
}

export type BreakMode = 'self' | 'borrow' | 'seize';

export function pillarRate(ctx: CmdCtx, mode: BreakMode, c = requireCultivate(ctx.s)): number {
  const rows = table<Record<string, number>[]>(ctx, 'BREAK_BASE');
  const row = rows[c.pillar];
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `破柱基础率不存在：${c.pillar}`);
  let adjustment = 0;
  if (stat(ctx, 'heart') >= 15) adjustment += 5;
  if (stat(ctx, 'heart') < 8) adjustment -= 10;
  if (sharedNum(ctx, 'merit') > 20) adjustment += 5;
  if (sharedNum(ctx, 'karma') > 30) adjustment -= 10;
  const lingqi = table<{ v: number }[]>(ctx, 'LINGQI')[sharedNum(ctx, 'lingqi', 1)]?.v ?? 1;
  if (lingqi >= 2) adjustment += 5;
  if (c.xianghuo > pillar(ctx, c).need * 1.5) adjustment += 5;
  adjustment += Math.round(shenxingBreakBonus(ctx) * 100);
  if (hpRatio(ctx) < 0.33) adjustment -= 15;
  if (c.sanxuan === 'tong' && mode === 'borrow') adjustment += 10;
  if (c.sanxuan === 'dou' && mode === 'seize') adjustment += 10;
  const hooks = legacyOf(ctx.s).hooks;
  const karmaTangle =
    Array.isArray(hooks) &&
    hooks.some((hook) => {
      if (!hook || typeof hook !== 'object') return false;
      const row = hook as Record<string, unknown>;
      return (
        !row.done &&
        ((row.refused && row.refuseDebuff === 'karma_tangle') ||
          (row.overdue && row.dueDebuff === 'karma_tangle'))
      );
    });
  if (karmaTangle) adjustment -= 8;
  return clamp(Math.round((row[mode] ?? 0) + adjustment), 5, 95);
}

export function jindanRate(ctx: CmdCtx, rank: string, c = requireCultivate(ctx.s)): number {
  const ranks = table<Record<string, { rate: number }>>(ctx, 'GUOWEI_RANK');
  let rate = (ranks[rank]?.rate ?? 40) / 100;
  rate += daoyinPaired(c) ? 0.15 : -0.15;
  rate += stat(ctx, 'heart') * 0.008;
  if (sharedNum(ctx, 'merit') >= 50) rate += 0.04;
  if (sharedNum(ctx, 'karma') >= 50) rate -= 0.06;
  return clamp(rate, 0.05, 0.92);
}

export interface ShenRealmRow {
  id: string;
  pillar: number;
  pillarName: string;
  realmIdx: number;
  equivalent: string;
  minPiety: number;
  needMiaoTier: string;
  minOrderRank: number;
  shenxingCost: number;
  rule: string;
}

export function shenRealmRow(ctx: CmdCtx, pillarIdx: number): ShenRealmRow | null {
  const rows = ctx.c.SHEN_REALMS;
  if (!Array.isArray(rows)) return null;
  const hit = (rows as ShenRealmRow[]).find((row) => row.pillar === pillarIdx);
  return hit ?? null;
}

const MIAO_ORDER = ['野祀', '私祀', '乡祀', '郡祀', '州祀', '国祀', '天下祀', '敕封'];

export function shenBreakGateRows(ctx: CmdCtx, c = requireCultivate(ctx.s)): BreakGateRow[] {
  const rows: BreakGateRow[] = [];
  const p = pillar(ctx, c);
  const realmRow = shenRealmRow(ctx, c.pillar);
  rows.push({
    id: 'pillar',
    label: '柱位折抵',
    ok: true,
    text: realmRow
      ? `${realmRow.pillarName}折抵「${realmRow.equivalent}」（本柱香火门槛 ${p.need}）`
      : `柱位「${p.name}·${p.miao}」：折抵“修为满”门槛（本柱香火门槛 ${p.need}）`,
    hint: realmRow?.rule
      ? `${realmRow.rule}（三关不可免，破境仍须逐关确认。）`
      : '折抵只替代修为满；立愿/显圣/受敕三关不可免，破境仍须逐关确认。',
  });
  if (c.pillar >= 1) {
    const piety = sharedNum(ctx, 'piety', 1);
    const tiers = table<{ v: number; name: string }[]>(ctx, 'PIETY');
    let index = 0;
    for (let i = 0; i < tiers.length; i++) if (piety >= (tiers[i]?.v ?? 0)) index = i;
    const minPiety = realmRow?.minPiety ?? 0;
    const ok = minPiety > 0 ? piety >= minPiety : index >= 2;
    rows.push({
      id: 'piety',
      label: '香火虔诚',
      ok,
      text: `虔诚须达「${tiers[2]?.name ?? '日日供奉'}」（当前「${tiers[index]?.name ?? '半信半疑'}」）`,
      hint: '显圣、庙会、施香都能抬虔诚，别让它跌回半信半疑。',
    });
  }
  if (realmRow?.needMiaoTier) {
    const curRank = MIAO_ORDER.indexOf(String(c.miao ?? '野祀'));
    const needRank = MIAO_ORDER.indexOf(realmRow.needMiaoTier);
    rows.push({
      id: 'miao_tier',
      label: '庙制规模',
      ok: curRank >= needRank && needRank >= 0,
      text: `庙制须达「${realmRow.needMiaoTier}」（当前「${String(c.miao ?? '野祀')}」）`,
      hint: '破柱晋位并置办庙产，使庙制升至州祀以上。',
    });
  }
  if (realmRow && realmRow.minOrderRank > 0) {
    const miaoUp = legacyOf(ctx.s).miaoUp;
    const order =
      miaoUp && typeof miaoUp === 'object' && !Array.isArray(miaoUp)
        ? (miaoUp as Record<string, unknown>).order
        : null;
    const orderRank =
      order && typeof order === 'object' && !Array.isArray(order)
        ? num((order as Record<string, unknown>).rank)
        : 0;
    rows.push({
      id: 'shen_order',
      label: '神廷位阶',
      ok: orderRank >= realmRow.minOrderRank,
      text: `神廷位阶须达神使（${realmRow.minOrderRank} 阶，当前 ${orderRank} 阶）`,
      hint: '前往神道页入廷并积功德与香火升迁至神使。',
    });
  }
  return rows;
}

export function breakGate(ctx: CmdCtx, c = requireCultivate(ctx.s)): BreakGateResult {
  const rows: BreakGateRow[] = [];
  const add = (row: BreakGateRow) => rows.push(row);
  if (!isShen(c) && c.xRealm >= 1) {
    const gongfa = table<{ id: string; name: string; el: string | null }[]>(ctx, 'GONGFA_EXT').find(
      (item) => item.id === c.gongfa[0],
    );
    const sheng = table<Record<string, string>>(ctx, 'SHENG');
    const main = c.rootEls[0];
    const ok =
      !gongfa?.el ||
      !main ||
      main === gongfa.el ||
      sheng[gongfa.el] === main ||
      sheng[main] === gongfa.el;
    add({
      id: 'roots',
      label: '灵根与功法相合',
      ok,
      text: `主修《${gongfa?.name ?? c.gongfa[0] ?? '聚气诀'}》须与主灵根「${main ?? ''}」同源或相生`,
      hint: '换一本与主灵根同源/相生的功法设为主修；聚气诀这类无属性功法不受此限。',
    });
  }
  if (!isShen(c) && c.xRealm >= 2) {
    const bookRead = legacyOf(ctx.s).bookRead;
    let layer = 0;
    if (bookRead && typeof bookRead === 'object' && !Array.isArray(bookRead)) {
      for (const value of Object.values(bookRead)) layer = Math.max(layer, num(value));
    }
    add({
      id: 'book',
      label: '道书已读',
      ok: layer >= 1,
      text: `须曾读通一卷道书（当前最深 ${layer} 层）`,
      hint: '在「道书」里读一卷能读懂的书，读通一层即可。',
    });
  }
  if (!isShen(c) && c.xRealm >= 3) {
    const effective = insightWithXp(ctx);
    add({
      id: 'insight',
      label: '悟性门槛',
      ok: effective >= 12,
      text: `悟性须 >= 12（当前 ${effective}）`,
      hint: '机缘、读书（每 20 点悟道折 1 点悟性）、突破失败都会涨悟性。',
    });
  }
  if (isShen(c)) {
    rows.push(...shenBreakGateRows(ctx, c));
  }
  const blocked = rows.filter((row) => !row.ok);
  return { ok: blocked.length === 0, blocked, rows };
}

function pick<T>(ctx: CmdCtx, values: T[]): T {
  const value = values[Math.floor(ctx.rng.next() * values.length)];
  if (value === undefined) throw new CoreError('COMMAND_PRECONDITION', '随机候选表为空');
  return value;
}

function hookCount(ctx: CmdCtx): number {
  const hooks = legacyOf(ctx.s).hooks;
  return Array.isArray(hooks)
    ? hooks.filter(
        (hook) => hook && typeof hook === 'object' && !(hook as Record<string, unknown>).done,
      ).length
    : 0;
}

export function rollTribulation(ctx: CmdCtx, c = requireCultivate(ctx.s)): Tribulation {
  const base = { ...table<Record<string, number>>(ctx, 'TRIB_WEIGHT') };
  const tally = legacyOf(ctx.s).tally;
  const t =
    tally && typeof tally === 'object' && !Array.isArray(tally)
      ? (tally as Record<string, unknown>)
      : {};
  const arts = legacyOf(ctx.s).arts;
  const behavior = {
    lei: Math.min(14, Math.round(sharedNum(ctx, 'karma') / 6) + num(t.heartBreak) * 3),
    shui: Math.min(12, num(t.pillUsed)),
    huo: Math.min(12, num(t.auctionWin) * 3 + (Array.isArray(arts) && arts.length >= 3 ? 6 : 0)),
    feng: Math.min(14, num(t.warFight) * 2 + (c.quench === 0 ? 6 : 0)),
    gu: Math.min(16, hookCount(ctx) * 4 + num(t.npcFuneral) * 3),
  };
  for (const key of Object.keys(base))
    base[key] = Math.max(4, (base[key] ?? 0) + (behavior[key as keyof typeof behavior] ?? 0));
  const total = Object.values(base).reduce((sum, value) => sum + value, 0);
  let roll = ctx.rng.next() * total;
  for (const [key, weight] of Object.entries(base)) {
    roll -= weight;
    if (roll <= 0) {
      const row = table<Tribulation[]>(ctx, 'TRIBULATION').find((item) => item.id === key);
      if (row) return row;
    }
  }
  const fallback = table<Tribulation[]>(ctx, 'TRIBULATION').find((item) => item.id === 'lei');
  if (!fallback) throw new CoreError('COMMAND_PRECONDITION', '内容表 TRIBULATION 为空');
  return fallback;
}

export interface TribCounterInput {
  heart: number;
  daogongElement: string;
  isShen: boolean;
  piety: number;
  arts: number;
  divineArts: number;
  quench: number;
  hooksDue: number;
}

export interface TribCounter {
  bonus: number;
  text: string;
  gap?: string;
  failCost?: string;
}

const TRIB_GAPS: Record<string, string> = {
  lei: '道心练到 12',
  shui: '道基属水，或信众虔诚 ×1.5',
  huo: '神道请神器；仙道佩一件法宝',
  feng: '淬体 3 阶以上',
  gu: '把欠下的恩义还清',
};
const TRIB_COSTS: Record<string, string> = {
  lei: '道心 −2，夜多心魔',
  shui: '修为再散两成',
  huo: '佩着的法宝黯淡失灵',
  feng: '气血再损一成半，三旬行功折半',
  gu: '故人成仇，寻上门来',
};

function tribCounterFrom(input: TribCounterInput, id: string): TribCounter {
  let result: TribCounter;
  if (id === 'lei') {
    result = {
      bonus: input.heart >= 12 ? 0.12 : 0,
      text: `道心 ${input.heart}${input.heart >= 12 ? '，雷声不乱' : '，其心先怯'}`,
    };
  } else if (id === 'shui') {
    result = input.isShen
      ? {
          bonus: input.piety >= 1.5 ? 0.1 : 0,
          text: `信众虔诚 ×${input.piety.toFixed(1)}${input.piety >= 1.5 ? '，香火可制水' : '，香火不敌'}`,
        }
      : {
          bonus: input.daogongElement === 'water' ? 0.12 : 0,
          text: input.daogongElement === 'water' ? '道基属水，河声相认' : '道基非水，水势逼人',
        };
  } else if (id === 'huo') {
    const count = input.isShen ? input.divineArts : input.arts;
    result = {
      bonus: count > 0 ? (input.isShen ? 0.12 : 0.1) : 0,
      text: count
        ? `${input.isShen ? '神器' : '法宝'} ${count} ${input.isShen ? '级，灯自明' : '件，灯焰有蔽'}`
        : input.isShen
          ? '无神器，灯遂灭'
          : '无神器法宝，灯不及身',
    };
  } else if (id === 'feng') {
    const bonus = input.quench >= 6 ? 0.16 : input.quench >= 3 ? 0.1 : 0;
    result = { bonus, text: `淬体 ${input.quench} 阶${bonus ? '，骨已换' : '，皮肉未坚'}` };
  } else if (id === 'gu') {
    result = {
      bonus: input.hooksDue === 0 ? 0.12 : 0,
      text: input.hooksDue ? `尚有 ${input.hooksDue} 笔恩义未偿` : '恩义皆清',
    };
  } else {
    result = { bonus: 0, text: '无' };
  }
  if (!result.bonus && TRIB_GAPS[id]) result.gap = TRIB_GAPS[id];
  if (TRIB_COSTS[id]) result.failCost = TRIB_COSTS[id];
  return result;
}

export function tribCounter(ctx: CmdCtx, id: string, c = requireCultivate(ctx.s)): TribCounter {
  const art = legacyOf(ctx.s).dArt;
  const divineArts =
    art && typeof art === 'object' && !Array.isArray(art)
      ? num((art as Record<string, unknown>).staff) +
        num((art as Record<string, unknown>).mirror) +
        num((art as Record<string, unknown>).seal)
      : 0;
  const arts = legacyOf(ctx.s).arts;
  return tribCounterFrom(
    {
      heart: stat(ctx, 'heart'),
      daogongElement: getDaogong(ctx, c).el ?? '',
      isShen: isShen(c),
      piety: sharedNum(ctx, 'piety', 1),
      arts: Array.isArray(arts) ? arts.length : 0,
      divineArts,
      quench: c.quench,
      hooksDue: hookCount(ctx),
    },
    id,
  );
}

/** 面板只读投影与结算共用同一判据，避免预览和实际成功率说谎。 */
export function tribCounterView(
  view: Record<string, unknown>,
  id: string,
  content: Readonly<Record<string, unknown>>,
): TribCounter {
  const list = Array.isArray(content.GONGFA) ? content.GONGFA : [];
  const daogong = list.find(
    (row) => row && typeof row === 'object' && (row as Record<string, unknown>).id === view.daogong,
  ) as Record<string, unknown> | undefined;
  const art = view.dArt && typeof view.dArt === 'object' ? view.dArt : {};
  const hooks = Array.isArray(view.hooks) ? view.hooks : [];
  return tribCounterFrom(
    {
      heart: num((view.stats as Record<string, unknown> | undefined)?.heart, 8),
      daogongElement: String(daogong?.el ?? ''),
      isShen: view.cultivation === 'shen',
      piety: num(view.piety, 1),
      arts: Array.isArray(view.arts) ? view.arts.length : 0,
      divineArts:
        num((art as Record<string, unknown>).staff) +
        num((art as Record<string, unknown>).mirror) +
        num((art as Record<string, unknown>).seal),
      quench: num(view.quench),
      hooksDue: hooks.filter(
        (hook) => hook && typeof hook === 'object' && !(hook as Record<string, unknown>).done,
      ).length,
    },
    id,
  );
}

const TRIB_FAIL_TEXT: Record<string, string> = {
  lei: '雷声问的第三问，你答不上来。此后夜里常有人替你问。',
  shui: '天河倒灌，气海里的根又松了一分。',
  huo: '灯灭的那一刻，外物先遭了殃。',
  feng: '风削过骨，此后打坐，气行到旧伤处就绕。',
  gu: '那个人没等到答案，转身把你的事说给了旁人听。',
};

export function tribFailPenalty(ctx: CmdCtx, c = requireCultivate(ctx.s)): void {
  const legacy = legacyOf(ctx.s);
  legacy.hp = Math.max(1, Math.round(sharedNum(ctx, 'hpMax') * 0.1));
  c.xiuwei = Math.round(c.xiuwei * 0.7);
  c.tribLock = 4;
  emitLog(ctx, '天劫未渡：气血仅余一成，修为再退三成，三旬内不得复破。', 'danger', 'combat');
  const rawId = c.trib?.id;
  const id = typeof rawId === 'string' ? rawId : '';
  if (id === 'lei') {
    const stats =
      legacy.stats && typeof legacy.stats === 'object' && !Array.isArray(legacy.stats)
        ? (legacy.stats as Record<string, unknown>)
        : (legacy.stats = {});
    stats.heart = Math.max(1, stat(ctx, 'heart') - 2);
    const tally =
      legacy.tally && typeof legacy.tally === 'object' && !Array.isArray(legacy.tally)
        ? (legacy.tally as Record<string, unknown>)
        : (legacy.tally = {});
    tally.heartBreak = num(tally.heartBreak) + 1;
    emitLog(ctx, '道心受挫：道心 −2，夜里怕是不得安寝。', 'danger', 'combat');
  } else if (id === 'shui') {
    c.xiuwei = Math.round(c.xiuwei * 0.8);
    emitLog(ctx, '气海受损：修为又散了两成。', 'danger', 'combat');
  } else if (id === 'huo') {
    const equipped = legacy.equipped;
    const slot =
      equipped && typeof equipped === 'object' && !Array.isArray(equipped)
        ? ['atk', 'body', 'move'].find((key) => (equipped as Record<string, unknown>)[key])
        : undefined;
    if (slot && equipped && typeof equipped === 'object') {
      delete (equipped as Record<string, unknown>)[slot];
      emitLog(ctx, '外物遭劫：佩着的法宝光华黯淡，暂时佩不得了。', 'danger', 'combat');
    } else {
      legacy.stones = Math.max(0, sharedNum(ctx, 'stones') - 150);
      emitLog(ctx, '外物遭劫：修补的法器花了 150 灵石。', 'danger', 'trade');
    }
  } else if (id === 'feng') {
    c.fengUntil = ctx.s.meta.turn * 3 + ctx.s.meta.xun + 3;
    legacy.hp = Math.max(1, sharedNum(ctx, 'hp') - Math.round(sharedNum(ctx, 'hpMax') * 0.15));
    emitLog(
      ctx,
      `折骨之伤：气血再损 ${Math.round(sharedNum(ctx, 'hpMax') * 0.15)}，三旬之内行功折半。`,
      'danger',
      'combat',
    );
  } else if (id === 'gu') {
    legacy.pendingVengeance = 'person';
    emitLog(ctx, '故人转身而去。江湖上很快会有你的消息——不是好消息。', 'danger', 'npc');
  }
  const text = id ? TRIB_FAIL_TEXT[id] : '';
  if (text) emitLog(ctx, `· ${text}`, 'danger', 'story');
}

export function reciteVerse(
  ctx: CmdCtx,
  kind: 'breakStage' | 'breakXian' | 'breakShen',
  c = requireCultivate(ctx.s),
): string {
  const verses = table<Record<string, { realm?: number; pillar?: number; line: string }[]>>(
    ctx,
    'VERSES',
  );
  const key = kind === 'breakShen' ? 'pillar' : 'realm';
  const current = kind === 'breakShen' ? c.pillar : c.xRealm;
  const pool = verses[kind] ?? [];
  const eligible = pool.filter((verse) => (verse[key] ?? 0) <= current);
  if (!eligible.length) return '';
  const top = Math.max(...eligible.map((verse) => verse[key] ?? 0));
  let band = eligible.filter((verse) => (verse[key] ?? 0) === top);
  const last = legacyOf(ctx.s).lastVerse;
  if (band.length > 1) {
    const fresh = band.filter((verse) => verse.line !== last);
    if (fresh.length) band = fresh;
  }
  const chosen = pick(ctx, band);
  legacyOf(ctx.s).lastVerse = chosen.line;
  return chosen.line;
}

export function reciteLiturgy(
  ctx: CmdCtx,
  kind: 'breakShen' | 'breakXian',
  c = requireCultivate(ctx.s),
): void {
  const liturgy = table<Record<string, string[]>>(ctx, 'LITURGY');
  const line = pick(ctx, liturgy[kind] ?? liturgy.breakXian ?? []);
  legacyOf(ctx.s).lastLiturgy = line;
  emitLog(ctx, `· ${line}`);
  const verse = reciteVerse(ctx, kind, c);
  if (verse) emitLog(ctx, `· ${verse}`, 'good');
}

export function bumpUnlock(
  ctx: CmdCtx,
  line: 'xian' | 'shen',
  stage: number,
  c = requireCultivate(ctx.s),
): boolean {
  if (!(stage > c.unlockStage)) return false;
  c.unlockStage = stage;
  const rows = table<{ stage: number; name: string; phrase?: string }[]>(
    ctx,
    line === 'xian' ? 'UNLOCK_XIAN' : 'UNLOCK_SHEN',
  );
  const row = rows.find((item) => item.stage === stage);
  if (row?.phrase) emitLog(ctx, `· ${row.phrase}`, 'good', 'misc');
  if (row?.name) ctx.emit({ type: 'notice', text: `境 · ${row.name}`, cls: 'good' });
  return true;
}

export function healOnMajorBreak(ctx: CmdCtx): void {
  const legacy = legacyOf(ctx.s);
  legacy.hp = legacy.hpMax;
  legacy.mp = legacy.mpMax;
  emitLog(ctx, '大境界既成，周身气血返本归元，尽复旧观。', 'good', 'cult');
}
