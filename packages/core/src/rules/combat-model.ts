import type { CmdCtx } from '../engine/ctx.ts';
import { fateAdd as sharedFateAdd, fateMul as sharedFateMul } from './fate.ts';
import { requireCultivate } from '../state/cultivate.ts';
import type { CombatState, FoeState } from '../state/combat.ts';
import { gameView } from '../state/view.ts';
import { clamp, num, optionalTable, table } from './base.ts';
import { GONGFA_EFFECTS, quenchBlock } from './cultivate.ts';
import { wornTitleBonuses } from './bonus.ts';
import { daotraceMultiplier } from './daotrace.ts';
import { resonanceBonus } from './codex.ts';
import { relicMultiplier } from './relics.ts';
import { spiritCombatModifiers } from './spirits.ts';
import { battleAtkBonus } from './combat-bonus.ts';

export interface Row {
  [key: string]: unknown;
}
export interface SkillSpec extends Row {
  id: string;
  name: string;
  cost: number;
  mul: number;
  kind: string;
  lvl?: string;
  effects?: Row[];
  hpCostPct?: number;
  natalDmg?: number;
  fromGongfa?: boolean;
}
export interface ShentongSpec extends Row {
  name: string;
  mul: number;
  cost: number;
  costBase: number;
  parts: string[];
  variant?: string;
  variantAdj?: number;
  variantHits?: number;
  temper?: string;
}

export function rec(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}
export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
export function n(value: unknown, fallback = 0): number {
  return num(value, fallback);
}
export function view(ctx: CmdCtx): Record<string, unknown> {
  return gameView(ctx.s);
}
export function vnum(ctx: CmdCtx, key: string, fallback = 0): number {
  return n(view(ctx)[key], fallback);
}
export function setv(ctx: CmdCtx, key: string, value: unknown): void {
  view(ctx)[key] = value;
}
export function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' | 'combo' = ''): void {
  ctx.emit({ type: 'log', cat: 'combat', text, cls });
}
export function notice(ctx: CmdCtx, text: string): void {
  ctx.emit({ type: 'notice', text, cls: 'danger' });
}
export function pick<T>(rows: T[], rng: () => number): T {
  return rows[Math.floor(rng() * rows.length)] ?? (rows[0] as T);
}

export function isShen(ctx: CmdCtx): boolean {
  const c = requireCultivate(ctx.s);
  return c.cultivation !== 'xian';
}
export function rankBase(ctx: CmdCtx): number[] {
  const rows = table<Row[]>(ctx, 'XIAN_REALMS');
  const out = [0];
  rows.forEach((r, i) => {
    out.push((out[i] ?? 0) + Math.max(1, arr(r.stages).length || 1));
  });
  return out;
}
export function positionRank(ctx: CmdCtx): number {
  const c = requireCultivate(ctx.s);
  if (isShen(ctx)) return c.pillar * 4 + c.pos;
  const base = rankBase(ctx);
  return (base[clamp(c.xRealm, 0, base.length - 1)] ?? 0) + clamp(c.xStage, 0, 99);
}
export function realmIdxRank(ctx: CmdCtx, rank: number): number {
  rank = Math.max(0, Math.round(rank));
  if (isShen(ctx)) return clamp(Math.floor(rank / 4), 0, 7);
  const base = rankBase(ctx);
  let idx = 0;
  base.forEach((v, i) => {
    if (rank >= v) idx = i;
  });
  return idx;
}
export function combatRank(ctx: CmdCtx, c: CombatState): number {
  const cult = requireCultivate(ctx.s);
  const guowei = rec(cult.guowei);
  const guoweiRank =
    cult.xRealm >= 4 && guowei.rank
      ? ({ 余位: 0, 闰位: 1, 正统: 2, 至尊: 3 }[String(guowei.rank)] ?? 0)
      : 0;
  return positionRank(ctx) + (c.rankUp ? (isShen(ctx) ? 4 : 1) : 0) + guoweiRank;
}
export function combatGap(ctx: CmdCtx, c: CombatState): number {
  const foe = rec(c.foe) as unknown as FoeState;
  return realmIdxRank(ctx, foe.rank) - realmIdxRank(ctx, combatRank(ctx, c));
}
export function gapMul(gap: number): { out: number; inc: number } {
  if (gap >= 2) return { out: 0.15, inc: 1.6 };
  if (gap >= 1) return { out: 0.45, inc: 1.6 };
  if (gap <= -2) return { out: 1.3, inc: 0.35 };
  if (gap <= -1) return { out: 1.3, inc: 0.35 };
  return { out: 1, inc: 1 };
}
export function hpRatio(ctx: CmdCtx): number {
  const max = vnum(ctx, 'hpMax');
  return max > 0 ? clamp(vnum(ctx, 'hp') / max, 0, 1) : 0;
}
export function bodyDef(ctx: CmdCtx): Row {
  const rows = table<Row[]>(ctx, 'BODIES');
  // R1 旁路：负面体质来自 CREATION_EXTRA，与 BODIES 同口径合并（旧 id 不受影响）。
  // 直读 ctx.c：裁剪内容（测试夹具）没有该表时不应抛 CoreError。
  const raw = ctx.c.CREATION_EXTRA;
  const extra = Array.isArray(raw) ? (raw as Row[]).filter((row) => row.kind === 'body') : [];
  return (
    [...rows, ...extra].find((r) => r.id === requireCultivate(ctx.s).body) ??
    rows[rows.length - 1] ??
    {}
  );
}
export function rootPowerMul(ctx: CmdCtx): number {
  const c = requireCultivate(ctx.s);
  const roots: Record<string, { pow: number; concentration: number }> = {
    heaven: { pow: 1.12, concentration: 1.1 },
    earth: { pow: 1.06, concentration: 1.05 },
    true_: { pow: 1.02, concentration: 1 },
    pseudo: { pow: 0.96, concentration: 0.92 },
    mutate: { pow: 1.06, concentration: 1.08 },
  };
  const root = roots[c.root ?? ''];
  if (!root) return 1;
  let mul = root.pow * root.concentration;
  const need = n(table<Record<string, Row>>(ctx, 'ROOTS')[c.root ?? '']?.els, 1);
  if (need > 0 && c.rootEls.length < need) mul *= 0.94 + 0.06 * (c.rootEls.length / need);
  return mul;
}
export function artBonus(ctx: CmdCtx, kind: string): number {
  const equipped = rec(view(ctx).equipped);
  const rows = table<Row[]>(ctx, 'ARTIFACT_EXT');
  let value = 0;
  for (const id of Object.values(equipped)) {
    const art = rows.find((r) => r.id === id);
    value += n(rec(art?.bonus)[kind]);
  }
  return value;
}
export function keMul(ctx: CmdCtx, my: unknown, foe: unknown): number {
  if (!my || !foe) return 1;
  const elements = table<Record<string, Row>>(ctx, 'ELEMENTS');
  const me = elements[String(my)];
  if (!me) return 1;
  if (me.ke === foe) return 1.3;
  if (elements[String(foe)]?.ke === my) return 0.85;
  return 1;
}
export function fateMul(ctx: CmdCtx, kind: string): number {
  return sharedFateMul(view(ctx), kind);
}
export function fateAdd(ctx: CmdCtx, kind: string): number {
  return sharedFateAdd(view(ctx), kind === 'defl' ? 'deflect' : kind);
}
export function gongfaEffect(ctx: CmdCtx): Row {
  const gongfa = table<Row[]>(ctx, 'GONGFA').find((r) => r.id === requireCultivate(ctx.s).daogong);
  return { ...(GONGFA_EFFECTS[String(gongfa?.id ?? '')] ?? {}) };
}
export function stParts(ctx: CmdCtx, name: string): string[] {
  const kinds = rec(view(ctx).stKind);
  const marked = /（([命术身目]+)）/.exec(name)?.[1];
  let kind = String(kinds[name] ?? marked ?? '');
  if (!kind) {
    let h = 0;
    for (const char of name) h = (h * 31 + char.charCodeAt(0)) % 9973;
    kind = ['命', '术', '身', '目'][h % 4] ?? '术';
  }
  const specs = shentongBase();
  const parts = [...new Set([...kind].filter((p) => specs[p]))];
  return parts.length ? parts : ['术'];
}
export function shentongBase(): Record<string, Row> {
  return {
    命: { mul: 1.85, cost: 45, kindName: '命神通' },
    术: { mul: 1.55, cost: 40, kindName: '术神通' },
    身: { mul: 1.15, cost: 30, kindName: '身神通' },
    目: { mul: 1.3, cost: 35, kindName: '目神通' },
  };
}
export function shentongVariant(ctx: CmdCtx, name: string): string {
  const cache = rec(view(ctx).stVariant);
  if (cache[name]) return String(cache[name]);
  const daotong = requireCultivate(ctx.s).daotong;
  const groups = table<Record<string, string[]>>(ctx, 'DAOTONG');
  const key = Object.keys(groups).find((k) => groups[k]?.includes(daotong ?? '')) ?? '';
  const src = stParts(ctx, name)[0] + '|' + key + '|' + name.replace(/（[^）]*）/g, '').slice(0, 2);
  let h = 7;
  for (const char of src) h = (h * 31 + char.charCodeAt(0)) % 9973;
  const variant = ['lianji', 'chuanto', 'chixu', 'fanzhuan', 'kongzhi'][h % 5] ?? 'lianji';
  cache[name] = variant;
  setv(ctx, 'stVariant', cache);
  return variant;
}
export function shentongCost(ctx: CmdCtx, name: string): number {
  const base = shentongBase();
  const parts = stParts(ctx, name);
  const costBase =
    parts.length === 1
      ? n(base[parts[0] ?? '术']?.cost)
      : Math.round(parts.reduce((sum, part) => sum + n(base[part]?.cost), 0) * 0.7);
  const temperRows = table<Record<string, Row>>(ctx, 'DAOTONG_TEMPER');
  const temperRow = Object.values(temperRows).find((r) =>
    arr(r.daotong).includes(requireCultivate(ctx.s).daotong),
  );
  return Math.max(5, costBase + n(temperRow?.cost));
}

export function shentongSpec(ctx: CmdCtx, name: string): ShentongSpec {
  const base = shentongBase();
  const parts = stParts(ctx, name);
  const single = base[parts[0] ?? '术'] ?? base.术 ?? {};
  const costBase = shentongCost(ctx, name);
  let mul =
    parts.length === 1 ? n(single.mul) : Math.max(...parts.map((p) => n(base[p]?.mul))) * 1.1;
  const temperRows = table<Record<string, Row>>(ctx, 'DAOTONG_TEMPER');
  const temperRow = Object.values(temperRows).find((r) =>
    arr(r.daotong).includes(requireCultivate(ctx.s).daotong),
  );
  const temper = temperRow
    ? String(Object.keys(temperRows).find((k) => temperRows[k] === temperRow) ?? '')
    : undefined;
  if (temperRow) mul += n(temperRow.mul);
  const variant = shentongVariant(ctx, name);
  const adj =
    (
      { lianji: 1.24, chuanto: 0.85, chixu: 0.6, fanzhuan: 0.9, kongzhi: 0.8 } as Record<
        string,
        number
      >
    )[variant] ?? 1;
  return {
    name,
    parts,
    mul,
    cost: Math.max(5, costBase + n(temperRow?.cost)),
    costBase,
    temper,
    variant,
    variantAdj: adj,
    variantHits: variant === 'lianji' ? 2 : 1,
  };
}
export function skillSpec(ctx: CmdCtx, name: string): SkillSpec | null {
  // 扩展表优先：SKILL_EXT 承载 P1 新增流派招，legacy SKILLS 是深冻结基线不可改。
  // 扩展表是可选增强（旧内容包 / 精简测试桩没有它），缺失时直接回退不报错。
  const ext = optionalTable<Row[]>(ctx, 'SKILL_EXT') ?? [];
  const extFound = ext.find((r) => r.name === name || r.id === name);
  if (extFound) return extFound as unknown as SkillSpec;
  const rows = table<Row[]>(ctx, 'SKILLS');
  const found = rows.find((r) => r.name === name);
  if (found) return found as unknown as SkillSpec;
  const costs: Record<string, number> = { huang: 25, xuan: 30, di: 40, tian: 50, xian: 60 };
  const muls: Record<string, number> = { huang: 1.35, xuan: 1.5, di: 1.7, tian: 1.9, xian: 2.1 };
  const kinds: Record<string, string> = {
    metal: 'sword',
    fire: 'fire',
    water: 'water',
    wood: 'wood',
    earth: 'earth',
    thunder: 'thunder',
    ice: 'water',
  };
  const g = table<Row[]>(ctx, 'GONGFA').find((r) => r.role === 'fa' && r.name === name);
  return g
    ? ({
        ...g,
        id: 'fa:' + g.id,
        cost: costs[String(g.tier)] ?? 30,
        mul: muls[String(g.tier)] ?? 1.4,
        kind: kinds[String(g.el)] ?? 'normal',
        fromGongfa: true,
      } as SkillSpec)
    : null;
}
export function deflect(ctx: CmdCtx, c: CombatState, side: 'foe' | 'me'): number {
  const gap = combatGap(ctx, c);
  const foe = rec(c.foe);
  let d = 0.15;
  if (side === 'foe') {
    d += clamp(gap * 0.05, -0.1, 0.15);
    if (foe.trait === 'veteran') d += 0.1;
    else if (foe.trait === 'brute') d -= 0.08;
  } else {
    d +=
      artBonus(ctx, 'body') +
      clamp(-gap * 0.05, -0.1, 0.15) +
      quenchBlock(ctx) +
      n(gongfaEffect(ctx).ward);
  }
  return clamp(d + (side === 'me' ? fateAdd(ctx, 'defl') : 0), 0.05, 0.55);
}
export function computePower(ctx: CmdCtx): number {
  const c = requireCultivate(ctx.s);
  const equipped = arr(view(ctx).stEquip);
  const all = c.shenTong;
  const sts = equipped.length ? all.filter((name) => equipped.includes(name)) : all;
  const kinds = new Set(sts.flatMap((name) => stParts(ctx, name)));
  const diversity = kinds.size >= 4 ? 1.2 : kinds.size === 3 ? 1.12 : kinds.size === 2 ? 1.05 : 1;
  const sd = clamp(0.8 + sts.length * 0.05, 0.8, 2) * diversity;
  const ratio = hpRatio(ctx);
  const state =
    ratio < 0.33 ? (isShen(ctx) ? 0.4 : 0.55) : ratio < 0.66 ? 0.7 : vnum(ctx, 'mp') <= 0 ? 0.6 : 1;
  let base: number;
  if (isShen(ctx)) {
    const p = table<Row[]>(ctx, 'PILLARS')[c.pillar] ?? {};
    base =
      n(p.power) *
      ([1, 1.15, 1.3, 1.45][c.pos] ?? 1) *
      state *
      (vnum(ctx, 'templeBroken') ? 0.8 : 1) *
      sd;
    const dArt = rec(view(ctx).dArt);
    base *= 1 + n(dArt.seal) * 0.12;
  } else {
    const r = table<Row[]>(ctx, 'XIAN_REALMS')[c.xRealm] ?? {};
    base = n(r.power);
    if (n(r.idx) === 0 && c.xStage < 5) base = 5;
    if (n(r.idx) === 1) base = 25 + c.xStage * 2;
    if (n(r.idx) === 2) base = { 黄基: 80, 玄基: 90, 地基: 105, 天基: 125 }[String(c.xianji)] ?? 80;
    if (n(r.idx) === 3) base = 350 * Math.pow(1.15, sts.length);
    if (n(r.idx) === 4)
      base = c.guowei
        ? n(table<Record<string, Row>>(ctx, 'GUOWEI_RANK')[String(rec(c.guowei).rank)]?.power, 450)
        : 450;
    if (n(r.idx) >= 5) base = 6000;
    base *= state * sd * rootPowerMul(ctx);
  }
  const power = wornTitleBonuses(ctx).power;
  const spirit = spiritCombatModifiers(ctx);
  const daotrace = c.daotong ? daotraceMultiplier(ctx, c.daotong) : 1;
  const resonance = 1 + resonanceBonus(ctx).power;
  const relic = relicMultiplier(view(ctx).relics, 'dmg');
  // W4-4 / W6-3：灵兽当前形态与六部天将的加成折进同一乘区，仍封顶 4。
  const battle = 1 + battleAtkBonus(ctx);
  const multiplier = Math.min(
    4,
    daotrace * resonance * relic * Math.max(0, 1 + power.pct) * spirit.powerMultiplier * battle,
  );
  return Math.max(
    1,
    Math.round((base * n(bodyDef(ctx).pow, 1) + power.flat + spirit.powerBonus) * multiplier),
  );
}
export function randomCombatLine(ctx: CmdCtx, key: string): string {
  const rows = table<Record<string, string[]>>(ctx, 'COMBAT_TEXT');
  return pick(rows[key] ?? [], ctx.rng.next);
}
export function talBuffMul(c: CombatState): number {
  const buff = arr(rec(c.effects).me)
    .map(rec)
    .find((effect) => effect.type === 'talBuff');
  return buff ? 1 + n(buff.value, n(buff.v)) : 1;
}
export function burnTick(c: CombatState): number {
  const foe = rec(c.foe);
  const burn = arr(rec(c.effects).foe)
    .map(rec)
    .find((effect) => effect.type === 'burn');
  return burn ? Math.max(1, Math.round(n(foe.hpMax) * 0.045 * n(burn.mul, 1))) : 0;
}
