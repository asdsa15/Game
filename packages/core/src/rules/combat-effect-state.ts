import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, EffectState } from '../state/combat.ts';
import { interruptCurrentIntent } from './combat-intent.ts';
import { combatCaps } from './combat-caps.ts';
import { arr, logCombat as log, n, rec } from './base.ts';

export const EFFECT_TICK_INTERVAL = 4;
export const DOT_TYPES = new Set(['burn', 'poison', 'regen']);
const CLEANSE = ['poison', 'burn', 'slow', 'lock'];
const LABELS: Record<string, string> = {
  poison: '中毒',
  burn: '灼烧',
  slow: '迟滞',
  lock: '锁灵',
};
const ALIASES: Record<string, string> = {
  foeBurn: 'burn',
  foePoison: 'poison',
  foeWeaken: 'weaken',
  foeShred: 'shred',
  foeSlow: 'slow',
  foeCalm: 'calm',
  foeStun: 'stun',
  foeGuard: 'guard',
  foeCounter: 'counter',
  meGuard: 'meGuard',
  meDodge: 'dodge',
  meMpSave: 'mpSave',
  meBurst: 'burst',
  meRegen: 'regen',
  mePoison: 'poison',
  meBurn: 'burn',
  meSlow: 'slow',
  meLock: 'lock',
  meFrail: 'frail',
  talShield: 'shield',
  defending: 'defending',
  foeMark: 'mark',
  observed: 'observed',
  talBuff: 'talBuff',
};

export type Side = 'foe' | 'me';

export function effectsOf(c: CombatState, side: Side): EffectState[] {
  const effects = rec(c.effects);
  return arr(effects[side]) as EffectState[];
}

export function setEffects(c: CombatState, side: Side, effects: EffectState[]): void {
  c.effects = { me: effectsOf(c, 'me'), foe: effectsOf(c, 'foe'), [side]: effects };
}

function canonicalType(type: string): string {
  return ALIASES[type] ?? type.replace(/^(foe|me)/, '');
}

export function effectIsActive(effect: EffectState, c: CombatState): boolean {
  return effect.endAt === undefined || n(effect.endAt) > n(c.clock);
}

export function effectValue(c: CombatState, side: Side, id: string, fallback = 0): number {
  const type = canonicalType(id);
  const effect = effectsOf(c, side).find((item) => item.type === type && effectIsActive(item, c));
  if (!effect) return fallback;
  return n(effect.mul, n(effect.pct, n(effect.value, n(effect.v, 1))));
}

export function hasEffect(c: CombatState, side: Side, id: string): boolean {
  const type = canonicalType(id);
  return effectsOf(c, side).some((item) => item.type === type && effectIsActive(item, c));
}

export function effectTicks(c: CombatState, side: Side, id: string): number {
  const type = canonicalType(id);
  return (
    effectsOf(c, side).find((item) => item.type === type && effectIsActive(item, c))?.ticksLeft ?? 0
  );
}

export function reduceEffectTicks(c: CombatState, side: Side, id: string, amount = 1): void {
  const type = canonicalType(id);
  const effect = effectsOf(c, side).find((item) => item.type === type && effectIsActive(item, c));
  if (!effect) return;
  if (effect.tickAt === undefined) {
    effect.endAt = Math.max(n(c.clock), n(effect.endAt, n(c.clock)) - amount * 10);
    if (n(effect.endAt) <= n(c.clock)) removeEffect(c, side, type);
    return;
  }
  effect.ticksLeft = Math.max(0, n(effect.ticksLeft) - amount);
  effect.endAt = Math.max(n(c.clock), n(effect.tickAt) + effect.ticksLeft * EFFECT_TICK_INTERVAL);
  if (effect.ticksLeft <= 0) removeEffect(c, side, type);
}

export function removeEffect(c: CombatState, side: Side, id: string): boolean {
  const type = canonicalType(id);
  const before = effectsOf(c, side);
  const after = before.filter((item) => item.id !== id && item.type !== type);
  if (after.length === before.length) return false;
  setEffects(c, side, after);
  return true;
}

export function consumeEffect(c: CombatState, side: Side, id: string): number {
  const effect = effectsOf(c, side).find(
    (item) => (item.id === id || item.type === canonicalType(id)) && effectIsActive(item, c),
  );
  if (!effect) return 0;
  const value = effectValue(c, side, id);
  removeEffect(c, side, String(effect.id ?? effect.type));
  return value;
}

function addEffect(c: CombatState, side: Side, effect: EffectState): void {
  const effects = effectsOf(c, side);
  const index = effects.findIndex((item) => item.type === effect.type);
  if (index >= 0) effects[index] = effect;
  else effects.push(effect);
  setEffects(c, side, effects);
}

function nextEnemyEvent(c: CombatState): number {
  return typeof c.foeNextAt === 'number' ? c.foeNextAt + 1 : n(c.clock) + 10;
}

function durationEnd(c: CombatState, turns: number): number {
  return n(c.clock) + Math.max(1, turns) * 10;
}

export function applyEffect(ctx: CmdCtx, c: CombatState, side: Side, ef: EffectState): boolean {
  const type = canonicalType(ef.type);
  const at = n(c.clock);
  if (type === 'cleanse' || type === 'cleanseCtl' || type === 'antidote') {
    const allowed =
      type === 'cleanse' ? CLEANSE : type === 'cleanseCtl' ? ['lock', 'slow'] : ['poison', 'burn'];
    let did = false;
    for (const key of allowed) {
      const effect = effectsOf(c, 'me').find((item) => item.type === key && item.dispel !== false);
      if (effect && removeEffect(c, 'me', key)) {
        log(ctx, `净化——${LABELS[key]}已清。`, 'good');
        did = true;
      }
    }
    return did;
  }
  if (type === 'interrupt') {
    const interrupted = interruptCurrentIntent(ctx, c);
    if (!interrupted) return false;
    const delayedAt = n(c.foeNextAt);
    for (const effect of effectsOf(c, 'me'))
      if (effect.type === 'defending' && effect.endAt !== undefined) effect.endAt = delayedAt + 1;
    addEffect(c, 'foe', {
      id: `calm:${at}`,
      type: 'calm',
      source: ef.source ?? 'interrupt',
      startAt: at,
      endAt: delayedAt + 20,
      value: 2,
    });
    addEffect(c, 'foe', {
      id: `stun:${at}`,
      type: 'stun',
      source: ef.source ?? 'interrupt',
      startAt: at,
      endAt: delayedAt + 1,
      value: 1,
      interrupt: true,
    });
    log(ctx, `蓄力被打断！${rec(c.foe).name}气机一散，下一意图延后 2 拍。`, 'good');
    return true;
  }
  if (type === 'stun' && side === 'foe' && hasEffect(c, 'foe', 'calm')) {
    applyEffect(ctx, c, 'foe', { type: 'weaken', turns: n(ef.turns, 1) + 1 });
    log(ctx, '定神之中，硬控化为压制。', 'good');
    return true;
  }
  // 硬控免疫：stun 结束后进入免疫窗口，连续硬控第 2 次起降级为压制。
  // 这是方案 §3.1 的 CTRL_IMMUNE_TURNS —— 原设计想把控制条做在层数上，但 addEffect
  // 对同类型是替换不叠层，层数控制根本不成立，只能按"次数/窗口"做。
  if (type === 'stun' && side === 'foe' && hasEffect(c, 'foe', 'ctrlImmune')) {
    applyEffect(ctx, c, 'foe', { type: 'weaken', turns: n(ef.turns, 1) + 1 });
    log(ctx, '对方控心已起抗力，硬控化作压制。', 'good');
    return true;
  }
  if (type === 'mpSave' && hasEffect(c, side, type)) return false;
  if (type === 'burst' && hasEffect(c, side, type)) return false;
  const turns = Math.max(1, n(ef.turns, type === 'poison' ? 3 : type === 'regen' ? 3 : 2));
  const effect: EffectState = {
    ...ef,
    id: ef.id ?? `${side}:${type}:${at}:${effectsOf(c, side).length}`,
    type,
    source: ef.source ?? type,
    startAt: at,
    value: n(ef.value, n(ef.v, type === 'shield' ? 0.6 : type === 'meGuard' ? 0.2 : 1)),
    dispel: ef.dispel !== false,
  };
  if (DOT_TYPES.has(type)) {
    effect.tickAt = n(ef.tickAt, at + EFFECT_TICK_INTERVAL);
    effect.endAt = n(ef.endAt, effect.tickAt + turns * EFFECT_TICK_INTERVAL);
    effect.ticksLeft = n(ef.ticksLeft, turns);
    if (type === 'burn' && effect.mul === undefined) effect.mul = 1;
    if (type === 'poison' && effect.pct === undefined) effect.pct = 0.035;
  } else if (type === 'defending') {
    effect.endAt = n(ef.endAt, nextEnemyEvent(c));
    effect.value = n(ef.value, 0.5);
  } else if (type === 'stun' && side === 'foe') {
    effect.endAt = n(ef.endAt, nextEnemyEvent(c));
    // 免疫窗口与硬控同拍开始计算：下一次硬控落在窗口内就会被降级。
    // 用 effects 数组承载，不改 CombatStateSchema（.catchall 已兼容，无需迁移）。
    addEffect(c, 'foe', {
      id: `ctrlImmune:${at}`,
      type: 'ctrlImmune',
      source: 'stun',
      startAt: at,
      // 一个敌方行动间隔 = 一次"回合"；免疫按回合计而不是按拍计。
      endAt: at + Math.max(1, combatCaps(ctx).ctrlImmuneTurns) * 10,
      value: combatCaps(ctx).ctrlImmuneTurns,
    });
  } else if (type === 'moveUsed') {
    effect.endAt = n(ef.endAt, nextEnemyEvent(c));
  } else if (
    !['dodge', 'shield', 'mpSave', 'burst', 'guard', 'counter', 'observed'].includes(type)
  ) {
    effect.endAt = n(ef.endAt, durationEnd(c, turns));
    effect.value = n(ef.value, n(ef.v, type === 'shred' ? 0.2 : 1));
  }
  addEffect(c, side, effect);
  if (type === 'burn' || type === 'poison')
    log(
      ctx,
      side === 'foe' ? `${LABELS[type]}生效。` : `你身上${LABELS[type]}了。`,
      side === 'foe' ? 'good' : 'danger',
    );
  else if (type === 'dodge') log(ctx, '神行符贴身——下一次直接攻击将被规避。', 'good');
  else if (type === 'mpSave') log(ctx, '聚灵符——下一门术法耗灵减半。', 'good');
  else if (type === 'stun' && side === 'foe')
    log(ctx, `${rec(c.foe).name}被镇压，下次行动失效。`, 'good');
  return true;
}

/** Convert P0/P1 scalar status fields exactly once, then delete them. */
export function migrateCombatEffects(c: CombatState): void {
  const at = n(c.clock);
  const add = (
    side: Side,
    type: string,
    source: string,
    extra: Partial<EffectState> = {},
  ): void => {
    const effect: EffectState = {
      id: `legacy:${side}:${type}`,
      type,
      source,
      startAt: at,
      ...extra,
    };
    const turns = n(extra.turns, 1);
    if (DOT_TYPES.has(type)) {
      effect.tickAt = at + EFFECT_TICK_INTERVAL;
      effect.endAt = effect.tickAt + turns * EFFECT_TICK_INTERVAL;
      effect.ticksLeft = turns;
    } else if (type === 'defending' || type === 'stun') {
      effect.endAt = typeof c.foeNextAt === 'number' ? c.foeNextAt + 1 : at + 10;
    } else if (
      !['dodge', 'shield', 'mpSave', 'burst', 'guard', 'counter', 'observed'].includes(type)
    ) {
      effect.endAt = at + turns * 10;
    }
    addEffect(c, side, effect);
  };
  if (n(c.foeBurn) > 0)
    add('foe', 'burn', 'legacy', { turns: n(c.foeBurn), mul: n(c.foeBurnMul, 1) });
  if (n(c.foePoison) > 0)
    add('foe', 'poison', 'legacy', { turns: n(c.foePoison), pct: n(c.foePoisonPct, 0.035) });
  if (n(c.foeWeaken) > 0) add('foe', 'weaken', 'legacy', { turns: n(c.foeWeaken) });
  if (n(c.foeShred) > 0)
    add('foe', 'shred', 'legacy', { turns: n(c.foeShred), value: n(c.foeShredV, 0.2) });
  if (n(c.foeSlow) > 0) add('foe', 'slow', 'legacy', { turns: n(c.foeSlow) });
  if (n(c.foeCalm) > 0) add('foe', 'calm', 'legacy', { turns: n(c.foeCalm), value: n(c.foeCalm) });
  if (n(c.foeStun) > 0) add('foe', 'stun', 'legacy', { turns: n(c.foeStun), value: n(c.foeStun) });
  if (n(c.foeGuard) > 0) add('foe', 'guard', 'legacy', { value: n(c.foeGuard) });
  if (n(c.foeCounter) > 0) add('foe', 'counter', 'legacy', { value: n(c.foeCounter) });
  if (n(c.meGuard) > 0 && n(c.meGuardTurns) > 0)
    add('me', 'meGuard', 'legacy', { turns: n(c.meGuardTurns), value: n(c.meGuard) });
  if (c.meDodge) add('me', 'dodge', 'legacy', { value: 1 });
  if (n(c.talShield) > 0) add('me', 'shield', 'legacy', { value: n(c.talShield) });
  if (c.meMpSave) add('me', 'mpSave', 'legacy', { value: 1 });
  if (c.meBurst) add('me', 'burst', 'legacy', { value: 1 });
  if (n(c.meRegen) > 0) add('me', 'regen', 'legacy', { turns: n(c.meRegen) });
  if (n(c.mePoison) > 0)
    add('me', 'poison', 'legacy', { turns: n(c.mePoison), pct: n(c.mePoisonPct, 0.03) });
  if (n(c.meBurn) > 0)
    add('me', 'burn', 'legacy', { turns: n(c.meBurn), pct: n(c.meBurnPct, 0.03), mul: 1 });
  if (n(c.meSlow) > 0) add('me', 'slow', 'legacy', { turns: n(c.meSlow) });
  if (n(c.meLock) > 0) add('me', 'lock', 'legacy', { turns: n(c.meLock) });
  if (n(c.meFrail) > 0) add('me', 'frail', 'legacy', { turns: n(c.meFrail) });
  if (c.defending) add('me', 'defending', 'legacy', { value: 0.5 });
  if (c.observed) add('me', 'observed', 'legacy', { value: 1 });
  if (n(c.foeMark) > 0) add('foe', 'mark', 'legacy', { turns: n(c.foeMark), value: n(c.foeMark) });
  if (n(c.talBuffTurns) > 0 && n(c.talBuff) > 0)
    add('me', 'talBuff', 'legacy', { turns: n(c.talBuffTurns), value: n(c.talBuff) });
  for (const key of Object.keys(ALIASES)) delete c[key];
  for (const key of [
    'foeBurnMul',
    'foePoisonPct',
    'foeShredV',
    'meGuardTurns',
    'mePoisonPct',
    'meBurnPct',
    'talBuffTurns',
    'burnFresh',
    'poisonFresh',
    'meBurnFresh',
  ])
    delete c[key];
}

/**
 * W4-4 灵兽显化被动（三阶）：狐火灼烧 / 崩山破防 / 引雷雷击。
 * 只在主战兽显化且已到三阶时触发；黄金路径（contentDraw:false）不写状态，避免 frames 漂移。
 */
export function beastOnHit(ctx: CmdCtx, c: CombatState, _damage: number): number {
  if (ctx.contentDraw === false) return 0;
  const field = rec(c.beast);
  if (!field || n(field.hp, 0) <= 0) return 0;
  if (n(field.evol, 1) < 3) return 0;
  const id = String(field.id ?? '');
  if (id === 'huyao') {
    applyEffect(ctx, c, 'foe', { type: 'burn', source: 'beast', turns: 2, mul: 1 });
    log(ctx, '狐火顺着爪痕爬上敌身，烧得他衣角发焦。', 'combo');
    return 0;
  }
  if (id === 'shixiong') {
    applyEffect(ctx, c, 'foe', { type: 'mark', source: 'beast', turns: 1, value: 1 });
    log(ctx, '崩山一击砸在甲胄接缝上，护体气机被拍开一道口子。', 'combo');
    return 0;
  }
  if (id === 'leiying') {
    const extra = Math.max(1, Math.round(n(rec(c.foe).hpMax, 1) * 0.06));
    log(ctx, `雷羽一振，天上追落一道雷（追加 ${extra}）。`, 'combo');
    return extra;
  }
  return 0;
}
