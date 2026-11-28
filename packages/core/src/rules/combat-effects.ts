import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, EffectState, FoeState, IntentState } from '../state/combat.ts';
import { advanceCultivationTime, table } from './cultivate.ts';
import { companionGuard } from './companions.ts';
import {
  arr,
  combatGap,
  computePower,
  deflect,
  fateMul,
  gapMul,
  isShen,
  log,
  n,
  pick,
  randomCombatLine,
  rec,
  setv,
  vnum,
  view,
} from './combat-model.ts';
import { ensureIntentQueue, interruptCurrentIntent, takeIntent } from './combat-intent.ts';
import { setCombatPosition } from './combat-position.ts';
import { resolveDungeonVictory } from './dungeon.ts';

export const EFFECT_TICK_INTERVAL = 4;
const DOT_TYPES = new Set(['burn', 'poison', 'regen']);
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

type Side = 'foe' | 'me';

function effectsOf(c: CombatState, side: Side): EffectState[] {
  const effects = rec(c.effects);
  return arr(effects[side]) as EffectState[];
}

function setEffects(c: CombatState, side: Side, effects: EffectState[]): void {
  c.effects = { me: effectsOf(c, 'me'), foe: effectsOf(c, 'foe'), [side]: effects };
}

function canonicalType(type: string): string {
  return ALIASES[type] ?? type.replace(/^(foe|me)/, '');
}

function active(effect: EffectState, c: CombatState): boolean {
  return effect.endAt === undefined || n(effect.endAt) > n(c.clock);
}

export function effectValue(c: CombatState, side: Side, id: string, fallback = 0): number {
  const type = canonicalType(id);
  const effect = effectsOf(c, side).find((item) => item.type === type && active(item, c));
  if (!effect) return fallback;
  return n(effect.mul, n(effect.pct, n(effect.value, n(effect.v, 1))));
}

export function hasEffect(c: CombatState, side: Side, id: string): boolean {
  const type = canonicalType(id);
  return effectsOf(c, side).some((item) => item.type === type && active(item, c));
}

export function effectTicks(c: CombatState, side: Side, id: string): number {
  const type = canonicalType(id);
  return effectsOf(c, side).find((item) => item.type === type && active(item, c))?.ticksLeft ?? 0;
}

export function reduceEffectTicks(c: CombatState, side: Side, id: string, amount = 1): void {
  const type = canonicalType(id);
  const effect = effectsOf(c, side).find((item) => item.type === type && active(item, c));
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
    (item) => (item.id === id || item.type === canonicalType(id)) && active(item, c),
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

export function nextEffectAt(c: CombatState, fromAt: number): number {
  let next = Number.POSITIVE_INFINITY;
  for (const side of ['me', 'foe'] as const)
    for (const effect of effectsOf(c, side)) {
      if (effect.endAt !== undefined && n(effect.endAt) <= fromAt) {
        next = Math.min(next, fromAt);
        continue;
      }
      if (!active(effect, c)) continue;
      const at = DOT_TYPES.has(effect.type)
        ? n(effect.tickAt)
        : n(effect.endAt, Number.POSITIVE_INFINITY);
      if (at <= fromAt) next = Math.min(next, fromAt);
      else next = Math.min(next, at);
    }
  return next;
}

function applyDot(ctx: CmdCtx, c: CombatState, side: Side, effect: EffectState): void {
  const foe = rec(c.foe) as unknown as FoeState;
  if (side === 'foe' && effect.type === 'burn') {
    const damage = Math.max(1, Math.round(foe.hpMax * 0.045 * n(effect.mul, 1)));
    foe.hp = Math.max(0, foe.hp - damage);
    log(ctx, `${foe.name}身上火势未熄，灼伤 ${damage}`, 'good');
    if (foe.hp <= 0) settleWin(ctx, c);
  } else if (side === 'foe' && effect.type === 'poison') {
    const damage = Math.max(1, Math.round(foe.hpMax * n(effect.pct, 0.035)));
    foe.hp = Math.max(0, foe.hp - damage);
    log(ctx, `${foe.name}毒发，真伤 ${damage}`, 'good');
    if (foe.hp <= 0) settleWin(ctx, c);
  } else if (side === 'me' && effect.type === 'regen') {
    const heal = Math.max(1, Math.round(vnum(ctx, 'hpMax') * 0.04));
    setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
    log(ctx, `生生丹药力流转，气血 +${heal}`, 'good');
  } else if (side === 'me' && (effect.type === 'burn' || effect.type === 'poison')) {
    const damage = Math.max(1, Math.round(vnum(ctx, 'hpMax') * n(effect.pct, 0.03)));
    setv(ctx, 'hp', Math.max(0, vnum(ctx, 'hp') - damage));
    log(ctx, `你${effect.type === 'burn' ? '余焰灼身' : '毒发'}，气血 −${damage}`, 'danger');
    if (vnum(ctx, 'hp') <= 0) settleLose(ctx, c);
  }
}

/** Settle every due tick/expiry while crossing logical time; returns false if combat ended. */
export function tickCombatEffects(ctx: CmdCtx, c: CombatState, targetAt: number): boolean {
  let guard = 0;
  while (ctx.s.meta.phase === 'combat' && guard++ < 1000) {
    const due = nextEffectAt(c, n(c.clock));
    if (due > targetAt) break;
    c.clock = Math.max(n(c.clock), due);
    for (const side of ['me', 'foe'] as const) {
      const effects = effectsOf(c, side);
      for (const effect of effects) {
        if (
          DOT_TYPES.has(effect.type) &&
          n(effect.tickAt) === due &&
          n(effect.tickAt) < n(effect.endAt)
        ) {
          applyDot(ctx, c, side, effect);
          effect.tickAt = due + EFFECT_TICK_INTERVAL;
          effect.ticksLeft = Math.max(0, n(effect.ticksLeft) - 1);
        }
      }
      setEffects(
        c,
        side,
        effects.filter((effect) => n(effect.endAt, Number.POSITIVE_INFINITY) > due),
      );
    }
    if (ctx.s.meta.phase !== 'combat') return false;
  }
  c.clock = Math.max(n(c.clock), targetAt);
  return ctx.s.meta.phase === 'combat';
}

function moveFoe(ctx: CmdCtx, c: CombatState, intent: IntentState): void {
  if (intent.targetPosition && setCombatPosition(c, 'foe', intent.targetPosition))
    log(
      ctx,
      `${rec(c.foe).name}${intent.targetPosition === 'near' ? '突进' : '拉远'}，距离转为${intent.targetPosition}。`,
    );
}

export function foeTurn(ctx: CmdCtx, c: CombatState): boolean {
  const foe = rec(c.foe) as unknown as FoeState;
  const gap = combatGap(ctx, c);
  const intent = takeIntent(c);
  if (!intent) return true;
  c.round = n(c.round) + 1;
  moveFoe(ctx, c, intent);
  if (consumeEffect(c, 'foe', 'stun')) {
    log(ctx, `${foe.name}被镇压之势未散，这一招没能出手。`, 'good');
    removeEffect(c, 'me', 'defending');
    ensureIntentQueue(ctx, c);
    return true;
  }
  if (foe.trait === 'slippery' && foe.hp <= foe.hpMax * 0.5 && ctx.rng.next() < 0.35) {
    if (c.noFoeFlee) {
      log(ctx, `${foe.name}欲遁，为锁灵阵所遏。`, 'good');
      foe.trait = 'normal';
    } else {
      setv(ctx, 'combat', null);
      ctx.s.meta.phase = 'play';
      log(ctx, `${randomCombatLine(ctx, 'foeFlee')}\u3000${foe.name}遁走了。`);
      advanceCultivationTime(ctx, 1);
      return false;
    }
  }
  c.momentum = Math.min(3, n(c.momentum) + (n(c.round) > 0 && n(c.round) % 3 === 0 ? 1 : 0));
  const mom = [1, 1.1, 1.2, 1.35][n(c.momentum)] ?? 1;
  if (['gather', 'guard', 'counter', 'flee', 'charge', 'move'].includes(intent.type)) {
    if (intent.type === 'gather') {
      removeEffect(c, 'foe', 'guard');
      log(ctx, `${foe.name}闭目聚气，灵力暗复，门户大开。`);
    } else if (intent.type === 'guard') {
      applyEffect(ctx, c, 'foe', { type: 'guard', value: n(intent.v, 0.4) });
      log(ctx, `${foe.name}双臂交叠，护住周身。`);
    } else if (intent.type === 'counter') {
      applyEffect(ctx, c, 'foe', { type: 'counter', value: n(intent.v, 0.5) });
      log(ctx, `${foe.name}摆出反击架势。`);
    } else if (intent.type === 'flee') {
      if (c.noFoeFlee) log(ctx, `${foe.name}欲遁，为锁灵阵所遏。`, 'good');
      else {
        setv(ctx, 'combat', null);
        ctx.s.meta.phase = 'play';
        log(ctx, `${foe.name}虚晃一招，转身遁走了。`);
        advanceCultivationTime(ctx, 1);
        return false;
      }
    } else if (intent.type === 'charge')
      log(ctx, `${foe.name}${intent.name}，气机暗蓄而未发（下拍释放，可打断）。`);
    removeEffect(c, 'me', 'defending');
    removeEffect(c, 'me', 'moveUsed');
    ensureIntentQueue(ctx, c);
    return true;
  }
  const ratio = Math.min(
    2.5,
    Math.max(0.35, Math.sqrt(computePower(ctx) / Math.max(1, foe.power))),
  );
  let base =
    ((vnum(ctx, 'hpMax') * 0.15) / ratio) *
    (0.8 + ctx.rng.next() * 0.4) *
    mom *
    gapMul(gap).inc *
    (intent.mul || 1);
  if (hasEffect(c, 'foe', 'weaken')) base *= 0.7;
  if (hasEffect(c, 'foe', 'slow')) base *= 0.85;
  if (foe.trait === 'brute') base *= 1.25;
  if (foe.trait === 'veteran') base *= 0.9;
  base *= 1 - Math.min(0.55, deflect(ctx, c, 'me'));
  if (hasEffect(c, 'me', 'frail')) base *= 1.25;
  if (c.stance === 'shouzhong' && !rec(c.stanceUsed).stGuard) {
    base *= 0.7;
    c.stanceUsed = { ...rec(c.stanceUsed), stGuard: true };
  }
  const reduction = Math.max(
    hasEffect(c, 'me', 'defending') ? effectValue(c, 'me', 'defending', 0.5) : 0,
    effectValue(c, 'me', 'shield'),
    effectValue(c, 'me', 'meGuard'),
  );
  if (reduction > 0) base *= Math.min(0.95, Math.max(0.05, 1 - reduction));
  consumeEffect(c, 'me', 'shield');
  const natal = rec(view(ctx).benming);
  if (natal.form === 'bell') base *= 0.94;
  let total = 0;
  const hits = intent.hits || 1;
  for (let h = 0; h < hits; h++) {
    const damage = Math.round(base * (hits > 1 ? 0.9 + ctx.rng.next() * 0.2 : 1));
    if (h === 0 && consumeEffect(c, 'me', 'dodge')) {
      log(ctx, `神行符身形一晃，${foe.name}这一击落了空。`, 'good');
      continue;
    }
    if (companionGuard(ctx, c, damage)) continue;
    setv(ctx, 'hp', Math.max(0, vnum(ctx, 'hp') - damage));
    total += damage;
  }
  if (total > 0) {
    log(
      ctx,
      `${randomCombatLine(ctx, deflect(ctx, c, 'me') >= 0.25 ? 'fDefl' : 'fHit')}\u3000${foe.name}「${intent.name}」气血 −${total}`,
      'danger',
    );
    if (n(c.shiLayers) < 4) {
      if (hasEffect(c, 'me', 'defending')) {
        c.shiLayers = n(c.shiLayers) + 1;
        if (n(c.shiLayers) === 4) log(ctx, '势蓄满了。', 'good');
      } else {
        c.shiHit = n(c.shiHit) + 1;
        if (n(c.shiHit) >= 3) {
          c.shiHit = 0;
          c.shiLayers = n(c.shiLayers) + 1;
        }
      }
    }
  }
  for (const ef of intent.effects ?? []) applyEffect(ctx, c, 'me', ef);
  removeEffect(c, 'me', 'defending');
  removeEffect(c, 'me', 'moveUsed');
  if (vnum(ctx, 'hp') <= 0) {
    settleLose(ctx, c);
    return false;
  }
  ensureIntentQueue(ctx, c);
  return true;
}

function addMat(ctx: CmdCtx, id: string, count: number): void {
  const bag = rec(view(ctx).bagMat);
  bag[id] = n(bag[id]) + count;
  setv(ctx, 'bagMat', bag);
}
export function settleWin(ctx: CmdCtx, c: CombatState): void {
  const foe = rec(c.foe) as unknown as FoeState;
  const tally = rec(view(ctx).tally);
  tally.warWin = n(tally.warWin) + 1;
  tally.kill = n(tally.kill) + 1;
  setv(ctx, 'tally', tally);
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  if (resolveDungeonVictory(ctx, c)) {
    log(ctx, `${foe.name}的气机散去，秘境让开前路。`, 'good');
    return;
  }
  const loot = Math.round((100 + foe.rank * 200) * fateMul(ctx, 'loot'));
  setv(ctx, 'stones', vnum(ctx, 'stones') + loot);
  setv(ctx, 'fame', vnum(ctx, 'fame') + 5);
  const ledger = rec(view(ctx).ledger);
  const income = arr(ledger.income);
  income.push({ label: '斗法所得', amount: loot });
  ledger.income = income;
  setv(ctx, 'ledger', ledger);
  log(ctx, `${randomCombatLine(ctx, 'kill')}。`, 'danger');
  log(
    ctx,
    isShen(ctx) ? `散去对方的香火，得灵石 ${loot}。` : `一剑毕${foe.name}，得灵石 ${loot}。`,
    'danger',
  );
  const pools = table<Record<string, { mats: string[]; w: number[] } | string[]>>(ctx, 'FOE_LOOT');
  const poolValue = pools[foe.style] ?? pools.sword;
  const pool = poolValue && !Array.isArray(poolValue) ? poolValue : undefined;
  const vengeance = !!c.isVengeance;
  if (pool && (vengeance || ctx.rng.next() < 0.45)) {
    let roll = ctx.rng.next() * pool.w.reduce((a, b) => a + b, 0);
    let id = pool.mats[0] ?? 'tieMu';
    for (let i = 0; i < pool.mats.length; i++) {
      roll -= pool.w[i] ?? 1;
      if (roll <= 0) {
        id = pool.mats[i] ?? id;
        break;
      }
    }
    addMat(ctx, id, 1);
    log(ctx, `搜其遗物，得「${id}」×1。`, 'good');
  }
  const basicRows = pools.basic;
  const basic = Array.isArray(basicRows) && !vengeance && ctx.rng.next() < 0.12;
  if (basic) {
    const id = pick(basicRows, ctx.rng.next);
    if (String(id).startsWith('fu')) {
      const bags = rec(view(ctx).talismans);
      bags[String(id)] = n(bags[String(id)]) + 1;
      setv(ctx, 'talismans', bags);
    } else {
      const bags = rec(view(ctx).bag);
      bags[String(id)] = n(bags[String(id)]) + 1;
      setv(ctx, 'bag', bags);
    }
  }
  const insight = Math.max(1, Math.round(foe.power * 0.35));
  if (isShen(ctx)) {
    const room = Math.max(
      0,
      n(
        table<Record<string, unknown>[]>(ctx, 'PILLARS')[n(rec(ctx.s.domains.cultivate).pillar)]
          ?.need,
      ) - vnum(ctx, 'xianghuo'),
    );
    const gain = Math.min(room, insight);
    if (gain > 0) {
      setv(ctx, 'xianghuo', vnum(ctx, 'xianghuo') + gain);
      log(ctx, `香客把这场斗法传成了神迹，香火 +${Math.round(gain)}。`, 'good');
    }
  } else {
    const need = n(
      table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS')[n(rec(ctx.s.domains.cultivate).xRealm)]
        ?.need,
    );
    const gain = Math.max(0, Math.min(need - vnum(ctx, 'xiuwei'), insight));
    if (gain > 0) {
      setv(ctx, 'xiuwei', vnum(ctx, 'xiuwei') + gain);
      ctx.emit({
        type: 'log',
        cat: 'cult',
        text: `生死之间有一线明悟，修为 +${Math.round(gain)}。`,
        cls: 'good',
      });
    }
  }
  advanceCultivationTime(ctx, 1);
}
export function settleLose(ctx: CmdCtx, c: CombatState): void {
  const dungeonOrigin = rec(c.origin).kind === 'dungeon';
  // 秘境战斗退出战斗态，但保留单局进度；死亡时随 existing dying 流程等待后续处置。
  if (dungeonOrigin) setv(ctx, 'combat', null);
  if (ctx.rng.next() < 0.4) {
    ctx.s.meta.phase = 'dying';
    ctx.emit({ type: 'phase', from: 'combat', to: 'dying' });
    return;
  }
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  setv(ctx, 'hp', 1);
  setv(ctx, 'stones', Math.floor(vnum(ctx, 'stones') * 0.5));
  setv(ctx, 'followers', Math.round(vnum(ctx, 'followers') * 0.6));
  log(
    ctx,
    dungeonOrigin ? '你重伤退出秘境战局，仍在原处调息。' : '重伤而仆。及醒，资财尽失。',
    'danger',
  );
  advanceCultivationTime(ctx, 1);
}
export { beastAttackBonus as beastBonus } from './companions.ts';
