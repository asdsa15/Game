import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, EffectState, FoeState, IntentState } from '../state/combat.ts';
import { advanceCultivationTime, table } from './cultivate.ts';
import { companionGuard } from './companions.ts';
import { battleDefGuard } from './combat-bonus.ts';
import { beastFirstTurnDodgeRate } from './beast-passive.ts';
import { seasonFactors } from './season.ts';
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
import { clampBurnMul, clampPoisonPct, combatCaps } from './combat-caps.ts';
import { ensureIntentQueue, takeIntent } from './combat-intent.ts';
import { highCombatLine } from './high-combat-text.ts';
import { combatPosition, setCombatPosition } from './combat-position.ts';
import {
  DOT_TYPES,
  EFFECT_TICK_INTERVAL,
  applyEffect,
  consumeEffect,
  effectIsActive,
  effectValue,
  effectsOf,
  hasEffect,
  removeEffect,
  setEffects,
  type Side,
} from './combat-effect-state.ts';
import { resolveDungeonVictory } from './dungeon.ts';
import { settleTrialVictory } from './trial.ts';
import { failEventChain, resolveEventChainVictory } from './event-chain.ts';
import { resolveShadowVictory } from './shadow.ts';
import { finishPracticeCombat, isPracticeCombat } from './combat-practice.ts';

export {
  EFFECT_TICK_INTERVAL,
  applyEffect,
  consumeEffect,
  effectTicks,
  effectValue,
  hasEffect,
  migrateCombatEffects,
  reduceEffectTicks,
  removeEffect,
} from './combat-effect-state.ts';

export function nextEffectAt(c: CombatState, fromAt: number): number {
  let next = Number.POSITIVE_INFINITY;
  for (const side of ['me', 'foe'] as const)
    for (const effect of effectsOf(c, side)) {
      if (effect.endAt !== undefined && n(effect.endAt) <= fromAt) {
        next = Math.min(next, fromAt);
        continue;
      }
      if (!effectIsActive(effect, c)) continue;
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
    // mul 由内容表给定，无 clamp 时一张表就能把 Boss 融了（方案 §0.5.4）。
    const mul = clampBurnMul(n(effect.mul, 1), combatCaps(ctx));
    const damage = Math.max(1, Math.round(foe.hpMax * 0.045 * mul));
    foe.hp = Math.max(0, foe.hp - damage);
    log(ctx, `${foe.name}身上火势未熄，灼伤 ${damage}`, 'good');
    if (foe.hp <= 0) settleWin(ctx, c);
  } else if (side === 'foe' && effect.type === 'poison') {
    const pct = clampPoisonPct(n(effect.pct, 0.035), combatCaps(ctx));
    const damage = Math.max(1, Math.round(foe.hpMax * pct));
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
    } else if (isPracticeCombat(c)) {
      finishPracticeCombat(ctx, c, 'exit', `${foe.name}收招退去，演武结束`);
      return false;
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
      else if (isPracticeCombat(c)) {
        finishPracticeCombat(ctx, c, 'exit', `${foe.name}收招退去，演武结束`);
        return false;
      } else {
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
  // W4-4 狐媚：战起首回合有一次 8% 闪避，一场只用一次。
  // 黄金路径（contentDraw:false）不掷骰、不写标记，否则固定序列的 frames 会漂移。
  if (ctx.contentDraw !== false) {
    const dodgeRate = beastFirstTurnDodgeRate(ctx, c);
    if (dodgeRate > 0 && ctx.rng.next() < dodgeRate) {
      c.beastDodgeUsed = true;
      log(ctx, '狐影一晃，你脚下错开半步，这一击扑了个空。', 'good');
      removeEffect(c, 'me', 'defending');
      removeEffect(c, 'me', 'moveUsed');
      ensureIntentQueue(ctx, c);
      return true;
    }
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
  const rangedEvade =
    intent.type === 'burst' && intent.targetPosition === 'near' && combatPosition(c).me === 'far';
  if (rangedEvade) {
    base *= 0.55;
    log(ctx, '你早早拉远身位避开锋芒，重击威力大减。', 'good');
  }
  const reduction = Math.max(
    hasEffect(c, 'me', 'defending') ? effectValue(c, 'me', 'defending', 0.5) : 0,
    effectValue(c, 'me', 'shield'),
    effectValue(c, 'me', 'meGuard'),
  );
  if (reduction > 0) base *= Math.min(0.95, Math.max(0.05, 1 - reduction));
  consumeEffect(c, 'me', 'shield');
  // W4-4：玄甲/负碑形态护主减伤（上限 30%，battleDefGuard 内已 clamp）。
  const evoGuard = battleDefGuard(ctx);
  if (evoGuard > 0) base *= 1 - evoGuard;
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
    // 受击化力（增量文本第二批）：金丹以上、且真被压到减伤/格挡时出一条，纯气氛。
    if (reduction > 0 || evoGuard > 0 || hasEffect(c, 'me', 'defending')) {
      const guardLine = highCombatLine(ctx, c, 'guard', 0.4);
      if (guardLine) log(ctx, guardLine, '');
    }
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
    const heavyHit = intent.type === 'burst' || n(intent.mul, 1) >= 1.2 || n(intent.hits, 1) >= 2;
    if (hasEffect(c, 'me', 'defending') && heavyHit) {
      const beforeMp = vnum(ctx, 'mp');
      const mpGain = Math.max(12, Math.round(vnum(ctx, 'mpMax') * 0.1));
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), beforeMp + mpGain));
      const gained = vnum(ctx, 'mp') - beforeMp;
      applyEffect(ctx, c, 'me', { type: 'observed', source: 'parry', value: 1 });
      log(
        ctx,
        gained > 0
          ? `借力打力，卸去来势（灵力 +${gained}，看破敌手破绽）。`
          : '借力打力，卸去来势（看破敌手破绽）。',
        'good',
      );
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
  if (isPracticeCombat(c)) {
    finishPracticeCombat(ctx, c, 'win');
    return;
  }
  const foe = rec(c.foe) as unknown as FoeState;
  const tally = rec(view(ctx).tally);
  tally.warWin = n(tally.warWin) + 1;
  tally.kill = n(tally.kill) + 1;
  setv(ctx, 'tally', tally);
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  if (settleTrialVictory(ctx, c as unknown as Record<string, unknown>)) {
    log(ctx, `${foe.name}被你斩落，历练关卡告破。`, 'good');
    advanceCultivationTime(ctx, 1);
    return;
  }
  if (resolveDungeonVictory(ctx, c)) {
    log(ctx, `${foe.name}的气机散去，秘境让开前路。`, 'good');
    advanceCultivationTime(ctx, 1);
    return;
  }
  if (resolveEventChainVictory(ctx, c as unknown as Record<string, unknown>)) {
    log(ctx, `${foe.name}伏诛，因果线又收紧了一寸。`, 'good');
    return;
  }
  if (resolveShadowVictory(ctx, c as unknown as Record<string, unknown>)) {
    return;
  }
  const loot = Math.round(
    (100 + foe.rank * 200) *
      fateMul(ctx, 'loot') *
      (ctx.isolateWorld ? 1 : seasonFactors(ctx.s.meta).drop),
  );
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
  const drop = ctx.isolateWorld ? 1 : seasonFactors(ctx.s.meta).drop;
  const vengeance = !!c.isVengeance;
  if (pool && (vengeance || ctx.rng.next() < 0.45 * drop)) {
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
  const basic = Array.isArray(basicRows) && !vengeance && ctx.rng.next() < 0.12 * drop;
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
  if (isPracticeCombat(c)) {
    finishPracticeCombat(ctx, c, 'lose');
    return;
  }
  const dungeonOrigin = rec(c.origin).kind === 'dungeon';
  // 仅当 origin 与当前 active 链/第三幕匹配时才断线（过期原局失败不牵连别条链）。
  if (rec(c.origin).kind === 'chain') failEventChain(ctx, c as unknown as Record<string, unknown>);
  // 所有败北出口都先清理战斗态；秘境单局进度与死亡处置各自保留。
  setv(ctx, 'combat', null);
  if (ctx.rng.next() < 0.4) {
    ctx.s.meta.phase = 'dying';
    ctx.emit({ type: 'phase', from: 'combat', to: 'dying' });
    return;
  }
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

export { beastOnHit } from './combat-effect-state.ts';
