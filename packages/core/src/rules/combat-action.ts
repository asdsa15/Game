import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { advanceCultivationTime, clamp, table } from './cultivate.ts';
import {
  arr,
  artBonus,
  bodyDef,
  computePower,
  combatGap,
  combatRank,
  fateAdd,
  fateMul,
  gongfaEffect,
  isShen,
  keMul,
  log,
  n,
  notice,
  positionRank,
  randomCombatLine,
  rec,
  realmIdxRank,
  setv,
  shentongSpec,
  skillSpec,
  talBuffMul,
  vnum,
  view,
} from './combat-model.ts';
import { gainSkillDaotrace } from './combat-daotrace.ts';
import { clampHealBonus, combatCaps } from './combat-caps.ts';
import { highCombatCategoryFor, highCombatLine } from './high-combat-text.ts';
import { beastFleeBonus, beastSurgeBonus } from './beast-passive.ts';
import {
  calcGap,
  resolveDamage,
  resolveFavor,
  resolveShentong,
  resolveShi,
  resolveSkill,
  resolveTalisman,
} from './combat-resolvers.ts';
import {
  applyEffect,
  beastBonus,
  beastOnHit,
  consumeEffect,
  effectTicks,
  effectValue,
  hasEffect,
  removeEffect,
  reduceEffectTicks,
  settleLose,
  settleWin,
} from './combat-effects.ts';
import { companionAction } from './companions.ts';
import { nextIntent } from './combat-intent.ts';
import { COMBAT_PILL_LIMIT, combatPillReuseBlockReason } from './combat-clock.ts';
import {
  combatRangeBlockReason,
  nextCombatPosition,
  setCombatPosition,
  type CombatPosition,
} from './combat-position.ts';

export interface CombatActionResult {
  damage: number;
  note: string;
  accepted?: boolean;
  ended?: boolean;
  skillName?: string;
  combo?: boolean;
}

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

function realmTalMul(ctx: CmdCtx, row: Record<string, unknown>): number {
  if (row.scale !== 'realm') return 1;
  const idx = realmIdxRank(ctx, positionRank(ctx));
  return idx <= 1 ? 0.8 : idx <= 3 ? 1 : 1.2;
}
function addBag(ctx: CmdCtx, key: string, id: string, count = 1): void {
  const bag = rec(view(ctx)[key]);
  bag[id] = n(bag[id]) + count;
  setv(ctx, key, bag);
}
function useTalisman(ctx: CmdCtx, id: string): void {
  const bag = rec(view(ctx).talismans);
  bag[id] = Math.max(0, n(bag[id]) - 1);
  setv(ctx, 'talismans', bag);
}
function preBoost(ctx: CmdCtx): number {
  const pre = rec(view(ctx).preBuff);
  if (!n(pre.boost)) return 1;
  const value = 1 + n(pre.boost);
  pre.boost = 0;
  setv(ctx, 'preBuff', pre);
  return value;
}
function applyAttackCost(ctx: CmdCtx): void {
  const source = Object.values(rec(view(ctx).equipped))
    .map((id) => table<Record<string, unknown>[]>(ctx, 'ARTIFACT_EXT').find((row) => row.id === id))
    .find((row) => n(rec(row?.bonus).hpCost) > 0);
  if (!source) return;
  const cost = Math.max(5, Math.round(vnum(ctx, 'hpMax') * 0.01));
  setv(ctx, 'hp', Math.max(1, vnum(ctx, 'hp') - cost));
  log(ctx, `${String(source.name ?? '法器')}反噬，气血 −${cost}。`, 'danger');
}
function finishWinCheck(
  ctx: CmdCtx,
  c: CombatState,
  foe: FoeState,
  damage: number,
  note: string,
  skillName?: string,
  combo = false,
): CombatActionResult | undefined {
  if (damage > 0) {
    foe.hp = Math.max(0, foe.hp - damage);
    note = note ? `${note}；造成 ${damage}` : `造成 ${damage}`;
  }
  if (note) log(ctx, note, combo ? 'combo' : '');
  if (skillName) {
    if (!combo) c.prevSkillName = skillName;
    c.prevSkillAt = n(c.clock);
  }
  if (hasEffect(c, 'me', 'defending')) c.lastGuardAt = n(c.clock);
  if (foe.hp <= 0) {
    settleWin(ctx, c);
    return { damage, note, ended: true, skillName, combo };
  }
  return undefined;
}

export function executeCombatAction(
  ctx: CmdCtx,
  c: CombatState,
  sub: string,
  arg: unknown,
): CombatActionResult {
  const rangeBlocked = combatRangeBlockReason(c, sub, arg);
  if (rangeBlocked) {
    notice(ctx, rangeBlocked);
    return { damage: 0, note: '', accepted: false };
  }
  const foe = rec(c.foe) as unknown as FoeState;
  const gapRaw = combatGap(ctx, c);
  const cut = Math.max(n(gongfaEffect(ctx).gapUp), c.temperPierce ? 1 : 0);
  const gap = calcGap({ gap: gapRaw, diff: foe.rank - combatRank(ctx, c), gapCut: cut });
  const ratio = clamp(Math.sqrt(computePower(ctx) / Math.max(1, foe.power)), 0.2, 2.5);
  const body = bodyDef(ctx);
  const ke = Math.max(
    keMul(ctx, requireCultivate(ctx.s).rootEls[0], foe.el),
    n(body.keFloor, 0) || 0,
  );
  const hitBonus = artBonus(ctx, 'hit') - (foe.trait === 'veteran' ? 0.12 : 0);
  const markBefore = hasEffect(c, 'foe', 'mark');
  const common = {
    ctx,
    combat: c,
    foe,
    mult: gap.mult,
    gap: gap.gap,
    markBefore,
    ratio,
    ke,
    hitBonus,
    beast: beastBonus(ctx),
    observed: hasEffect(c, 'me', 'observed'),
  };
  let result: CombatActionResult = { damage: 0, note: '', accepted: false };

  if (sub === 'move') {
    const target = String(arg ?? nextCombatPosition(c)) as CombatPosition;
    if (!['near', 'mid', 'far'].includes(target) || !setCombatPosition(c, 'me', target)) {
      notice(ctx, '请选择不同的距离');
      return result;
    }
    applyEffect(ctx, c, 'me', { type: 'moveUsed', source: 'move', value: 1 });
    result = { damage: 0, note: `你移至${target}距离。`, accepted: true };
  } else if (sub === 'ext') {
    const companion = companionAction(ctx, c, String(arg ?? ''));
    if (!companion) {
      notice(ctx, '此伴生之法此刻不可用');
      return result;
    }
    result = { damage: companion.damage, note: companion.note, accepted: true };
  } else if (sub === 'attack') {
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
    result = {
      damage,
      note: observed
        ? '看破了破绽，' + randomCombatLine(ctx, 'pHit')
        : randomCombatLine(ctx, 'pHit'),
      accepted: true,
    };
  } else if (sub === 'skill') {
    const name = decodeURIComponent(String(arg ?? ''));
    const skill = skillSpec(ctx, name);
    if (!skill) return result;
    const allowlistBlock = skillAllowlistBlockReason(ctx, skill);
    if (allowlistBlock) {
      notice(ctx, allowlistBlock);
      return result;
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
      return result;
    }
    let cost = skill.cost;
    const saved = hasEffect(c, 'me', 'mpSave');
    if (saved) cost = Math.max(0, Math.round(cost * 0.5));
    if (hasEffect(c, 'me', 'lock')) cost = Math.round(cost * 1.3);
    if (vnum(ctx, 'mp') < cost) {
      notice(ctx, `灵力不足（需 ${cost}）`);
      return result;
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
    const fx = rec(resolved.combo?.fx);
    if (fx.shredV)
      applyEffect(ctx, c, 'foe', { type: 'shred', turns: n(fx.shredTurns, 3), v: n(fx.shredV) });
    if (fx.slowTurns) applyEffect(ctx, c, 'foe', { type: 'slow', turns: n(fx.slowTurns) });
    if (fx.interrupt) applyEffect(ctx, c, 'foe', { type: 'interrupt' });
    if (fx.dodge) applyEffect(ctx, c, 'me', { type: 'dodge' });
    if (fx.burnBurst && hasEffect(c, 'foe', 'burn')) removeEffect(c, 'foe', 'burn');
    else if (skill.kind === 'thunder' && hasEffect(c, 'foe', 'burn'))
      reduceEffectTicks(c, 'foe', 'burn');
    removeEffect(c, 'foe', 'guard');
    for (const ef of skill.effects ?? []) {
      if (ef.type === 'guard') {
        applyEffect(ctx, c, 'me', { type: 'defending', source: skill.name });
        continue;
      }
      applyEffect(ctx, c, 'foe', ef as unknown as Record<string, unknown> & { type: string });
    }
    removeEffect(c, 'me', 'observed');
    if (!ctx.isolateWorld) gainSkillDaotrace(ctx, c, name);
    result = {
      damage: resolved.damage,
      note: resolved.note + fireNote,
      skillName: skill.name,
      combo: !!resolved.combo,
      accepted: true,
    };
  } else if (sub === 'shentong') {
    const name = decodeURIComponent(String(arg ?? ''));
    if (!arr(view(ctx).shenTong).includes(name)) {
      notice(ctx, '没有这道神通');
      return result;
    }
    const used = rec(c.stUsed);
    if (used[name]) {
      notice(ctx, '此神通本场已出');
      return result;
    }
    const sp = shentongSpec(ctx, name);
    const free = c.stance === 'sixiang' && !rec(c.stanceUsed).stFree;
    const cost = free ? 0 : sp.cost;
    if (vnum(ctx, 'mp') < cost) {
      notice(ctx, `灵力不足（需 ${cost}）`);
      return result;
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
    const resolved = resolveShentong(common, name);
    removeEffect(c, 'me', 'observed');
    if (!ctx.isolateWorld) gainSkillDaotrace(ctx, c, name);
    result = { damage: resolved.damage, note: resolved.note, accepted: true };
  } else if (sub === 'cast') {
    if (vnum(ctx, 'mp') < 30) {
      notice(ctx, '灵力不足（需 30）');
      return result;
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
    result = { damage, note: '施展道基功法', accepted: true };
  } else if (sub === 'quanbing') {
    if (!isShen(ctx) || vnum(ctx, 'xianghuo') < 50) {
      notice(ctx, '香火不足');
      return result;
    }
    setv(ctx, 'xianghuo', vnum(ctx, 'xianghuo') - 50);
    result = {
      damage: Math.round(foe.hpMax * Math.max(0.1, 0.3 * ratio) * gap.mult * 1.2),
      note: '动用权柄',
      accepted: true,
    };
  } else if (sub === 'tal') {
    const id = String(arg ?? '');
    const row = table<Record<string, unknown>[]>(ctx, 'TALISMANS').find((t) => t.id === id);
    if (!row || n(rec(view(ctx).talismans)[id]) < 1 || row.use !== 'combat') {
      notice(ctx, '没有这张符');
      return result;
    }
    const cd = rec(c.cooldowns);
    if (n(cd[`tal:${id}`]) > n(c.clock)) {
      notice(ctx, '此符冷却中');
      return result;
    }
    if (
      row.kind === 'cleanse' &&
      !['poison', 'burn', 'slow', 'lock'].some((key) => hasEffect(c, 'me', key))
    ) {
      notice(ctx, '身上无可净化之负面');
      return result;
    }
    useTalisman(ctx, id);
    const resolved = resolveTalisman(row, {
      id,
      ratio,
      foeMax: foe.hpMax,
      mult: gap.mult,
      fate: fateMul(ctx, 'tal'),
      buff: talBuffMul(c),
      realmMul: realmTalMul(ctx, row),
      shred: effectTicks(c, 'foe', 'shred'),
      shredV: effectValue(c, 'foe', 'shred', 0.2),
      guard: effectValue(c, 'foe', 'guard'),
      burn: effectTicks(c, 'foe', 'burn'),
    });
    const effect = resolved.effect;
    if (resolved.kind === 'escape') {
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      log(ctx, `贴上「${row.name}」，身形一晃便不见了。`, 'good');
      advanceCultivationTime(ctx, 1);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    if (resolved.kind === 'def') applyEffect(ctx, c, 'me', effect ?? { type: 'shield' });
    else if (resolved.kind === 'buff') {
      if (effect?.type === 'mpSave') applyEffect(ctx, c, 'me', effect);
      else {
        applyEffect(ctx, c, 'me', {
          type: 'talBuff',
          turns: 4,
          value: Math.max(effectValue(c, 'me', 'talBuff'), n(row.v, 0.3)),
          source: id,
        });
      }
    } else if (resolved.kind === 'ctrl' || resolved.kind === 'cleanse') {
      if (effect?.interrupt && nextIntent(c)?.type === 'charge')
        applyEffect(ctx, c, 'foe', { type: 'interrupt', source: id });
      else
        applyEffect(
          ctx,
          c,
          effect?.type === 'cleanse' ? 'me' : 'foe',
          effect ?? { type: 'weaken' },
        );
    } else if (resolved.kind === 'atk') {
      if (resolved.interrupt) applyEffect(ctx, c, 'foe', { type: 'interrupt' });
      if (effect && ['burn', 'slow'].includes(effect.type)) applyEffect(ctx, c, 'foe', effect);
      if (resolved.burnConsumed) reduceEffectTicks(c, 'foe', 'burn');
    }
    if (hasEffect(c, 'foe', 'guard') && resolved.damage > 0) removeEffect(c, 'foe', 'guard');
    result = {
      damage: resolved.damage,
      note:
        (resolved.note || `贴「${row.name}」`) +
        (row.el
          ? `（${table<Record<string, { name: string }>>(ctx, 'ELEMENTS')[String(row.el)]?.name ?? row.el}）`
          : ''),
      accepted: true,
    };
  } else if (sub === 'bluff') {
    const odds = clamp(
      0.25 +
        n(rec(view(ctx).stats).insight) * 0.02 +
        vnum(ctx, 'fame') / 2000 -
        (foe.rank - combatRank(ctx, c)) * 0.05,
      0.05,
      0.7,
    );
    if (ctx.rng.next() < odds) {
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      setv(ctx, 'fame', vnum(ctx, 'fame') + 3);
      log(ctx, '数言甫毕，彼却半步，回身而去。', 'good');
      advanceCultivationTime(ctx, 1);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    result = { damage: 0, note: '他不信你', accepted: true };
  } else if (sub === 'defend') {
    applyEffect(ctx, c, 'me', { type: 'defending', source: 'defend', value: 0.5 });
    result = { damage: 0, note: randomCombatLine(ctx, 'guard') + '（守势）', accepted: true };
  } else if (sub === 'shi') {
    if (n(c.shiLayers) < 1) {
      notice(ctx, '还没有势');
      return result;
    }
    const layers = n(c.shiLayers);
    const resolved = resolveShi({
      layers,
      foeMax: foe.hpMax,
      mult: gap.mult,
      shred: effectTicks(c, 'foe', 'shred'),
      shredV: effectValue(c, 'foe', 'shred', 0.2),
      guard: effectValue(c, 'foe', 'guard'),
      buff: talBuffMul(c),
    });
    const heal = Math.min(
      Math.round(vnum(ctx, 'hpMax') * 0.04 * layers),
      Math.max(0, vnum(ctx, 'hpMax') - vnum(ctx, 'hp')),
    );
    setv(ctx, 'hp', vnum(ctx, 'hp') + heal);
    c.shiLayers = 0;
    applyEffect(ctx, c, 'me', { type: 'defending', source: 'shi', value: 0.5 });
    removeEffect(c, 'foe', 'guard');
    result = {
      damage: resolved.damage,
      note: `借势反震（${layers} 层），守势未撤${heal ? `，气血 +${heal}` : ''}`,
      accepted: true,
    };
  } else if (sub === 'rest') {
    const gain = Math.max(20, Math.round(vnum(ctx, 'mpMax') * 0.12));
    const before = vnum(ctx, 'mp');
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), before + gain));
    if (hasEffect(c, 'me', 'slow')) reduceEffectTicks(c, 'me', 'slow');
    result = {
      damage: 0,
      note: `调息行功，灵力 +${vnum(ctx, 'mp') - before}（等待后敌方才会行动）`,
      accepted: true,
    };
  } else if (sub === 'flee') {
    const pre = rec(view(ctx).preBuff);
    if (pre.escape) {
      pre.escape = false;
      setv(ctx, 'preBuff', pre);
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      log(ctx, '破宝锥开路，你从容遁走。', 'good');
      advanceCultivationTime(ctx, 1);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    const odds = clamp(
      0.4 +
n(rec(view(ctx).stats).speed) * 0.035 +
        // 疾羽「遁速 +1 档」：与 speed 每档 0.035 同权，只在战斗内遁走时生效。
        beastFleeBonus(ctx) +
        artBonus(ctx, 'move') +
        fateAdd(ctx, 'flee') +
        n(gongfaEffect(ctx).escape) -
        gap.gap * 0.18 -
        (foe.rank - combatRank(ctx, c)) * 0.02,
      0.05,
      0.95,
    );
    if (ctx.rng.next() < odds) {
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      log(ctx, '遁去得脱。');
      advanceCultivationTime(ctx, 1);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    result = { damage: 0, note: '走不脱', accepted: true };
  } else if (sub === 'observe') {
    applyEffect(ctx, c, 'me', { type: 'observed', source: 'observe', value: 1 });
    result = {
      damage: 0,
      note: randomCombatLine(ctx, 'observe') + '（看破了破绽）',
      accepted: true,
    };
  } else if (sub === 'favor') {
    const hook = arr(view(ctx).hooksGiven)
      .map(rec)
      .find((h) => !h.done && (!view(ctx).favorPending || rec(view(ctx).favorPending).to === h.to));
    if (!hook) {
      notice(ctx, '此刻无人可援');
      return result;
    }
    c.favorUsed = true;
    const damage = resolveFavor(common, n(hook.weight, 2), n(hook.power));
    foe.hp = Math.max(0, foe.hp - damage);
    hook.done = true;
    hook.usedAs = '助战';
    setv(ctx, 'favorPending', null);
    const npcs = rec(view(ctx).npcs);
    const npc = rec(npcs[String(hook.to)]);
    npc.fav = clamp(n(npc.fav) + 4, -100, 120);
    npcs[String(hook.to)] = npc;
    setv(ctx, 'npcs', npcs);
    result = { damage, note: `${hook.to}来了，一击即退：造成 ${damage}`, accepted: true };
    if (foe.hp <= 0) {
      settleWin(ctx, c);
      return { ...result, ended: true };
    }
  } else if (sub === 'pill') {
    const types = [
      'hp',
      'hpPct',
      'hpFull',
      'cure',
      'mp',
      'mpPct',
      'mpFull',
      'guard',
      'cleanseCtl',
      'antidote',
      'burst',
      'regen',
      'mix',
    ];
    const rows = table<Record<string, unknown>[]>(ctx, 'PILL_EXT');
    const row = rows.find((p) => p.id === arg);
    if (!row || !types.includes(String(row.type)) || n(rec(view(ctx).bag)[String(row.id)]) < 1) {
      notice(ctx, '没有此丹');
      return result;
    }
    if (n(c.pillCount) >= COMBAT_PILL_LIMIT) {
      notice(ctx, '本场丹药已用尽');
      return result;
    }
    const pillReason = combatPillReuseBlockReason(c, String(row.id));
    if (pillReason) {
      notice(ctx, pillReason);
      return result;
    }
    addBag(ctx, 'bag', String(row.id), -1);
    c.pillCount = n(c.pillCount) + 1;
    c.usedPill = true;
    c.lastPillId = String(row.id);
    c.lastPillAt = n(c.clock);
    const type = String(row.type);
    let note = '';
    if (type === 'guard') {
      applyEffect(ctx, c, 'me', { type: 'meGuard', v: n(row.v, 0.2), turns: n(row.turns, 2) });
      note = '护脉';
    } else if (type === 'cleanseCtl') {
      applyEffect(ctx, c, 'me', { type: 'cleanseCtl' });
      setv(
        ctx,
        'mp',
        Math.min(
          vnum(ctx, 'mpMax'),
          vnum(ctx, 'mp') + Math.max(10, Math.round(vnum(ctx, 'mpMax') * 0.06)),
        ),
      );
    } else if (type === 'antidote') {
      applyEffect(ctx, c, 'me', { type: 'antidote' });
      setv(
        ctx,
        'hp',
        Math.min(
          vnum(ctx, 'hpMax'),
          vnum(ctx, 'hp') + Math.max(10, Math.round(vnum(ctx, 'hpMax') * 0.06)),
        ),
      );
    } else if (type === 'burst') {
      setv(
        ctx,
        'hp',
        Math.max(1, vnum(ctx, 'hp') - Math.max(1, Math.round(vnum(ctx, 'hpMax') * 0.05))),
      );
      applyEffect(ctx, c, 'me', { type: 'burst' });
    } else if (type === 'regen')
      applyEffect(ctx, c, 'me', { type: 'regen', turns: n(row.turns, 3) });
    else if (type === 'mix') {
      const amount = n(row.v, 0.18);
      setv(
        ctx,
        'hp',
        Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + Math.round(vnum(ctx, 'hpMax') * amount)),
      );
      setv(
        ctx,
        'mp',
        Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + Math.round(vnum(ctx, 'mpMax') * amount)),
      );
    } else if (type === 'hp' || type === 'hpPct' || type === 'hpFull')
      setv(
        ctx,
        'hp',
        Math.min(
          vnum(ctx, 'hpMax'),
          vnum(ctx, 'hp') +
            (type === 'hpFull'
              ? vnum(ctx, 'hpMax')
              : type === 'hpPct'
                ? Math.round(vnum(ctx, 'hpMax') * n(row.v))
                : n(row.v)),
        ),
      );
    else if (type === 'mp' || type === 'mpPct' || type === 'mpFull')
      setv(
        ctx,
        'mp',
        Math.min(
          vnum(ctx, 'mpMax'),
          vnum(ctx, 'mp') +
            (type === 'mpFull'
              ? vnum(ctx, 'mpMax')
              : type === 'mpPct'
                ? Math.round(vnum(ctx, 'mpMax') * n(row.v))
                : n(row.v)),
        ),
      );
    result = { damage: 0, note: `服 ${row.name}${note ? `：${note}` : ''}`, accepted: true };
  } else if (sub === 'talk') {
    const odds = clamp(
      0.2 +
        (n(rec(view(ctx).stats).fate) + n(gongfaEffect(ctx).fate)) * 0.02 -
        gap.gap * 0.1 -
        (foe.rank - combatRank(ctx, c)) * 0.01,
      0.05,
      0.6,
    );
    if (ctx.rng.next() < odds) {
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      log(ctx, `以言周旋，${foe.name}杀意遂敛。`, 'good');
      advanceCultivationTime(ctx, 1);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    result = { damage: 0, note: '不为所动', accepted: true };
  }

  if (!result.accepted) return result;
  if (
    !result.skillName &&
    [
      'attack',
      'shentong',
      'cast',
      'pill',
      'defend',
      'rest',
      'tal',
      'quanbing',
      'shi',
      'ext',
    ].includes(sub)
  )
    c.prevSkillName = null;
  if (result.damage > 0 && ['attack', 'skill', 'shentong', 'cast', 'tal'].includes(sub))
    applyAttackCost(ctx);
  if (gap.gap >= 2 && result.damage > 0 && ['attack', 'skill', 'shi'].includes(sub))
    result.note += '；位格差得太远，这一下几乎打不动他';
  if (result.damage > 0 && (sub === 'shentong' ? markBefore : hasEffect(c, 'foe', 'mark')))
    result.damage = Math.round(result.damage * 1.25);
  // 灵兽显化被动（W4-4）：三阶狐火 / 崩山 / 引雷，命中后补效果与追加伤害。
  if (result.damage > 0 && ['attack', 'skill', 'shi', 'shentong', 'cast'].includes(sub)) {
    const beastExtra = beastOnHit(ctx, c, result.damage);
    if (beastExtra > 0) result.damage += beastExtra;
  }
  // 高阶战斗描述（增量文本第二批）：金丹以上按结果出气氛句，不参与数值结算。
  if (result.damage > 0) {
    const highCategory = highCombatCategoryFor({
      foeHp: n(foe.hp, 0),
      damage: result.damage,
      foeHpMax: n(foe.hpMax, 1),
      gap: gap.gap,
    });
    const highLine = highCategory ? highCombatLine(ctx, c, highCategory) : null;
    if (highLine) log(ctx, highLine, '');
  }
  const finished = finishWinCheck(
    ctx,
    c,
    foe,
    result.damage,
    result.note,
    result.skillName,
    result.combo,
  );
  if (finished) return finished;
  return result;
}
