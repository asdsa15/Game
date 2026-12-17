import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { clamp, table } from './cultivate.ts';
import {
  artBonus,
  bodyDef,
  computePower,
  combatGap,
  combatRank,
  gongfaEffect,
  keMul,
  log,
  n,
  notice,
  randomCombatLine,
  rec,
  setv,
  vnum,
  view,
} from './combat-model.ts';
import { highCombatCategoryFor, highCombatLine } from './high-combat-text.ts';
import { calcGap } from './combat-resolvers.ts';
import {
  applyEffect,
  beastBonus,
  beastOnHit,
  hasEffect,
  reduceEffectTicks,
  settleWin,
} from './combat-effects.ts';
import { companionAction } from './companions.ts';
import { executeCombatBodyNatal } from './body-root.ts';
import { executeCombatBeastOrder } from './beast-orders.ts';
import {
  combatRangeBlockReason,
  nextCombatPosition,
  setCombatPosition,
  type CombatPosition,
} from './combat-position.ts';
import {
  executeAttack,
  executeCast,
  executeQuanbing,
  executeShentong,
  executeSkill,
  type CombatActionContext,
  type CombatActionResult,
} from './combat-action-skills.ts';
import {
  executeBluff,
  executeFavor,
  executeFlee,
  executePill,
  executeShi,
  executeTalk,
  executeTalisman,
} from './combat-action-items.ts';
import { applyBuildTacticOnAction, maybeTriggerBossPhase2 } from './combat-tactics.ts';

export type { CombatActionResult } from './combat-action-skills.ts';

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
  const ac: CombatActionContext = {
    ctx,
    c,
    foe,
    gapRaw,
    gap,
    ratio,
    ke,
    hitBonus,
    markBefore,
    common: {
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
    },
  };
  let result: CombatActionResult = { damage: 0, note: '', accepted: false };

  if (sub === 'move') {
    const target = String(arg ?? nextCombatPosition(c)) as CombatPosition;
    if (!['near', 'mid', 'far'].includes(target) || !setCombatPosition(c, 'me', target)) {
      notice(ctx, '请选择不同的距离');
      return result;
    }
    applyEffect(ctx, c, 'me', { type: 'moveUsed', source: 'move', value: 1 });
    let moveNote = `你移至${target === 'near' ? '近' : target === 'far' ? '远' : '中'}距离。`;
    if (target === 'near' && n(c.shiLayers) < 4) {
      c.shiLayers = n(c.shiLayers) + 1;
      moveNote = '你踏步贴近，气势暗蓄（势 +1）。';
    } else if (target === 'far') {
      const before = vnum(ctx, 'mp');
      const gain = Math.max(8, Math.round(vnum(ctx, 'mpMax') * 0.08));
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), before + gain));
      const added = vnum(ctx, 'mp') - before;
      if (added > 0) moveNote = `你飘然拉远，趁隙调匀灵息（灵力 +${added}）。`;
    } else if (target === 'mid' && hasEffect(c, 'me', 'slow')) {
      reduceEffectTicks(c, 'me', 'slow');
      moveNote = '你收步居中，化解迟滞，进退皆宜。';
    }
    result = { damage: 0, note: moveNote, accepted: true };
  } else if (sub === 'ext') {
    const companion = companionAction(ctx, c, String(arg ?? ''));
    if (!companion) {
      notice(ctx, '此伴生之法此刻不可用');
      return result;
    }
    result = { damage: companion.damage, note: companion.note, accepted: true };
  } else if (sub === 'body_natal') {
    result = executeCombatBodyNatal(ctx, c);
    if (!result.accepted) notice(ctx, '本命技此刻不可用（灵力不足或冷却中）');
  } else if (sub === 'beast_order' || sub === 'beast_combo') {
    result = executeCombatBeastOrder(ctx, c, sub);
    if (!result.accepted) notice(ctx, '灵兽此刻无法响应');
  } else if (sub === 'attack') result = executeAttack(ac);
  else if (sub === 'skill' || sub === 'zhiquan')
    result = executeSkill(ac, sub === 'zhiquan' ? '直取' : arg);
  else if (sub === 'shentong') result = executeShentong(ac, arg);
  else if (sub === 'cast') result = executeCast(ac);
  else if (sub === 'quanbing') result = executeQuanbing(ac);
  else if (sub === 'tal') result = executeTalisman(ac, arg);
  else if (sub === 'bluff') result = executeBluff(ac);
  else if (sub === 'defend') {
    applyEffect(ctx, c, 'me', { type: 'defending', source: 'defend', value: 0.5 });
    result = { damage: 0, note: randomCombatLine(ctx, 'guard') + '（守势）', accepted: true };
  } else if (sub === 'shi') result = executeShi(ac);
  else if (sub === 'rest') {
    const gain = Math.max(20, Math.round(vnum(ctx, 'mpMax') * 0.12));
    const before = vnum(ctx, 'mp');
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), before + gain));
    if (hasEffect(c, 'me', 'slow')) reduceEffectTicks(c, 'me', 'slow');
    result = {
      damage: 0,
      note: `调息行功，灵力 +${vnum(ctx, 'mp') - before}（等待后敌方才会行动）`,
      accepted: true,
    };
  } else if (sub === 'flee') result = executeFlee(ac);
  else if (sub === 'observe') {
    applyEffect(ctx, c, 'me', { type: 'observed', source: 'observe', value: 1 });
    result = {
      damage: 0,
      note: randomCombatLine(ctx, 'observe') + '（看破了破绽）',
      accepted: true,
    };
  } else if (sub === 'favor') result = executeFavor(ac);
  else if (sub === 'pill') result = executePill(ac, arg);
  else if (sub === 'talk') result = executeTalk(ac);

  if (!result.accepted || result.ended) return result;
  if (
    !result.skillName &&
    ['attack', 'shentong', 'cast', 'pill', 'rest', 'tal', 'quanbing', 'shi', 'ext'].includes(sub)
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
  const tactic = applyBuildTacticOnAction(ctx, c, sub, result.damage, !!result.combo);
  if (tactic.extraDamage > 0) result.damage += tactic.extraDamage;
  if (tactic.note) result.note = result.note ? `${result.note}；${tactic.note}` : tactic.note;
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
  maybeTriggerBossPhase2(ctx, c, foe);
  return result;
}
