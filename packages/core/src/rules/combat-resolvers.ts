import type { CombatState, EffectState, FoeState } from '../state/combat.ts';
import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { table } from './cultivate.ts';
import { effectTicks, effectValue, hasEffect } from './combat-effects.ts';
import { COMBO_WINDOW_TICKS, GUARD_WINDOW_TICKS, withinClockWindow } from './combat-clock.ts';
import { DEFAULT_COMBAT_CAPS, clampGuard, clampShred, type CombatCaps } from './combat-caps.ts';
import { bodyCombatModifiers } from './body-root.ts';
import {
  artBonus,
  computePower,
  deflect,
  fateMul,
  gapMul,
  hpRatio,
  n,
  rec,
  shentongSpec,
  talBuffMul,
  type Row,
  type SkillSpec,
} from './combat-model.ts';

export interface CombatBalanceConfig {
  attackBase: number;
  skillBase: number;
  shiBase: number;
  talismanBase: number;
  deflectCap: number;
  observedMul: number;
  skillPowers: Record<string, number>;
}

const DEFAULT_COMBAT_BALANCE: CombatBalanceConfig = {
  attackBase: 0.19,
  skillBase: 0.21,
  shiBase: 0.18,
  talismanBase: 0.3,
  deflectCap: 0.55,
  observedMul: 1.6,
  skillPowers: {},
};

/** 从内容表 COMBAT_BALANCE 读取集中收拢的数值口径（contentDraw:false 时保留旧常量基线）。 */
export function combatBalanceOf(ctx: CmdCtx): CombatBalanceConfig {
  if (ctx.contentDraw === false) return DEFAULT_COMBAT_BALANCE;
  const raw = rec(ctx.c.COMBAT_BALANCE);
  const combat = rec(raw.combat);
  const powersRaw = rec(raw.skillPowers);
  const skillPowers: Record<string, number> = {};
  for (const [k, v] of Object.entries(powersRaw)) {
    const numVal = n(v);
    if (numVal > 0) skillPowers[k] = numVal;
  }
  return {
    attackBase: n(combat.attackBase, DEFAULT_COMBAT_BALANCE.attackBase),
    skillBase: n(combat.skillBase, DEFAULT_COMBAT_BALANCE.skillBase),
    shiBase: n(combat.shiBase, DEFAULT_COMBAT_BALANCE.shiBase),
    talismanBase: n(combat.talismanBase, DEFAULT_COMBAT_BALANCE.talismanBase),
    deflectCap: n(combat.deflectCap, DEFAULT_COMBAT_BALANCE.deflectCap),
    observedMul: n(combat.observedMul, DEFAULT_COMBAT_BALANCE.observedMul),
    skillPowers,
  };
}

export interface GapInput {
  gap: number;
  diff: number;
  gapCut: number;
}
export function calcGap(input: GapInput): { gap: number; mult: number } {
  const gap = Math.max(0, input.gap - input.gapCut);
  let mult = gapMul(gap).out;
  if (input.diff >= 2) mult = Math.min(mult, 0.75);
  else if (input.diff <= -2) mult = 1.3;
  return { gap, mult };
}

export interface ComboInput {
  name: string;
  kind: string;
  combat: CombatState;
  hpRatio: number;
  /** 当前动作开始时的逻辑拍；省略时读取 combat.clock。 */
  at?: number;
  prevSkillAt?: number;
  lastGuardAt?: number;
  /** @deprecated round 只供旧接口展示，不参与连招判定。 */
  prevRound?: number;
  /** @deprecated round 只供旧接口展示，不参与连招判定。 */
  round?: number;
  /** @deprecated 使用 lastGuardAt。 */
  lastGuardRound?: number;
}
export function resolveCombo(rows: Row[], input: ComboInput): Row | null {
  const c = input.combat;
  const at = input.at ?? n(c.clock);
  const prevSkillAt = input.prevSkillAt ?? c.prevSkillAt;
  const lastGuardAt = input.lastGuardAt ?? c.lastGuardAt;
  for (const row of rows) {
    const prevOk =
      (row.prev ? row.prev === c.prevSkillName : row.prevKind === input.kind) &&
      withinClockWindow(at, prevSkillAt, COMBO_WINDOW_TICKS);
    const curOk = row.cur ? row.cur === input.name : row.curKind === input.kind;
    if (!prevOk || !curOk) continue;
    const cond = row.cond;
    const ok =
      cond === 'foeBurn'
        ? hasEffect(c, 'foe', 'burn')
        : cond === 'foeWeaken'
          ? hasEffect(c, 'foe', 'weaken')
          : cond === 'foeShred'
            ? hasEffect(c, 'foe', 'shred')
            : cond === 'foeCalm'
              ? hasEffect(c, 'foe', 'calm')
              : cond === 'hpHigh'
                ? input.hpRatio > 0.7
                : cond === 'hpLow'
                  ? input.hpRatio < 0.5
                  : cond === 'wasGuard'
                    ? withinClockWindow(at, lastGuardAt, GUARD_WINDOW_TICKS) &&
                      hasEffect(c, 'me', 'defending')
                    : cond === 'seq';
    if (ok) return row;
  }
  return null;
}

export interface ShiInput {
  layers: number;
  foeMax: number;
  mult: number;
  shred: number;
  shredV: number;
  guard: number;
  buff: number;
}
export function resolveShi(input: ShiInput): { damage: number; guardConsumed: number } {
  let damage = Math.round(input.foeMax * 0.18 * input.layers * input.mult * input.buff);
  if (input.shred > 0) damage = Math.round(damage * (1 + input.shredV));
  if (input.guard > 0) damage = Math.round(damage * (1 - input.guard));
  return { damage, guardConsumed: input.guard };
}

export interface TalismanInput {
  id: string;
  ratio: number;
  foeMax: number;
  mult: number;
  fate: number;
  buff: number;
  realmMul: number;
  shred: number;
  shredV: number;
  guard: number;
  burn: number;
}
export interface TalismanResult {
  damage: number;
  guardConsumed: number;
  burnConsumed: number;
  note: string;
  effect: EffectState | null;
  kind: string;
  escape: boolean;
  interrupt: boolean;
  detonate: number;
}
export function resolveTalisman(row: Row, input: TalismanInput): TalismanResult {
  const kind = String(row.kind ?? '');
  const effect = rec(row.effect) as EffectState | null;
  const base: TalismanResult = {
    damage: 0,
    guardConsumed: 0,
    burnConsumed: 0,
    note: '',
    effect,
    kind,
    escape: kind === 'escape',
    interrupt: false,
    detonate: 0,
  };
  if (kind === 'atk') {
    let damage = Math.round(
      input.foeMax *
        Math.max(0.12, 0.3 * input.ratio) *
        n(row.v, 1) *
        input.mult *
        input.fate *
        input.buff *
        input.realmMul,
    );
    if (input.shred > 0) damage = Math.round(damage * (1 + input.shredV));
    if (input.guard > 0) damage = Math.round(damage * (1 - input.guard));
    let detonate = 0;
    if (row.el === 'thunder' && input.burn > 0) {
      detonate = effect?.type === 'detonate' ? 1.5 : 1;
      damage += Math.max(1, Math.round(input.foeMax * 0.05 * input.burn * detonate));
    }
    return {
      ...base,
      damage,
      guardConsumed: input.guard,
      burnConsumed: input.burn > 0 ? 1 : 0,
      detonate,
      interrupt: effect?.type === 'interrupt',
      note: `贴「${row.name}」`,
    };
  }
  return base;
}

export interface DamageInput {
  ratio: number;
  foeMax: number;
  base: number;
  mult: number;
  ke: number;
  atk: number;
  fate: number;
  buff: number;
  pre: number;
  deflect: number;
  observed: boolean;
  shred: number;
  shredV: number;
  guard: number;
  variance: number;
}
/**
 * 伤害结算。`caps` 可选，缺省用 DEFAULT_COMBAT_CAPS：
 * - `guard` 必须 clamp，否则 `guard > 1` 时 `1 - guard` 为负、伤害变负（会把敌方"打活"）；
 * - `shredV` 必须 clamp，否则内容表给一个大值就能无限增伤。
 * 保持纯函数：caps 由入参传入，不读全局、不改 ctx。
 */
export function resolveDamage(input: DamageInput, caps: CombatCaps = DEFAULT_COMBAT_CAPS): number {
  let raw =
    input.foeMax *
    input.base *
    input.ratio *
    input.mult *
    input.ke *
    (1 + input.atk) *
    input.fate *
    input.buff *
    input.pre;
  raw *= 1 - input.deflect;
  if (input.observed) raw *= 1.6;
  if (input.shred > 0) raw *= 1 + clampShred(input.shredV, caps);
  if (input.guard > 0) raw *= 1 - clampGuard(input.guard, caps);
  return Math.round(raw * input.variance);
}

export interface AttackContext {
  ctx: CmdCtx;
  combat: CombatState;
  foe: FoeState;
  mult: number;
  gap: number;
  markBefore: boolean;
  ratio: number;
  ke: number;
  hitBonus: number;
  beast: number;
  observed: boolean;
}
export interface AttackResult {
  damage: number;
  note: string;
  skill?: SkillSpec;
  combo?: Row | null;
  extra?: string;
  guardConsumed: number;
  observed: boolean;
}

export function resolveAttack(input: AttackContext): AttackResult {
  const { ctx, combat: c, foe } = input;
  const bal = combatBalanceOf(ctx);
  const common = {
    ratio: input.ratio,
    foeMax: foe.hpMax,
    mult: input.mult,
    ke: input.ke,
    atk: artBonus(ctx, 'atk') + input.beast,
    fate: fateMul(ctx, 'dmg'),
    buff: talBuffMul(c),
    deflect: input.observed
      ? 0
      : Math.min(bal.deflectCap, Math.max(0, deflect(ctx, c, 'foe') - input.hitBonus * 0.5)),
    observed: input.observed,
    shred: effectTicks(c, 'foe', 'shred'),
    shredV: effectValue(c, 'foe', 'shred', 0.2),
    guard: effectValue(c, 'foe', 'guard'),
    pre: 1,
    variance: 0.94 + ctx.rng.next() * 0.12,
  };
  return {
    damage: resolveDamage({ ...common, base: bal.attackBase }),
    note: '',
    guardConsumed: effectValue(c, 'foe', 'guard'),
    observed: false,
  };
}

export function resolveSkill(input: AttackContext, skill: SkillSpec, preFireMul = 1): AttackResult {
  const { ctx, combat: c, foe } = input;
  const bal = combatBalanceOf(ctx);
  const effect = rec(skill.effects);
  void effect;
  const pre = 1;
  const sure = skill.kind === 'thunder';
  const defl =
    sure || input.observed
      ? 0
      : Math.min(bal.deflectCap, Math.max(0, deflect(ctx, c, 'foe') - input.hitBonus * 0.5)) *
        (skill.kind === 'thunder' ? 0.5 : 1);
  const cult = requireCultivate(ctx.s);
  const body = table<Row[]>(ctx, 'BODIES').find((r) => r.id === cult.body) ?? {};
  const bodyMods = bodyCombatModifiers(ctx);
  let bodyMul = 1;
  if (skill.kind === 'fire') bodyMul = n(body.fire, 1);
  if (skill.kind === 'water') bodyMul *= bodyMods.waterFirstMul;
  if (skill.kind === 'sword') bodyMul *= bodyMods.swordMul;
  if (body.keFloor) bodyMul *= 1.05;
  const g = table<Row[]>(ctx, 'GONGFA').find((r) => r.id === rec(ctx.s.domains.cultivate).daogong);
  const tiers: Record<string, number> = { huang: 1, xuan: 1.1, di: 1.22, tian: 1.36, xian: 1.55 };
  const gongfaMul = 1 + (tiers[String(g?.tier)] ?? 1 - 1) * 0.5;
  const combo = resolveCombo(table<Row[]>(ctx, 'COMBOS'), {
    name: skill.name,
    kind: skill.kind,
    combat: c,
    hpRatio: hpRatio(ctx),
  });
  const fx = rec(combo?.fx);
  const power = bal.skillPowers[skill.id];
  const baseDamageRatio = power ? power / 100 : bal.skillBase * skill.mul;
  let damage = resolveDamage({
    ratio: input.ratio,
    foeMax: foe.hpMax,
    base: baseDamageRatio,
    mult: input.mult,
    ke: input.ke,
    atk: artBonus(ctx, 'atk') + input.beast,
    fate:
      fateMul(ctx, 'dmg') *
      (skill.kind === 'sword' ? fateMul(ctx, 'sword') : 1) *
      (rec(rec(ctx.s.domains.meta).benming).form === 'sword' && skill.kind === 'sword' ? 1.12 : 1) *
      (rec(rec(ctx.s.domains.meta).benming).form === 'banner' &&
      (hasEffect(c, 'foe', 'burn') || hasEffect(c, 'foe', 'poison'))
        ? 1.15
        : 1),
    buff: talBuffMul(c),
    pre: pre * preFireMul * bodyMul * gongfaMul * n(fx.mul, 1),
    deflect: defl,
    observed: input.observed,
    shred: effectTicks(c, 'foe', 'shred'),
    shredV: effectValue(c, 'foe', 'shred', 0.2),
    guard: effectValue(c, 'foe', 'guard'),
    variance: 0.94 + ctx.rng.next() * 0.12,
  });
  if (fx.deflZero) damage = Math.round(damage / Math.max(0.001, 1 - defl));
  if (fx.burnBurst && hasEffect(c, 'foe', 'burn'))
    damage += Math.max(
      1,
      Math.round(
        foe.hpMax *
          0.05 *
          effectTicks(c, 'foe', 'burn') *
          effectValue(c, 'foe', 'burn', 1) *
          n(fx.burnBurst),
      ),
    );
  else if (skill.kind === 'thunder' && hasEffect(c, 'foe', 'burn'))
    damage += Math.max(1, Math.round(foe.hpMax * 0.05 * effectTicks(c, 'foe', 'burn')));
  return {
    damage,
    note: combo ? `「${combo.name}」${combo.text}` : `「${skill.name}」`,
    skill,
    combo,
    guardConsumed: effectValue(c, 'foe', 'guard'),
    observed: false,
  };
}

export function resolveShentong(input: AttackContext, name: string): AttackResult {
  const { ctx, combat: c, foe } = input;
  const sp = shentongSpec(ctx, name);
  const stance = c.stance;
  const pz = stance === 'pianzhi' ? 1.2 : 1;
  const tier = rec(
    table<Row[]>(ctx, 'GONGFA').find((r) => r.id === rec(ctx.s.domains.cultivate).daogong),
  ).tier;
  const tierMul =
    ({ huang: 1, xuan: 1.1, di: 1.22, tian: 1.36, xian: 1.55 } as Record<string, number>)[
      String(tier)
    ] ?? 1;
  const six = stance === 'sixiang' ? 1 + (tierMul - 1) * 0.5 : 1;
  const damage = Math.round(
    foe.hpMax *
      Math.max(0.13, 0.26 * input.ratio) *
      sp.mul *
      n(sp.variantAdj, 1) *
      pz *
      six *
      input.mult *
      input.ke *
      (1 + artBonus(ctx, 'atk')) *
      fateMul(ctx, 'dmg') *
      talBuffMul(c),
  );
  return { damage, note: `神通「${name}」`, guardConsumed: 0, observed: false };
}

export function resolveFavor(input: AttackContext, weight: number, power: number): number {
  const ratio = Math.min(
    2,
    Math.max(
      0.2,
      Math.sqrt(Math.max(computePower(input.ctx) * 0.55, power) / Math.max(1, input.foe.power)),
    ),
  );
  return Math.max(
    1,
    Math.round(
      input.foe.hpMax *
        Math.max(0.08, 0.15 * ratio) *
        Math.max(1, weight) *
        0.6 *
        (1 - effectValue(input.combat, 'foe', 'guard')),
    ),
  );
}

export function actionRows(ctx: CmdCtx): Row[] {
  return table<Row[]>(ctx, 'SKILLS');
}
export function damageNote(note: string, damage: number): string {
  return note ? `${note}；造成 ${damage}` : `造成 ${damage}`;
}
