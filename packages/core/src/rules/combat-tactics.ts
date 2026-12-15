import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState, IntentState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { gongfaEffect, isShen, log, n, rec, setv, vnum } from './combat-model.ts';
import { burstOf, intentQueue, syncFoeNextAt } from './combat-intent.ts';
import { applyEffect, hasEffect, removeEffect } from './combat-effects.ts';

const PHASE2_SPECS: Record<string, { name: string; tell: string; announce: string }> = {
  sword: {
    name: '绝剑归元',
    tell: '剑意暴涨，正蓄一记贯脉绝杀——可打断或拉远避锋！',
    announce: '气血过半，敌手剑意陡然暴涨！周身凝起护体剑罡，转入二阶绝杀！',
  },
  fire: {
    name: '焚天劫火',
    tell: '烈焰倒卷聚于掌心，将倾泻重击——可打断或守势卸力！',
    announce: '敌手催动本命真火，护体灵焰骤起，攻势进入二阶！',
  },
  thunder: {
    name: '九霄惊雷',
    tell: '雷光贯顶，即将劈落破阵重击——可打断或守势卸力！',
    announce: '敌手引动天雷护身，气息骤变，步入二阶变招！',
  },
  beast: {
    name: '凶煞狂扑',
    tell: '兽瞳赤红，蓄势近身扑杀——可打断或拉远避锋！',
    announce: '受创激起凶性！妖兽皮毛绷紧如铁，转入二阶狂攻！',
  },
};

export function isBossOrEliteFoe(c: CombatState, foe: FoeState): boolean {
  const raw = rec(foe);
  if (raw.boss === true || raw.elite === true) return true;
  if (c.origin?.kind === 'trial' && c.origin.boss) return true;
  return c.origin?.kind === 'shadow';
}

/**
 * 首领 / 精英半血二阶段转场：每场仅触发一次。
 * 清弱化、起护体（联动术法破防）、插队一记可打断二阶蓄力大招（联动打断 / 避锋 / 卸力）。
 */
export function maybeTriggerBossPhase2(ctx: CmdCtx, c: CombatState, foe: FoeState): boolean {
  if (c.bossPhase2 || !isBossOrEliteFoe(c, foe)) return false;
  if (foe.hp <= 0 || foe.hp > foe.hpMax * 0.5) return false;

  c.bossPhase2 = true;
  removeEffect(c, 'foe', 'weaken');
  removeEffect(c, 'foe', 'slow');
  applyEffect(ctx, c, 'foe', { type: 'guard', turns: 1, v: 0.35 });

  const spec = PHASE2_SPECS[String(foe.style)] ?? {
    name: '绝境反扑',
    tell: '敌手倾尽灵压蓄势一击——可打断、拉远避锋或守势卸力！',
    announce: `${foe.name}气血过半，气息陡然一变！凝起护体灵罡，转入二阶死斗！`,
  };
  const chargeAt = n(c.clock) + 8;
  const charge: IntentState = {
    id: `phase2_charge_${chargeAt}`,
    at: chargeAt,
    type: 'charge',
    name: spec.name,
    tell: spec.tell,
    interruptible: true,
    mul: 1.55,
    hits: 1,
    srcId: 'phase2_sig',
    targetPosition: 'near',
  };
  const burst = burstOf(charge);
  const shifted = intentQueue(c).map((item) => ({ ...item, at: item.at + 6 }));
  c.intentQueue = [charge, burst, ...shifted].sort((a, b) => a.at - b.at);
  syncFoeNextAt(c);
  log(ctx, spec.announce, 'danger');
  return true;
}

export interface BuildTacticResult {
  extraDamage: number;
  note: string;
}

/**
 * 道功与体质流派实战特征：把主修道功 / 体质特性转化为清晰的战中节奏奖励。
 * 默认聚气诀（juqi）保持中性，不影响旧黄金基线。
 */
export function applyBuildTacticOnAction(
  ctx: CmdCtx,
  c: CombatState,
  sub: string,
  damage: number,
  combo: boolean,
): BuildTacticResult {
  const gf = gongfaEffect(ctx);
  const cult = requireCultivate(ctx.s);
  let extraDamage = 0;
  const notes: string[] = [];

  // 1. 护体蓄势流（金光 / 聚精 / 金殿 / 明华 / 百兽等 ward 道功）
  if (n(gf.ward) > 0 && sub === 'defend' && n(c.shiLayers) < 4) {
    c.shiLayers = n(c.shiLayers) + 1;
    notes.push('护体道功引劲蓄势（势 +1）');
  }

  // 2. 生生回春流（长春 / 续脉 / 月华等 heal 道功）
  if (n(gf.heal) > 0 && damage > 0 && (sub === 'skill' || sub === 'shentong')) {
    const now = n(c.clock);
    if (now >= n(c.tacticHealAt, -10)) {
      const before = vnum(ctx, 'hp');
      const gain = Math.max(6, Math.round(vnum(ctx, 'hpMax') * 0.04));
      setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), before + gain));
      const added = vnum(ctx, 'hp') - before;
      if (added > 0) {
        c.tacticHealAt = now + 12;
        notes.push(`道功回春，气血 +${added}`);
      }
    }
  }

  // 3. 吞海灵潮流（吞海等 mpCap 道功）
  if (n(gf.mpCap) > 0 && combo) {
    const before = vnum(ctx, 'mp');
    const gain = Math.max(15, Math.round(vnum(ctx, 'mpMax') * 0.12));
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), before + gain));
    const added = vnum(ctx, 'mp') - before;
    if (added > 0) notes.push(`吞海连招回气（灵力 +${added}）`);
  }

  // 4. 香火神威流（神道或香火道功）
  if (
    (n(gf.xianghuo) > 0 || isShen(ctx)) &&
    damage > 0 &&
    (sub === 'quanbing' || sub === 'shentong') &&
    (hasEffect(c, 'foe', 'mark') || hasEffect(c, 'foe', 'shred'))
  ) {
    extraDamage += Math.max(1, Math.round(damage * 0.15));
    applyEffect(ctx, c, 'foe', { type: 'weaken', turns: 1 });
    notes.push('神威震慑，追加重压');
  }

  // 5. 剑心破甲（剑体打中破甲目标，与第一期术法破防形成闭环）
  if (
    cult.body === 'sword' &&
    damage > 0 &&
    (sub === 'attack' || sub === 'skill') &&
    hasEffect(c, 'foe', 'shred')
  ) {
    extraDamage += Math.max(1, Math.round(damage * 0.12));
    notes.push('剑心贯甲');
  }

  return { extraDamage, note: notes.join('；') };
}
