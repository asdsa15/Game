import type { CmdCtx } from '../engine/ctx.ts';
import { advanceCultivationTime, clamp, table } from './cultivate.ts';
import {
  arr,
  artBonus,
  combatRank,
  fateAdd,
  fateMul,
  gongfaEffect,
  log,
  n,
  notice,
  positionRank,
  realmIdxRank,
  rec,
  setv,
  talBuffMul,
  vnum,
  view,
} from './combat-model.ts';
import { beastFleeBonus } from './beast-passive.ts';
import { resolveFavor, resolveShi, resolveTalisman } from './combat-resolvers.ts';
import {
  applyEffect,
  effectTicks,
  effectValue,
  hasEffect,
  reduceEffectTicks,
  removeEffect,
  settleWin,
} from './combat-effects.ts';
import { nextIntent } from './combat-intent.ts';
import { finishPracticeCombat, isPracticeCombat } from './combat-practice.ts';
import { COMBAT_PILL_LIMIT, combatPillReuseBlockReason } from './combat-clock.ts';
import type { CombatActionContext, CombatActionResult } from './combat-action-skills.ts';

const REJECTED: CombatActionResult = { damage: 0, note: '', accepted: false };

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

export function executeTalisman(ac: CombatActionContext, arg: unknown): CombatActionResult {
  const { ctx, c, foe, gap, ratio } = ac;
  const id = String(arg ?? '');
  const row = table<Record<string, unknown>[]>(ctx, 'TALISMANS').find((t) => t.id === id);
  if (!row || n(rec(view(ctx).talismans)[id]) < 1 || row.use !== 'combat') {
    notice(ctx, '没有这张符');
    return REJECTED;
  }
  const cd = rec(c.cooldowns);
  if (n(cd[`tal:${id}`]) > n(c.clock)) {
    notice(ctx, '此符冷却中');
    return REJECTED;
  }
  if (
    row.kind === 'cleanse' &&
    !['poison', 'burn', 'slow', 'lock'].some((key) => hasEffect(c, 'me', key))
  ) {
    notice(ctx, '身上无可净化之负面');
    return REJECTED;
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
    if (isPracticeCombat(c)) {
      finishPracticeCombat(ctx, c, 'exit', `试用了「${row.name}」脱身`);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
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
      applyEffect(ctx, c, effect?.type === 'cleanse' ? 'me' : 'foe', effect ?? { type: 'weaken' });
  } else if (resolved.kind === 'atk') {
    if (resolved.interrupt) applyEffect(ctx, c, 'foe', { type: 'interrupt' });
    if (effect && ['burn', 'slow'].includes(effect.type)) applyEffect(ctx, c, 'foe', effect);
    if (resolved.burnConsumed) reduceEffectTicks(c, 'foe', 'burn');
  }
  if (hasEffect(c, 'foe', 'guard') && resolved.damage > 0) removeEffect(c, 'foe', 'guard');
  return {
    damage: resolved.damage,
    note:
      (resolved.note || `贴「${row.name}」`) +
      (row.el
        ? `（${table<Record<string, { name: string }>>(ctx, 'ELEMENTS')[String(row.el)]?.name ?? row.el}）`
        : ''),
    accepted: true,
  };
}

export function executeShi(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, gap } = ac;
  if (n(c.shiLayers) < 1) {
    notice(ctx, '还没有势');
    return REJECTED;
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
  return {
    damage: resolved.damage,
    note: `借势反震（${layers} 层），守势未撤${heal ? `，气血 +${heal}` : ''}`,
    accepted: true,
  };
}

export function executeFavor(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, common } = ac;
  const hook = arr(view(ctx).hooksGiven)
    .map(rec)
    .find((h) => !h.done && (!view(ctx).favorPending || rec(view(ctx).favorPending).to === h.to));
  if (!hook) {
    notice(ctx, '此刻无人可援');
    return REJECTED;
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
  const result: CombatActionResult = {
    damage,
    note: `${hook.to}来了，一击即退：造成 ${damage}`,
    accepted: true,
  };
  if (foe.hp <= 0) {
    settleWin(ctx, c);
    return { ...result, ended: true };
  }
  return result;
}

export function executePill(ac: CombatActionContext, arg: unknown): CombatActionResult {
  const { ctx, c } = ac;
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
    return REJECTED;
  }
  if (n(c.pillCount) >= COMBAT_PILL_LIMIT) {
    notice(ctx, '本场丹药已用尽');
    return REJECTED;
  }
  const pillReason = combatPillReuseBlockReason(c, String(row.id));
  if (pillReason) {
    notice(ctx, pillReason);
    return REJECTED;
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
  } else if (type === 'regen') applyEffect(ctx, c, 'me', { type: 'regen', turns: n(row.turns, 3) });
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
  return { damage: 0, note: `服 ${row.name}${note ? `：${note}` : ''}`, accepted: true };
}

export function executeBluff(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe } = ac;
  const odds = clamp(
    0.25 +
      n(rec(view(ctx).stats).insight) * 0.02 +
      vnum(ctx, 'fame') / 2000 -
      (foe.rank - combatRank(ctx, c)) * 0.05,
    0.05,
    0.7,
  );
  if (ctx.rng.next() < odds) {
    if (isPracticeCombat(c)) {
      finishPracticeCombat(ctx, c, 'exit', `虚张声势奏效，${foe.name}收手退去`);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    setv(ctx, 'combat', null);
    ctx.s.meta.phase = 'play';
    setv(ctx, 'fame', vnum(ctx, 'fame') + 3);
    log(ctx, '数言甫毕，彼却半步，回身而去。', 'good');
    advanceCultivationTime(ctx, 1);
    return { damage: 0, note: '', accepted: true, ended: true };
  }
  return { damage: 0, note: '他不信你', accepted: true };
}

export function executeFlee(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, gap } = ac;
  if (isPracticeCombat(c)) {
    finishPracticeCombat(ctx, c, 'exit');
    return { damage: 0, note: '', accepted: true, ended: true };
  }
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
  return { damage: 0, note: '走不脱', accepted: true };
}

export function executeTalk(ac: CombatActionContext): CombatActionResult {
  const { ctx, c, foe, gap } = ac;
  const odds = clamp(
    0.2 +
      (n(rec(view(ctx).stats).fate) + n(gongfaEffect(ctx).fate)) * 0.02 -
      gap.gap * 0.1 -
      (foe.rank - combatRank(ctx, c)) * 0.01,
    0.05,
    0.6,
  );
  if (ctx.rng.next() < odds) {
    if (isPracticeCombat(c)) {
      finishPracticeCombat(ctx, c, 'exit', `以言周旋奏效，${foe.name}收势作罢`);
      return { damage: 0, note: '', accepted: true, ended: true };
    }
    setv(ctx, 'combat', null);
    ctx.s.meta.phase = 'play';
    log(ctx, `以言周旋，${foe.name}杀意遂敛。`, 'good');
    advanceCultivationTime(ctx, 1);
    return { damage: 0, note: '', accepted: true, ended: true };
  }
  return { damage: 0, note: '不为所动', accepted: true };
}
