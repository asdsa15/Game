import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { clamp, table } from './cultivate.ts';
import {
  arr,
  artBonus,
  fateMul,
  gongfaEffect,
  isShen,
  log,
  n,
  notice,
  randomCombatLine,
  rec,
  setv,
  shentongSpec,
  skillSpec,
  talBuffMul,
  vnum,
  view,
} from './combat-model.ts';
import { gainSkillDaotrace } from './combat-daotrace.ts';
import { clampHealBonus, combatCaps } from './combat-caps.ts';
import { beastSurgeBonus } from './beast-passive.ts';
import { advanceRootCombo } from './body-root.ts';
import { resolveDamage, resolveShentong, resolveSkill } from './combat-resolvers.ts';
import {
  applyEffect,
  beastBonus,
  consumeEffect,
  effectTicks,
  effectValue,
  hasEffect,
  reduceEffectTicks,
  removeEffect,
  settleLose,
} from './combat-effects.ts';

export interface CombatActionResult {
  damage: number;
  note: string;
  accepted?: boolean;
  ended?: boolean;
  skillName?: string;
  combo?: boolean;
}

export interface CombatActionContext {
  ctx: CmdCtx;
  c: CombatState;
  foe: FoeState;
  gapRaw: number;
  gap: { gap: number; mult: number };
  ratio: number;
  ke: number;
  hitBonus: number;
  markBefore: boolean;
  common: {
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
  };
}

const REJECTED: CombatActionResult = { damage: 0, note: '', accepted: false };

function skillAllowlistBlockReason(ctx: CmdCtx, skill: Record<string, unknown>): string | null {
  if (ctx.isolateWorld) return null;
  const raw = ctx.c.SKILL_ALLOWLIST;
  const allowlist = Array.isArray(raw) ? raw : [];
  if (!allowlist.length) return null;
  const cultivate = requireCultivate(ctx.s);
  const daotong = String(cultivate.daotong ?? '');
  if (!daotong) return null;
  const mentioned = allowlist.some((value) => {
    const row = rec(value);
    return [row.skill, row.id].some((id) => id === skill.id || id === skill.name);
  });
  if (skill.fromGongfa !== true && !mentioned) return null;
  const turn = cultivate.xRealm + 1;
  const allowed = allowlist.some((value) => {
    const row = rec(value);
    return (
      [row.skill, row.id].some((id) => id === skill.id || id === skill.name) &&
      n(row.turn) === turn &&
      String(row.daotong ?? '') === daotong
    );
  });
  return allowed ? null : `此术法尚不在 ${turn} 转·${daotong || '无道脉'} 的白名单中`;
}

function preBoost(ctx: CmdCtx): number {
  const pre = rec(view(ctx).preBuff);
  if (!n(pre.boost)) return 1;
  const value = 1 + n(pre.boost);
  pre.boost = 0;
  setv(ctx, 'preBuff', pre);
  return value;
}

export function executeAttack(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, gapRaw, gap, ratio, ke, hitBonus } = ac;
  const pre = preBoost(ctx);
  const sure = !!rec(view(ctx).preBuff).sureHit;
  if (sure) {
    const p = rec(view(ctx).preBuff);
    p.sureHit = false;
    setv(ctx, 'preBuff', p);
  }
  const observed = hasEffect(c, 'me', 'observed') || sure;
  let damage = resolveDamage({
    ratio,
    foeMax: foe.hpMax,
    base: 0.19,
    mult: gap.mult,
    ke,
    atk: artBonus(ctx, 'atk') + beastBonus(ctx),
    fate: fateMul(ctx, 'dmg'),
    buff: talBuffMul(c),
    pre,
    deflect: observed
      ? 0
      : clamp(
          0.15 +
            clamp(gapRaw * 0.05, -0.1, 0.15) +
            (foe.trait === 'veteran' ? 0.1 : foe.trait === 'brute' ? -0.08 : 0) -
            hitBonus * 0.5,
          0,
          0.55,
        ),
    observed,
    shred: effectTicks(c, 'foe', 'shred'),
    shredV: effectValue(c, 'foe', 'shred', 0.2),
    guard: effectValue(c, 'foe', 'guard'),
    variance: 0.94 + ctx.rng.next() * 0.12,
  });
  // W4-4 兴浪：蛟龙三阶显化态首击伤害 +20%，一场只用一次；黄金路径不写标记。
  const surge = ctx.contentDraw === false ? 0 : beastSurgeBonus(ctx, c);
  if (surge > 0) {
    damage = Math.round(damage * (1 + surge));
    c.beastSurgeUsed = true;
    log(ctx, '蛟龙腾身，卷起一道浪头，随你这一击压了过去。', 'combo');
  }
  const counter = consumeEffect(c, 'foe', 'counter');
  if (counter > 0) {
    setv(
      ctx,
      'hp',
      Math.max(0, vnum(ctx, 'hp') - Math.max(1, Math.round(vnum(ctx, 'hpMax') * 0.08 * counter))),
    );
    log(ctx, '他反击架势未散，你普攻遭反噬。', 'danger');
    if (vnum(ctx, 'hp') <= 0) {
      settleLose(ctx, c);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
  }
  removeEffect(c, 'foe', 'guard');
  removeEffect(c, 'me', 'observed');
  return {
    damage,
    note: observed ? '看破了破绽，' + randomCombatLine(ctx, 'pHit') : randomCombatLine(ctx, 'pHit'),
    accepted: true,
  };
}

export function executeSkill(ac: CombatActionContext, arg: unknown): CombatActionResult {
  const { ctx, c, common } = ac;
  const name = decodeURIComponent(String(arg ?? ''));
  const skill = skillSpec(ctx, name);
  if (!skill) return REJECTED;
  const allowlistBlock = skillAllowlistBlockReason(ctx, skill);
  if (allowlistBlock) {
    notice(ctx, allowlistBlock);
    return REJECTED;
  }
  // 术法每场次数（SKILLS.uses）：表里不写即不限次，保持旧内容包行为。
  // 计数存 stUsed['skill:<name>']，与神通的 stUsed[<name>] 键空间分开。
  // 次数表独立于 SKILLS（SKILLS 是 legacy deepEqual 基线，不能加字段），按名字关联。
  const usesCap = n(
    table<Record<string, unknown>[]>(ctx, 'SKILL_USES').find(
      (row) => String(row.name) === skill.name,
    )?.uses,
    0,
  );
  const usedKey = 'skill:' + skill.name;
  const usedCount = n(rec(c.stUsed)[usedKey], 0);
  if (usesCap > 0 && usedCount >= usesCap) {
    notice(ctx, `${skill.name}本场已用尽（限 ${usesCap} 次）`);
    return REJECTED;
  }
  let cost = skill.cost;
  const saved = hasEffect(c, 'me', 'mpSave');
  if (saved) cost = Math.max(0, Math.round(cost * 0.5));
  if (hasEffect(c, 'me', 'lock')) cost = Math.round(cost * 1.3);
  if (vnum(ctx, 'mp') < cost) {
    notice(ctx, `灵力不足（需 ${cost}）`);
    return REJECTED;
  }
  if (saved) consumeEffect(c, 'me', 'mpSave');
  setv(ctx, 'mp', vnum(ctx, 'mp') - cost);
  if (skill.kind === 'blood')
    setv(ctx, 'hp', Math.max(1, vnum(ctx, 'hp') - Math.round(vnum(ctx, 'hpMax') * 0.1)));
  if (skill.hpCostPct)
    setv(
      ctx,
      'hp',
      Math.max(1, vnum(ctx, 'hp') - Math.round(vnum(ctx, 'hpMax') * skill.hpCostPct)),
    );
  if (skill.natalDmg && view(ctx).benming) {
    const b = rec(view(ctx).benming);
    b.dmg = n(b.dmg) + skill.natalDmg;
    setv(ctx, 'benming', b);
  }
  let fireMul = 1;
  let fireNote = '';
  if (skill.kind === 'fire') {
    const pre = rec(view(ctx).preBuff);
    if (n(pre.fire) > 0) {
      fireMul = 1 + n(pre.fire);
      pre.fire = 0;
      setv(ctx, 'preBuff', pre);
      fireNote = '（火云符加成）';
    }
  }
  if (usesCap > 0) c.stUsed = { ...rec(c.stUsed), [usedKey]: usedCount + 1 };
  const resolved = resolveSkill(common, skill, fireMul);
  const rootCombo = advanceRootCombo(ctx, c, skill.kind);
  if (rootCombo.extraMul !== 1) {
    resolved.damage = Math.round(resolved.damage * rootCombo.extraMul);
  }
  const fx = rec(resolved.combo?.fx);
  if (fx.shredV)
    applyEffect(ctx, c, 'foe', { type: 'shred', turns: n(fx.shredTurns, 3), v: n(fx.shredV) });
  if (fx.slowTurns) applyEffect(ctx, c, 'foe', { type: 'slow', turns: n(fx.slowTurns) });
  if (fx.interrupt) applyEffect(ctx, c, 'foe', { type: 'interrupt' });
  if (fx.dodge) applyEffect(ctx, c, 'me', { type: 'dodge' });
  if (fx.burnBurst && hasEffect(c, 'foe', 'burn')) removeEffect(c, 'foe', 'burn');
  else if (skill.kind === 'thunder' && hasEffect(c, 'foe', 'burn'))
    reduceEffectTicks(c, 'foe', 'burn');
  const brokeGuard = hasEffect(c, 'foe', 'guard');
  removeEffect(c, 'foe', 'guard');
  if (brokeGuard) applyEffect(ctx, c, 'foe', { type: 'shred', turns: 2, v: 0.2 });
  for (const ef of skill.effects ?? []) {
    if (ef.type === 'guard') {
      applyEffect(ctx, c, 'me', { type: 'defending', source: skill.name });
      continue;
    }
    applyEffect(ctx, c, 'foe', ef as unknown as Record<string, unknown> & { type: string });
  }
  removeEffect(c, 'me', 'observed');
  if (!ctx.isolateWorld) gainSkillDaotrace(ctx, c, name);
  return {
    damage: resolved.damage,
    note:
      resolved.note +
      fireNote +
      (rootCombo.note ? `；${rootCombo.note}` : '') +
      (brokeGuard ? '；击破敌方护体，对方门户大开（破甲）' : ''),
    skillName: skill.name,
    combo: !!resolved.combo,
    accepted: true,
  };
}

export function executeShentong(ac: CombatActionContext, arg: unknown): CombatActionResult {
  const { ctx, c, common } = ac;
  const name = decodeURIComponent(String(arg ?? ''));
  if (!arr(view(ctx).shenTong).includes(name)) {
    notice(ctx, '没有这道神通');
    return REJECTED;
  }
  const used = rec(c.stUsed);
  if (used[name]) {
    notice(ctx, '此神通本场已出');
    return REJECTED;
  }
  const sp = shentongSpec(ctx, name);
  const free = c.stance === 'sixiang' && !rec(c.stanceUsed).stFree;
  const cost = free ? 0 : sp.cost;
  if (vnum(ctx, 'mp') < cost) {
    notice(ctx, `灵力不足（需 ${cost}）`);
    return REJECTED;
  }
  setv(ctx, 'mp', vnum(ctx, 'mp') - cost);
  used[name] = true;
  c.stUsed = used;
  if (free) c.stanceUsed = { ...rec(c.stanceUsed), stFree: true };
  for (const part of sp.parts) {
    if (part === '术') applyEffect(ctx, c, 'foe', { type: 'weaken', turns: 2 });
    else if (part === '身') {
      // 治疗量本身已被 hpMax 截断；缺上限的是这个加成系数，内容表可给任意大值。
      const healBonus = clampHealBonus(n(gongfaEffect(ctx).heal), combatCaps(ctx));
      let heal = Math.round(vnum(ctx, 'hpMax') * 0.12 * (1 + healBonus));
      if (sp.variant === 'fanzhuan') heal *= 2;
      setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
      applyEffect(ctx, c, 'me', { type: 'defending', source: name });
    } else if (part === '目')
      applyEffect(ctx, c, 'foe', {
        type: 'mark',
        turns: n(gongfaEffect(ctx).fate) > 0 ? 3 : 2,
        value: n(gongfaEffect(ctx).fate) > 0 ? 3 : 2,
      });
  }
  if (sp.variant === 'chuanto') {
    removeEffect(c, 'foe', 'guard');
    c.temperPierce = 1;
  }
  if (sp.variant === 'chixu') {
    applyEffect(ctx, c, 'foe', { type: 'burn', turns: 3, mul: 0.4 });
    applyEffect(ctx, c, 'foe', { type: 'weaken', turns: 3 });
  }
  if (sp.variant === 'fanzhuan') applyEffect(ctx, c, 'me', { type: 'frail', turns: 2 });
  if (sp.variant === 'kongzhi') applyEffect(ctx, c, 'foe', { type: 'stun', turns: 1 });
  if (sp.temper === '幽微') {
    const mark = arr(c.effects?.foe)
      .map(rec)
      .find((effect) => effect.type === 'mark');
    const left = mark ? Math.max(1, Math.ceil((n(mark.endAt) - n(c.clock)) / 10)) : 0;
    applyEffect(ctx, c, 'foe', {
      type: 'mark',
      turns: left + 1,
      value: Math.max(1, n(mark?.value)),
    });
  }
  if (sp.temper === '转换')
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + Math.round(sp.cost * 0.18)));
  if (sp.temper === '生养')
    setv(
      ctx,
      'hp',
      Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + Math.round(vnum(ctx, 'hpMax') * 0.04)),
    );
  if (sp.temper === '润下') c.momentum = Math.max(0, n(c.momentum) - 1);
  if (sp.temper === '炎上') applyEffect(ctx, c, 'foe', { type: 'burn', turns: 2, mul: 0.5 });
  if (sp.temper === '虚空') c.temperPierce = 1;
  if (c.stance === 'xiansheng' && !rec(c.stanceUsed).stMark) {
    applyEffect(ctx, c, 'foe', { type: 'mark', turns: 3, value: 3 });
    c.stanceUsed = { ...rec(c.stanceUsed), stMark: true };
  }
  const brokeGuard = hasEffect(c, 'foe', 'guard');
  if (brokeGuard) {
    removeEffect(c, 'foe', 'guard');
    applyEffect(ctx, c, 'foe', { type: 'shred', turns: 2, v: 0.2 });
  }
  const resolved = resolveShentong(common, name);
  removeEffect(c, 'me', 'observed');
  if (!ctx.isolateWorld) gainSkillDaotrace(ctx, c, name);
  return {
    damage: resolved.damage,
    note: resolved.note + (brokeGuard ? '；神通破开敌方护体（破甲）' : ''),
    accepted: true,
  };
}

export function executeCast(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, gap, ratio, ke } = ac;
  if (vnum(ctx, 'mp') < 30) {
    notice(ctx, '灵力不足（需 30）');
    return REJECTED;
  }
  setv(ctx, 'mp', vnum(ctx, 'mp') - 30);
  const damage = resolveDamage({
    ratio,
    foeMax: foe.hpMax,
    base: 0.22,
    mult: gap.mult,
    ke,
    atk: artBonus(ctx, 'atk'),
    fate: 1,
    buff: talBuffMul(c),
    pre: 1,
    deflect: 0,
    observed: false,
    shred: effectTicks(c, 'foe', 'shred'),
    shredV: effectValue(c, 'foe', 'shred', 0.2),
    guard: 0,
    variance: 1,
  });
  return { damage, note: '施展道基功法', accepted: true };
}

export function executeQuanbing(ac: CombatActionContext): CombatActionResult {
  const { ctx, foe, gap, ratio } = ac;
  if (!isShen(ctx) || vnum(ctx, 'xianghuo') < 50) {
    notice(ctx, '香火不足');
    return REJECTED;
  }
  setv(ctx, 'xianghuo', vnum(ctx, 'xianghuo') - 50);
  return {
    damage: Math.round(foe.hpMax * Math.max(0.1, 0.3 * ratio) * gap.mult * 1.2),
    note: '动用权柄',
    accepted: true,
  };
}
