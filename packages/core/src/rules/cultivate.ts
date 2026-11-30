import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate, type CultivateState } from '../state/cultivate.ts';
import { gameView as legacyOf } from '../state/view.ts';
import { settleWorldMonth } from './world.ts';
import { relationMaintenanceCosts } from './relations.ts';
import { companionMaintenanceCosts } from './companions.ts';
import { fateMul } from './fate.ts';
import { XUN_PER_MONTH } from '../state/types.ts';
import { settleCaveMonth, settleCaveYear } from './cave.ts';
import { gainCultivationYearDaotrace } from './daotrace.ts';
import { seasonFactors } from './season.ts';
import { syncTitleLifeBonus } from './bonus.ts';
import { settleSpiritsXun } from './spirits.ts';

export { legacyOf, requireCultivate, type CultivateState };

export interface ContentRecord {
  [key: string]: unknown;
}

export function table<T>(ctx: CmdCtx, name: string): T {
  const value = ctx.c[name];
  if (value === undefined) throw new CoreError('COMMAND_PRECONDITION', `缺少内容表：${name}`);
  return value as T;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function sharedNum(ctx: CmdCtx, key: string, fallback = 0): number {
  return num(legacyOf(ctx.s)[key], fallback);
}

export function setShared(ctx: CmdCtx, key: string, value: unknown): void {
  legacyOf(ctx.s)[key] = value;
}

export function stat(ctx: CmdCtx, key: string, fallback = 1): number {
  const stats = legacyOf(ctx.s).stats;
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return fallback;
  return num((stats as Record<string, unknown>)[key], fallback) || fallback;
}

export function guessLogCategory(
  text: string,
  cls: '' | 'good' | 'danger',
): 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft' {
  if (/炉|成丹|丹成|阵盘|符箓成|一品|品相/.test(text)) return 'craft';
  if (cls === 'danger') return 'combat';
  const rules: [RegExp, 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft'][] = [
    [
      /一炉|成丹|炸炉|丹成|炼丹|制符|画符|画阵|布阵|阵盘|品相|配方|材料|采到|采集|技艺|淬体|开炉|残料/,
      'craft',
    ],
    [
      /斩|受创|击中|中招|斗法|迎战|出手|遁走|卸力|破绽|守势|蓄力|定神|气血|伤势|敌手|败走|拦住|剑气|拳|掌|暗算|杀|护住|聚气|架势|虚晃/,
      'combat',
    ],
    [/灵石|卖出|买入|坊市|价钱|市价|售出|购得|账|收支|兑换|契约|年供|抽成|香火钱|庙市/, 'trade'],
    [
      /好感|来访|相识|拜师|收徒|道侣|人情|恩义|宗门|家族|族人|弟子|前辈|论道|送礼|交情|提亲|同门|师父|传法/,
      'npc',
    ],
    [
      /修为|打坐|采气|破境|境界|突破|灵力|功法|参悟|静养|闭关|道基|术法|神通|寿元|灵气|灵根|破柱|升位|香火|信众|道心|心魔/,
      'cult',
    ],
    [/奇遇|机缘|遗迹|洞天|秘境|拾得|遇见|遇上|撞见|古怪|古卷|残卷|异象|托梦/, 'story'],
    [
      /岁月|流年|春|夏|秋|冬|听说|传言|传闻|世道|天灾|荒年|疫|朝廷|江湖|百姓|村镇|城中|庙宇|香客/,
      'story',
    ],
  ];
  for (const [pattern, category] of rules) if (pattern.test(text)) return category;
  return 'misc';
}

export function emitLog(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' = '',
  cat?: 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft',
): void {
  ctx.emit({ type: 'log', text, cls, cat: cat ?? guessLogCategory(text, cls) });
}

export function isXian(c: CultivateState): boolean {
  return c.cultivation === 'xian';
}

export function isShen(c: CultivateState): boolean {
  return c.cultivation === 'shen';
}

export function isBoth(c: CultivateState): boolean {
  return c.cultivation === 'both';
}

export function hasXianLine(c: CultivateState): boolean {
  return isXian(c) || isBoth(c);
}

export function hasShenLine(c: CultivateState): boolean {
  return isShen(c) || isBoth(c);
}

interface XianRealm {
  idx: number;
  name: string;
  stages: string[];
  need: number;
  base: number;
  life: number | null;
}

interface Pillar {
  idx: number;
  name: string;
  need: number;
  life: number | null;
  miao: string;
}

interface Gongfa {
  id: string;
  name: string;
  tier: string;
  el: string | null;
  role: string;
}

interface Body {
  id: string;
  name: string;
  both?: number;
  quenchMul?: number;
}

interface GongfaEffect {
  life?: number;
  lifeStop?: boolean;
  ward?: number;
  heal?: number;
  mpCap?: number;
  xianghuo?: number;
}

/** 从 ext-60 迁入的修炼相关效果参数；纯战斗效果留在 P2b。 */
export const GONGFA_EFFECTS: Record<string, GongfaEffect> = {
  juqi: {},
  guixi: { life: 10 },
  jinguang: { ward: 0.1 },
  changchun: { heal: 0.25 },
  tunhai: { mpCap: 0.15 },
  xumai: { heal: 0.3 },
  jujing: { ward: 0.08 },
  butian: { life: 80 },
  xianghuo: { xianghuo: 0.15 },
  jindian: { ward: 0.12 },
  minghua: { ward: 0.06 },
  yueHu: { heal: 0.1 },
  taiyinTuna: { life: 60 },
  baishou: { ward: 0.05 },
  taiyin: { lifeStop: true },
};

const GF_PROF_STEPS = [0, 60, 180, 400];
const GF_PROF_MUL = [1, 1.25, 1.5, 1.75];
const GF_PROF_NAME = ['初习', '小成', '精熟', '化境'];
const ROOT_XIANGHUO_CAP: Record<string, number> = {
  heaven: 2.6,
  mutate: 2.45,
  earth: 2.2,
  true_: 1.9,
  pseudo: 1.7,
};
const LIFE_STOP_FOLLOWERS = [100, 300, 800, 2000, 5000, 12000, 30000, 80000];
const MONTH_MP_PCT = 0.06;

export function xrealm(ctx: CmdCtx, c = requireCultivate(ctx.s)): XianRealm {
  const realms = table<XianRealm[]>(ctx, 'XIAN_REALMS');
  const realm = realms[c.xRealm];
  if (!realm) throw new CoreError('SAVE_STATE_INVALID', `仙道境界不存在：${c.xRealm}`);
  return realm;
}

export function pillar(ctx: CmdCtx, c = requireCultivate(ctx.s)): Pillar {
  const pillars = table<Pillar[]>(ctx, 'PILLARS');
  const row = pillars[c.pillar];
  if (!row) throw new CoreError('SAVE_STATE_INVALID', `神道柱位不存在：${c.pillar}`);
  return row;
}

export function getDaogong(ctx: CmdCtx, c = requireCultivate(ctx.s)): Gongfa {
  const list = table<Gongfa[]>(ctx, 'GONGFA');
  const direct = list.find((item) => item.id === c.daogong && item.role !== 'fa');
  if (direct) return direct;
  const first = list.find((item) => item.id === c.gongfa[0] && item.role !== 'fa');
  if (first) return first;
  const fallback = list.find((item) => item.id === 'juqi') ?? list[0];
  if (!fallback) throw new CoreError('COMMAND_PRECONDITION', '内容表 GONGFA 为空');
  return fallback;
}

function currentGongfa(ctx: CmdCtx, c: CultivateState): Gongfa | undefined {
  return table<Gongfa[]>(ctx, 'GONGFA_EXT').find((item) => item.id === c.gongfa[0]);
}

function effectOf(ctx: CmdCtx, c: CultivateState): GongfaEffect {
  const gongfa = currentGongfa(ctx, c);
  return gongfa ? (GONGFA_EFFECTS[gongfa.id] ?? {}) : {};
}

function gfProfMul(ctx: CmdCtx, c: CultivateState): number {
  const prof = legacyOf(ctx.s).gfProf;
  if (!prof || typeof prof !== 'object' || Array.isArray(prof)) return 1;
  const value = num((prof as Record<string, unknown>)[c.gongfa[0] ?? ''], 0);
  let step = 0;
  for (let i = 0; i < GF_PROF_STEPS.length; i++) if (value >= (GF_PROF_STEPS[i] ?? 0)) step = i;
  return GF_PROF_MUL[step] ?? 1;
}

export function hpRatio(ctx: CmdCtx): number {
  const max = sharedNum(ctx, 'hpMax');
  return max > 0 ? clamp(sharedNum(ctx, 'hp') / max, 0, 1) : 0;
}

export function hasDebuff(ctx: CmdCtx, id: string): boolean {
  const hooks = legacyOf(ctx.s).hooks;
  if (!Array.isArray(hooks)) return false;
  const unsettled = hooks.filter(
    (hook) => hook && typeof hook === 'object' && !(hook as Record<string, unknown>).done,
  ) as Record<string, unknown>[];
  if (id === 'debt_weight') return unsettled.filter((hook) => hook.overdue).length >= 2;
  return unsettled.some((hook) =>
    hook.refused ? hook.refuseDebuff === id : hook.overdue && hook.dueDebuff === id,
  );
}

export function fateCultMul(ctx: CmdCtx, c: CultivateState): number {
  let mul = fateMul(legacyOf(ctx.s), 'cult');
  const fate = legacyOf(ctx.s).fate;
  if (fate && typeof fate === 'object' && !Array.isArray(fate)) {
    const row = fate as Record<string, unknown>;
    if (row.id === 'danhuo') mul *= num(row.tier, 1) >= 2 ? 0.97 : 0.95;
  }
  if (c.fengUntil > 0 && ctx.s.meta.turn * 3 + ctx.s.meta.xun < c.fengUntil) mul *= 0.5;
  return mul;
}

function bodyDef(ctx: CmdCtx, c: CultivateState): Body {
  const bodies = table<Body[]>(ctx, 'BODIES');
  return (
    bodies.find((body) => body.id === c.body) ??
    bodies[bodies.length - 1] ?? { id: 'plain', name: '凡体' }
  );
}

function xiuweiGongfaMul(ctx: CmdCtx, c: CultivateState, health: number): number {
  const effect = effectOf(ctx, c);
  const prof = gfProfMul(ctx, c);
  let mul = 1;
  const heal = num(effect.heal) * (effect.heal ? prof : 1);
  if (heal > 0 && health < 1) mul *= 1 + heal * (1 - health) * 1.6;
  const ward = num(effect.ward) * (effect.ward && !effect.heal ? prof : 1);
  if (ward > 0 && c.meditate) mul *= 1 + ward * 0.5;
  return clamp(mul, 1, 1.6);
}

export function monthXiuwei(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  const realm = xrealm(ctx, c);
  if (!realm.base) return 0;
  const lingqi = table<{ v: number }[]>(ctx, 'LINGQI')[num(legacyOf(ctx.s).lingqi, 1)]?.v ?? 1;
  const qualify = stat(ctx, 'qualify') / 10;
  const roots = table<Record<string, { mul: number }>>(ctx, 'ROOTS');
  const root = c.root ? (roots[c.root]?.mul ?? 1) : 1;
  const tiers = table<Record<string, { mul: number }>>(ctx, 'GONGFA_TIERS');
  const gongfa = getDaogong(ctx, c);
  const tier = tiers[gongfa.tier]?.mul ?? 1;
  const health = hpRatio(ctx);
  let condition = 1;
  if (health < 0.33) condition = 0.4;
  else if (health < 0.66) condition = 0.7;
  else if (health < 0.9) condition = 0.9;
  let value = realm.base * lingqi * qualify * root * tier * condition;
  const body = bodyDef(ctx, c);
  if (c.body === 'dao') value *= 1.5;
  if (body.both && isBoth(c)) value *= body.both;
  const lu = legacyOf(ctx.s).lu;
  if (
    lu &&
    typeof lu === 'object' &&
    !Array.isArray(lu) &&
    (lu as Record<string, unknown>).name === '行气吞灵'
  )
    value *= 1.2;
  if (isBoth(c)) value *= 0.8;
  if (c.meditate) value *= 2;
  value *= Math.max(c.cultBonus, c.kaiMaiXun > 0 ? 1.2 : 1);
  const arrears = Math.max(0, num(legacyOf(ctx.s).arrears));
  const fixed = table<{ arrearsFloor: number; arrearsStep: number }>(ctx, 'FIXED_COST');
  if (arrears) value *= Math.max(fixed.arrearsFloor, 1 - fixed.arrearsStep * arrears);
  if (hasDebuff(ctx, 'borrowed_luck')) value *= 1.2;
  value *= xiuweiGongfaMul(ctx, c, health);
  if (c.meditate && !ctx.isolateWorld) value *= seasonFactors(ctx.s.meta).secludedCultivation;
  return value;
}

function dArtLv(ctx: CmdCtx, key: string): number {
  const arts = legacyOf(ctx.s).dArt;
  if (!arts || typeof arts !== 'object' || Array.isArray(arts)) return 0;
  return num((arts as Record<string, unknown>)[key]);
}

function qiheMul(ctx: CmdCtx, c: CultivateState): number {
  const qihe = table<Record<string, { v: number }>>(ctx, 'QIHE');
  if (c.lastBreakMode === 'seize') return qihe.clash?.v ?? 0.6;
  if (c.lastBreakMode === 'borrow') return qihe.guest?.v ?? 0.8;
  return qihe.benming?.v ?? 1.2;
}

export function monthXianghuo(
  ctx: CmdCtx,
  c = requireCultivate(ctx.s),
): { raw: number; capped: number; cap: number } {
  const followers = sharedNum(ctx, 'followers') / 4;
  const miao = table<Record<string, number>>(ctx, 'MIAO_COEFF')[String(c.miao)] ?? 1;
  const lingqi = table<{ v: number }[]>(ctx, 'LINGQI')[num(legacyOf(ctx.s).lingqi, 1)]?.v ?? 1;
  const health = hpRatio(ctx);
  let condition = 1;
  if (health < 0.33) condition = 0.4;
  else if (health < 0.66) condition = 0.7;
  if (legacyOf(ctx.s).templeBroken) condition = Math.min(condition, 0.6);
  let value = followers * sharedNum(ctx, 'piety', 1) * miao * lingqi * qiheMul(ctx, c) * condition;
  const upgrades = legacyOf(ctx.s).miaoUp;
  const luCount =
    upgrades && typeof upgrades === 'object' ? num((upgrades as Record<string, unknown>).lu) : 0;
  value *= 1 + 0.08 * luCount;
  const body = bodyDef(ctx, c);
  if (c.body === 'dao') value *= 1.5;
  if (body.both && isBoth(c)) value *= body.both;
  if (isBoth(c)) value *= 0.8;
  if (c.meditate) value *= 1.5;
  const arrears = Math.max(0, num(legacyOf(ctx.s).arrears));
  const fixed = table<{ arrearsFloor: number; arrearsStep: number }>(ctx, 'FIXED_COST');
  if (arrears) value *= Math.max(fixed.arrearsFloor, 1 - fixed.arrearsStep * arrears);
  const cap = pillar(ctx, c).need / 12;
  value *= 1 + clamp(num(effectOf(ctx, c).xianghuo), 0, 0.5);
  return { raw: value, capped: Math.min(value, cap), cap };
}

export function maxXianghuo(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  const rootCap = c.root ? (ROOT_XIANGHUO_CAP[c.root] ?? 2) : 2;
  const upgrades = legacyOf(ctx.s).miaoUp;
  const diCount =
    upgrades && typeof upgrades === 'object' ? num((upgrades as Record<string, unknown>).di) : 0;
  return Math.round(
    pillar(ctx, c).need * rootCap * (1 + 0.3 * diCount) * (1 + 0.15 * dArtLv(ctx, 'seal')),
  );
}

export function gainXiuwei(ctx: CmdCtx, value: number, c = requireCultivate(ctx.s)): number {
  if (!(value > 0)) return 0;
  value *= fateCultMul(ctx, c);
  c.xiuAcc += value;
  const whole = Math.floor(c.xiuAcc);
  if (whole <= 0) return 0;
  c.xiuAcc -= whole;
  const need = xrealm(ctx, c).need;
  const before = c.xiuwei;
  c.xiuwei = need ? Math.min(need, c.xiuwei + whole) : c.xiuwei + whole;
  return c.xiuwei - before;
}

export function gainXianghuo(ctx: CmdCtx, value: number, c = requireCultivate(ctx.s)): number {
  if (!(value > 0)) return 0;
  const before = c.xianghuo;
  c.xianghuo = Math.min(maxXianghuo(ctx, c), c.xianghuo + value);
  const gained = c.xianghuo - before;
  if (gained > 0) c.xianghuoQian += gained;
  return gained;
}

export function quenchDef(ctx: CmdCtx, c = requireCultivate(ctx.s)) {
  const list = table<{ name: string; hpMul: number; block: number }[]>(ctx, 'QUENCH');
  const level = clamp(c.quench, 0, list.length);
  return level > 0 ? (list[level - 1] ?? null) : null;
}

export function quenchHpMul(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  return quenchDef(ctx, c)?.hpMul ?? 1;
}

export function quenchBlock(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  return quenchDef(ctx, c)?.block ?? 0;
}

export function quenchNext(ctx: CmdCtx, c = requireCultivate(ctx.s)) {
  const list = table<
    {
      name: string;
      stones: number;
      herb: { id: string; n: number };
      hpMul: number;
      block: number;
    }[]
  >(ctx, 'QUENCH');
  const level = clamp(c.quench, 0, list.length);
  const def = list[level];
  if (!def) return null;
  const mul = bodyDef(ctx, c).quenchMul ?? 1;
  return {
    lv: level + 1,
    def,
    stones: Math.round(def.stones * mul),
    herbN: Math.round(def.herb.n * mul),
    herbId: def.herb.id,
  };
}

export function recalcCaps(ctx: CmdCtx, keepRatio: boolean, c = requireCultivate(ctx.s)): void {
  const legacy = legacyOf(ctx.s);
  const oldHp = Math.max(1, num(legacy.hpMax, 100));
  const oldMp = Math.max(1, num(legacy.mpMax, 100));
  const caps = table<Record<string, Record<string, number[]>>>(ctx, 'CAP_BASE');
  const line = isShen(c) && !hasXianLine(c) ? 'shen' : 'xian';
  const idx = line === 'shen' ? c.pillar : c.xRealm;
  const sub = line === 'shen' ? c.pos / 4 : c.xStage;
  const step = table<number>(ctx, 'CAP_STAGE_STEP');
  const base = (key: 'hp' | 'mp') => {
    const arr = caps[line]?.[key] ?? caps.xian?.[key] ?? [100];
    return Math.round((arr[clamp(idx, 0, arr.length - 1)] ?? 100) * (1 + step * sub));
  };
  const effect = effectOf(ctx, c);
  const hpMul = Math.max(
    0.1,
    quenchHpMul(ctx, c) * num(legacy.hpLuMul, 1) * num(legacy.hpPermMul, 1),
  );
  const mpMul = Math.max(
    0.1,
    (1 + clamp(num(effect.mpCap), 0, 0.5)) * num(legacy.mpLuMul, 1) * num(legacy.mpPermMul, 1),
  );
  legacy.hpMax = Math.max(1, Math.round((base('hp') + num(legacy.hpFlatBonus)) * hpMul));
  legacy.mpMax = Math.max(10, Math.round((base('mp') + num(legacy.mpFlatBonus)) * mpMul));
  legacy.mpGfMul = 1 + clamp(num(effect.mpCap), 0, 0.5);
  legacy.hpGfMul = 1;
  syncTitleLifeBonus(ctx);
  if (keepRatio) {
    legacy.hp = clamp(
      Math.round((num(legacy.hp) * num(legacy.hpMax)) / oldHp),
      0,
      num(legacy.hpMax),
    );
    legacy.mp = clamp(
      Math.round((num(legacy.mp) * num(legacy.mpMax)) / oldMp),
      0,
      num(legacy.mpMax),
    );
  } else {
    legacy.hp = Math.min(num(legacy.hp), num(legacy.hpMax));
    legacy.mp = Math.min(num(legacy.mp), num(legacy.mpMax));
  }
}

export function syncLifeBonus(ctx: CmdCtx, c = requireCultivate(ctx.s)): boolean {
  const want = num(effectOf(ctx, c).life);
  const old = c.lifeGfBonus;
  if (want === old) return false;
  if (c.lifeMax > 0) c.lifeMax = Math.max(20, c.lifeMax - old + want);
  c.lifeGfBonus = want;
  return true;
}

export function lifeStoppedShen(ctx: CmdCtx, c = requireCultivate(ctx.s)): boolean {
  return sharedNum(ctx, 'followers') >= (LIFE_STOP_FOLLOWERS[c.pillar] ?? 100) && c.xianghuo > 0;
}

export function needsAnchor(c: CultivateState): boolean {
  return (
    (isXian(c) && c.xRealm >= 5) || (isShen(c) && c.pillar >= 7) || (isBoth(c) && c.xRealm >= 5)
  );
}

export function followLimit(ctx: CmdCtx, c: CultivateState): number {
  const rows = table<{ max: number }[]>(ctx, 'FOLLOW_LIMIT');
  const t = clamp((c.pillar + c.pos / 3) / 2, 0, rows.length - 1);
  const lo = Math.floor(t);
  const hi = Math.min(rows.length - 1, lo + 1);
  if (lo === hi) return rows[lo]?.max ?? 0;
  const a = rows[lo]?.max ?? 1;
  const b = rows[hi]?.max ?? a;
  return Math.round(a * Math.pow(b / a, t - lo));
}

export function monthlyHeal(ctx: CmdCtx, c = requireCultivate(ctx.s)): number {
  const hp = sharedNum(ctx, 'hp');
  const hpMax = sharedNum(ctx, 'hpMax');
  if (hp <= 0) return 0;
  const ratio = hp / Math.max(1, hpMax);
  const healMul = ratio < 0.15 ? 0.35 : ratio < 0.35 ? 0.6 : ratio < 0.65 ? 0.85 : 1;
  const pct = [0.07, 0.06, 0.05, 0.04, 0.035, 0.03][clamp(c.xRealm, 0, 5)] ?? 0.03;
  let value = Math.round(hpMax * pct * healMul);
  if (c.meditate) value = Math.round(value * 1.8);
  const effect = effectOf(ctx, c);
  const heal = num(effect.heal) * (effect.heal ? gfProfMul(ctx, c) : 1);
  if (heal > 0) value = Math.round(value * (1 + heal));
  if (legacyOf(ctx.s).yuluHulu) value = Math.round(value * 1.4);
  if (c.body === 'dao') value = Math.round(value * 1.15);
  if (quenchBlock(ctx, c) > 0) value = Math.round(value * (1 + quenchBlock(ctx, c) * 2));
  if (!ctx.isolateWorld) value = Math.round(value * seasonFactors(ctx.s.meta).heal);
  return Math.max(1, value);
}

export function addGfProf(ctx: CmdCtx, amount: number, c = requireCultivate(ctx.s)): number {
  const id = c.gongfa[0];
  if (!id) return 0;
  const prof = legacyOf(ctx.s).gfProf;
  const map =
    prof && typeof prof === 'object' && !Array.isArray(prof)
      ? (prof as Record<string, unknown>)
      : (legacyOf(ctx.s).gfProf = {});
  const before = Math.max(0, Math.round(num(map[id])));
  const cap = GF_PROF_STEPS[GF_PROF_STEPS.length - 1] ?? 400;
  if (before >= cap) return 0;
  map[id] = Math.min(cap, before + Math.max(0, Math.round(amount)));
  const stepOf = (value: number) =>
    GF_PROF_STEPS.reduce((step, threshold, index) => (value >= threshold ? index : step), 0);
  const afterStep = stepOf(num(map[id]));
  if (afterStep > stepOf(before)) {
    const gongfa = getDaogong(ctx, c);
    emitLog(
      ctx,
      `《${gongfa.name}》于月下运转，已至「${GF_PROF_NAME[afterStep]}」。`,
      'good',
      'combat',
    );
  }
  return num(map[id]) - before;
}

function addLedger(legacy: Record<string, unknown>, label: string, amount: number): void {
  const ledger =
    legacy.ledger && typeof legacy.ledger === 'object' && !Array.isArray(legacy.ledger)
      ? (legacy.ledger as Record<string, unknown>)
      : (legacy.ledger = { income: [], expense: [] });
  const rows = Array.isArray(ledger.expense)
    ? (ledger.expense as unknown[])
    : (ledger.expense = []);
  rows.push({ label, amount });
}

function applyMaintenance(ctx: CmdCtx, c: CultivateState): void {
  const legacy = legacyOf(ctx.s);
  const fixed = table<{ caveBase: number; cavePerFacility: number; templeBase: number }>(
    ctx,
    'FIXED_COST',
  );
  const costs: { name: string; stones: number }[] = [];
  if (hasXianLine(c)) {
    const qi = table<{ v: number }[]>(ctx, 'LINGQI')[num(legacy.lingqi, 1)]?.v ?? 1;
    const cave =
      legacy.cave && typeof legacy.cave === 'object' && !Array.isArray(legacy.cave)
        ? (legacy.cave as Record<string, unknown>)
        : {};
    const facilities =
      cave.facilities && typeof cave.facilities === 'object' && !Array.isArray(cave.facilities)
        ? Object.keys(cave.facilities).length
        : 0;
    costs.push({
      name: '洞府维护',
      stones: Math.max(10, Math.round(fixed.caveBase * qi + fixed.cavePerFacility * facilities)),
    });
  }
  if (hasShenLine(c)) {
    const miao = table<Record<string, number>>(ctx, 'MIAO_COEFF')[String(c.miao)] ?? 1;
    costs.push({ name: '庙宇修缮', stones: Math.max(10, Math.round(fixed.templeBase * miao)) });
  }
  costs.push(...relationMaintenanceCosts(legacy));
  let unpaid = 0;
  for (const cost of companionMaintenanceCosts(legacy)) {
    if (cost.xianghuo) {
      if (num(legacy.xianghuo) >= cost.xianghuo)
        legacy.xianghuo = num(legacy.xianghuo) - cost.xianghuo;
      else {
        legacy.xianghuo = 0;
        unpaid += 1;
        emitLog(ctx, `${cost.name}没付上，气息跟着滞了一层。`, 'danger', 'trade');
      }
    } else costs.push({ name: cost.name, stones: cost.stones });
  }
  for (const cost of costs) {
    if (num(legacy.stones) >= cost.stones) {
      legacy.stones = num(legacy.stones) - cost.stones;
      addLedger(legacy, cost.name, cost.stones);
    } else {
      unpaid += 1;
      emitLog(ctx, `${cost.name}没付上，气息跟着滞了一层。`, 'danger', 'trade');
    }
  }
  if (unpaid) legacy.arrears = Math.min(9, num(legacy.arrears) + 1);
  else {
    if (legacy.arrears) emitLog(ctx, '欠账都清了，气机重新顺过来。', 'good', 'trade');
    legacy.arrears = 0;
  }
}

function afterMonthTally(ctx: CmdCtx): void {
  const legacy = legacyOf(ctx.s);
  const tally =
    legacy.tally && typeof legacy.tally === 'object' && !Array.isArray(legacy.tally)
      ? (legacy.tally as Record<string, unknown>)
      : (legacy.tally = {});
  tally.stones0 = num(legacy.stones) <= 0 ? num(tally.stones0) + 1 : 0;
  if (legacy.inDongtian) tally.dongtianMonth = num(tally.dongtianMonth) + 1;
  if (legacy.pillThisMonth) {
    tally.pillStreak = num(tally.pillStreak) + 1;
    legacy.pillThisMonth = false;
  } else {
    tally.pillStreak = 0;
  }
  const ledger =
    legacy.ledger && typeof legacy.ledger === 'object' && !Array.isArray(legacy.ledger)
      ? (legacy.ledger as Record<string, unknown>)
      : {};
  const income = Array.isArray(ledger.income)
    ? ledger.income.reduce((sum, row) => sum + (isObject(row) ? num(row.amount) : 0), 0)
    : 0;
  const expense = Array.isArray(ledger.expense)
    ? ledger.expense.reduce((sum, row) => sum + (isObject(row) ? num(row.amount) : 0), 0)
    : 0;
  const net = income - expense;
  if (net > num(tally.bestMonthNet)) tally.bestMonthNet = net;
  if (num(legacy.collapse) >= 3 && ctx.s.meta.phase === 'play')
    tally.collapseSurvive = num(tally.collapseSurvive) + 1;
  if (legacy.justBrokeEdge) {
    legacy.justBrokeEdge = false;
    tally.edgeBreak = num(tally.edgeBreak) + 1;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function settleMonth(ctx: CmdCtx): void {
  const meta = ctx.s.meta;
  meta.turn += 1;
  meta.month += 1;
  if (meta.month > 12) {
    meta.month = 1;
    meta.year += 1;
  }
  ctx.emit({ type: 'month', year: meta.year, month: meta.month, turn: meta.turn });
  if (ctx.s.domains.cultivate === undefined) return;
  const c = requireCultivate(ctx.s);
  if (!ctx.isolateWorld && meta.month === 1 && c.meditate) gainCultivationYearDaotrace(ctx);
  const legacy = legacyOf(ctx.s);
  legacy.ledger = { income: [], expense: [] };
  settleWorldMonth(ctx);
  if (!ctx.isolateWorld) {
    if (meta.month === 1) settleCaveYear(ctx);
    settleCaveMonth(ctx);
  }

  if (hasXianLine(c)) c.lastGain = Math.round(monthXiuwei(ctx, c) * 10) / 10;
  if (hasShenLine(c) && sharedNum(ctx, 'followers') > 0) {
    const loss = num(legacy.trustee) > 0 ? 0.003 : c.meditate ? 0.02 : 0.01;
    const adjusted = c.sanxuan === 'dou' ? loss * 0.8 : loss;
    legacy.followers = Math.max(0, Math.round(sharedNum(ctx, 'followers') * (1 - adjusted)));
    const limit = followLimit(ctx, c);
    if (limit && num(legacy.followers) > limit) legacy.followers = limit;
  }

  c.lifeStop = isShen(c) && lifeStoppedShen(ctx, c);
  if (needsAnchor(c)) {
    c.lifeStop = true;
    if (meta.month === 1) c.age += 1;
  } else if (c.lifeStop) {
    if (meta.month === 1) c.age += 1;
  } else if (meta.month === 1) {
    c.age += 1;
    if (c.age >= c.lifeMax) {
      if (effectOf(ctx, c).lifeStop && !c.lifeStopUsed) {
        c.lifeStopUsed = true;
        c.lifeMax = Math.max(c.age + 30, c.lifeMax);
        c.xiuwei = Math.max(0, Math.round(c.xiuwei * 0.5));
        emitLog(
          ctx,
          `寿元已尽。尸解之法自行运转，形蜕而神存 —— 寿元上限续至 ${c.lifeMax}，修为折半。`,
          'danger',
        );
        ctx.emit({ type: 'notice', text: '尸解 · 死生不复为形所囿', cls: 'good' });
      } else {
        ctx.s.meta.phase = 'dying';
        ctx.emit({ type: 'phase', from: 'play', to: 'dying' });
        ctx.emit({
          type: 'prompt',
          promptId: 'dying',
          title: '寿元耗尽。你在蒲团上坐着，直到风把道袍吹干。',
        });
        return;
      }
    }
  }

  if (sharedNum(ctx, 'hp') < sharedNum(ctx, 'hpMax') && sharedNum(ctx, 'hp') > 0) {
    legacy.hp = Math.min(sharedNum(ctx, 'hpMax'), sharedNum(ctx, 'hp') + monthlyHeal(ctx, c));
  }
  recalcCaps(ctx, true, c);
  syncLifeBonus(ctx, c);
  if (hasXianLine(c)) addGfProf(ctx, c.meditate ? 8 : 4, c);
  if (sharedNum(ctx, 'mp') < sharedNum(ctx, 'mpMax')) {
    legacy.mp = Math.min(
      sharedNum(ctx, 'mpMax'),
      sharedNum(ctx, 'mp') +
        Math.max(5 + c.xRealm * 3, Math.round(sharedNum(ctx, 'mpMax') * MONTH_MP_PCT)),
    );
  }
  applyMaintenance(ctx, c);
  afterMonthTally(ctx);
}

/** P2a 的唯一时间入口；没有修炼域的新手空壳仍只推进元字段。 */
export function advanceCultivationTime(ctx: CmdCtx, count: number): void {
  const c = ctx.s.domains.cultivate === undefined ? undefined : requireCultivate(ctx.s);
  for (let i = 0; i < count; i++) {
    if (c) {
      if (c.tribLock > 0) {
        c.tribLock -= 1;
        if (c.tribLock === 0) emitLog(ctx, '天劫余威散了，可以再试。');
      }
      if (c.kaiMaiXun > 0) {
        c.kaiMaiXun -= 1;
        if (c.kaiMaiXun === 0) emitLog(ctx, '开脉丹的药力散了，修炼收益复常。');
      }
    }
    ctx.s.meta.xun += 1;
    if (!ctx.isolateWorld) settleSpiritsXun(ctx);
    if (ctx.s.meta.xun >= XUN_PER_MONTH) {
      ctx.s.meta.xun = 0;
      settleMonth(ctx);
      if (ctx.s.meta.phase !== 'play') return;
    } else {
      ctx.emit({ type: 'xun', xun: ctx.s.meta.xun, turn: ctx.s.meta.turn });
    }
  }
}

export function formatNumber(value: number): string {
  const rounded = Math.round(Number(value) || 0);
  const abs = Math.abs(rounded);
  if (abs >= 100_000_000) return `${(rounded / 100_000_000).toFixed(2).replace(/\.?0+$/, '')} 亿`;
  if (abs >= 10_000) return `${(rounded / 10_000).toFixed(2).replace(/\.?0+$/, '')} 万`;
  if (abs >= 1000) return rounded.toLocaleString('en-US');
  return String(rounded);
}
