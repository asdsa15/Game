import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import {
  requireCombat,
  type CombatOrigin,
  type CombatState,
  type FoeState,
  FoeSchema,
} from '../../state/combat.ts';
import { advanceCultivationTime, table } from '../../rules/cultivate.ts';
import {
  arr,
  computePower,
  isShen,
  log,
  n,
  notice,
  pick,
  positionRank,
  rankBase,
  rec,
  realmIdxRank,
  setv,
  vnum,
  view,
} from '../../rules/combat-model.ts';
import { executeCombatAction } from '../../rules/combat-action.ts';
import { refreshCombatActions } from '../../rules/combat-actions.ts';
import { ensureIntentQueue } from '../../rules/combat-intent.ts';
import { combatRangeBlockReason } from '../../rules/combat-position.ts';
import {
  advanceCombatClock,
  COMBAT_PILL_LIMIT,
  combatActionBlockReason,
  completeCombatAction,
  ensureCombatClock,
} from '../../rules/combat-clock.ts';
import { deployCompanions } from '../../rules/companions.ts';
import { requirePlay } from '../cultivate/shared.ts';

export interface CombatActionArgs {
  sub: string;
  arg?: unknown;
}

export interface StartCombatArgs {
  counter?: boolean;
  origin?: CombatOrigin;
  foe?: Partial<FoeState>;
}

/** 旧 startCombat 的纯规则版；随机顺序与旧引擎一致。 */
export const cmdStartCombat: Command<StartCombatArgs | undefined> = (ctx, args) => {
  requirePlay(ctx);
  const foeOverride = FoeSchema.partial().parse(args?.foe ?? {});
  const counter = !!args?.counter;
  const maxRealm = isShen(ctx)
    ? 7
    : table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS').length - 1;
  const up = counter ? 1 : ctx.rng.next() < 0.28 ? 1 : 0;
  const foeRealm = Math.min(maxRealm, Math.max(0, realmIdxRank(ctx, positionRank(ctx)) + up));
  const pool = isShen(ctx)
    ? table<Record<string, unknown>[]>(ctx, 'PILLARS')
    : table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS');
  const realmPower = n(pool[foeRealm]?.power, 10);
  const myPower = Math.max(1, computePower(ctx));
  const lo = counter ? 1.25 : 0.55;
  const hi = counter ? 2 : 1.55;
  const marked = rec(view(ctx).debuffs);
  const factor = marked.marked_rich ? 1.15 : 1;
  let foePower = Math.round(myPower * (lo + ctx.rng.next() * Math.max(0.05, hi - lo)) * factor);
  foePower = Math.max(1, Math.min(foePower, Math.round(realmPower)));
  const stages = Math.max(1, arr(pool[foeRealm]?.stages).length || 1);
  const base = isShen(ctx) ? foeRealm * 4 : (rankBase(ctx)[foeRealm] ?? 0);
  const foeRank = base + Math.floor(ctx.rng.next() * Math.min(stages, 4));
  const styles = table<Record<string, unknown>[]>(ctx, 'FOE_STYLES');
  const style = styles[Math.floor(ctx.rng.next() * styles.length)] ?? styles[0];
  const hpMax = Math.max(80, Math.round(60 + foePower * 0.8));
  const elements = ['metal', 'wood', 'water', 'fire', 'earth'];
  const el =
    style?.el && ctx.rng.next() < 0.6
      ? style.el
      : elements[Math.floor(ctx.rng.next() * elements.length)];
  const traits = ['brute', 'veteran', 'slippery', 'normal'];
  const foe: FoeState = FoeSchema.parse({
    name: pick(['邻庙庙祝', '散修', '血奉执事', '游方邪修', '宗门执法', '野祀孤魂'], ctx.rng.next),
    rank: foeRank,
    power: foePower,
    hp: hpMax,
    hpMax,
    trait: traits[Math.floor(ctx.rng.next() * traits.length)] ?? 'normal',
    style: String(style?.id ?? 'sword'),
    el: el ? String(el) : null,
    ...foeOverride,
  });
  if (foeOverride.hp !== undefined && foeOverride.hpMax === undefined)
    foe.hpMax = Math.max(foe.hpMax, foeOverride.hp);
  if (foeOverride.hpMax !== undefined && foeOverride.hp === undefined) foe.hp = foeOverride.hpMax;
  const combat: CombatState = {
    ...(args?.origin ? { origin: args.origin } : {}),
    foe,
    round: 0,
    pillCount: 0,
    lastPillId: null,
    lastPillRound: -9,
    favorUsed: false,
    shiLayers: 0,
    shiHit: 0,
    logFrom: n(view(ctx).logSeq),
    stance: null,
    stanceUsed: {},
    stUsed: {},
  };
  combat.rankUp = !!rec(view(ctx).preBuff).rankUp;
  const pre = rec(view(ctx).preBuff);
  pre.rankUp = false;
  setv(ctx, 'preBuff', pre);
  ensureCombatClock(combat);
  ensureIntentQueue(ctx, combat);
  deployCompanions(ctx, combat);
  refreshCombatActions(ctx, combat);
  setv(ctx, 'combat', combat);
  ctx.s.meta.phase = 'combat';
  const tally = rec(view(ctx).tally);
  tally.warFight = n(tally.warFight) + 1;
  setv(ctx, 'tally', tally);
  ctx.emit({ type: 'phase', from: 'play', to: 'combat' });
};

/** doCbt 只做调度；伤害、杀招、势、符箓与汇总分别在 resolver 中。 */
export function doCbt(ctx: CmdCtx, args: CombatActionArgs): void {
  if (ctx.s.meta.phase !== 'combat') return;
  const domain = ctx.s.domains.combat;
  if (
    !domain ||
    typeof domain !== 'object' ||
    Array.isArray(domain) ||
    !('combat' in domain) ||
    !domain.combat
  )
    return;
  const combat = requireCombat(ctx.s);
  ensureCombatClock(combat);
  const blocked =
    combatActionBlockReason(combat, args.sub, args.arg) ??
    combatRangeBlockReason(combat, args.sub, args.arg);
  if (blocked) {
    notice(ctx, blocked);
    return;
  }
  ensureIntentQueue(ctx, combat);
  refreshCombatActions(ctx, combat);
  const preparedBlocked =
    combatActionBlockReason(combat, args.sub, args.arg) ??
    combatRangeBlockReason(combat, args.sub, args.arg);
  if (preparedBlocked) {
    notice(ctx, preparedBlocked);
    return;
  }
  const result = executeCombatAction(ctx, combat, args.sub, args.arg);
  if (!result.accepted || result.ended) return;
  completeCombatAction(ctx, combat, args.sub, args.arg);
  if (ctx.s.meta.phase !== 'combat') return;
  refreshCombatActions(ctx, combat);
  ctx.emit({ type: 'combat-clock', clock: n(combat.clock), phase: combat.phase ?? 'player' });
  if (ctx.s.meta.phase === 'combat') ctx.emit({ type: 'combat-round', round: n(combat.round) });
}

export const cmdCombatWait: Command = (ctx) => {
  if (ctx.s.meta.phase !== 'combat') return;
  const combat = requireCombat(ctx.s);
  ensureCombatClock(combat);
  ensureIntentQueue(ctx, combat);
  if (!advanceCombatClock(ctx, combat)) return;
  refreshCombatActions(ctx, combat);
  ctx.emit({ type: 'combat-clock', clock: n(combat.clock), phase: combat.phase ?? 'player' });
  if (ctx.s.meta.phase === 'combat') ctx.emit({ type: 'combat-round', round: n(combat.round) });
};

export const cmdCombatAction: Command<CombatActionArgs> = (ctx, args) => {
  if (!args || typeof args.sub !== 'string')
    throw new CoreError('COMMAND_PRECONDITION', '战斗动作缺少 sub');
  doCbt(ctx, args);
};

export const cmdCombatPrepare: Command<{ id: string }> = (ctx, args) => {
  if (ctx.s.meta.phase !== 'combat') return;
  const combat = requireCombat(ctx.s);
  ensureCombatClock(combat);
  ensureIntentQueue(ctx, combat);
  if (
    n(combat.clock) > 0 ||
    n(combat.round) > 0 ||
    combat.phase !== 'player' ||
    n(combat.playerNextAt) > n(combat.clock)
  ) {
    notice(ctx, '战前准备已结束，战斗中不能再免费改势或用符丹');
    return;
  }
  const id = args.id;
  if (id.startsWith('stance_')) {
    const sid = id.slice(7);
    const sts = arr(requireCultivate(ctx.s).shenTong);
    const counts: Record<string, number> = { 命: 0, 术: 0, 身: 0, 目: 0 };
    for (const name of sts) {
      const kinds = rec(view(ctx).stKind);
      const marked = /（([命术身目]+)）/.exec(String(name))?.[1] ?? '';
      for (const part of String(kinds[String(name)] ?? marked))
        if (part in counts) counts[part] = (counts[part] ?? 0) + 1;
    }
    const present = Object.values(counts).filter((v) => v > 0).length;
    const allowed =
      sid === 'sixiang'
        ? present >= 4
        : sid === 'xiansheng'
          ? (counts.命 ?? 0) + (counts.目 ?? 0) >= 2
          : sid === 'shouzhong'
            ? (counts.术 ?? 0) + (counts.身 ?? 0) >= 2
            : Math.max(...Object.values(counts)) >= 3 && present < 4;
    if (!allowed) {
      notice(ctx, '此势未成');
      return;
    }
    combat.stance = sid;
    refreshCombatActions(ctx, combat);
    log(ctx, `改以「${sid}」之势入场。`, 'good');
    return;
  }
  if (id === 'disk_zhenSuoLing') {
    if (!arr(view(ctx).disks).some((d) => rec(d).id === id)) return;
    combat.noFoeFlee = true;
    log(ctx, '锁灵阵封住了退路。', 'good');
    return;
  }
  const row = table<Record<string, unknown>[]>(ctx, 'TALISMANS').find(
    (t) => t.id === id && t.use === 'preCombat',
  );
  const pre = rec(view(ctx).preBuff);
  let preparedPill: string | null = null;
  if (row) {
    const bag = rec(view(ctx).talismans);
    if (n(bag[id]) < 1) {
      notice(ctx, '此符已不在身上');
      return;
    }
    bag[id] = n(bag[id]) - 1;
    setv(ctx, 'talismans', bag);
    if (id === 'huoyuyuan') pre.fire = 0.6;
    else if (id === 'wuyun') {
      pre.sureHit = true;
      pre.boost = 0.8;
    } else {
      pre.rankUp = false;
      combat.rankUp = true;
    }
  } else {
    const pill = table<Record<string, unknown>[]>(ctx, 'PILL_EXT').find((p) => p.id === id);
    const bag = rec(view(ctx).bag);
    if (!pill || n(bag[id]) < 1) {
      notice(ctx, '没有此物');
      return;
    }
    if (combat.usedPill) {
      notice(ctx, '战前已备丹');
      return;
    }
    if (n(combat.pillCount) >= COMBAT_PILL_LIMIT) {
      notice(ctx, '本场丹药已用尽（每场两次）');
      return;
    }
    const blocked = combatActionBlockReason(combat, 'pill', id);
    if (blocked) {
      notice(ctx, blocked);
      return;
    }
    bag[id] = n(bag[id]) - 1;
    setv(ctx, 'bag', bag);
    combat.pillCount = n(combat.pillCount) + 1;
    combat.usedPill = true;
    combat.lastPillId = id;
    combat.lastPillAt = n(combat.clock);
    preparedPill = id;
    if (pill.type === 'hp')
      setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + n(pill.v)));
    else if (pill.type === 'mp')
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + n(pill.v)));
    else if (pill.type === 'heart') {
      const stats = rec(view(ctx).stats);
      stats.heart = Math.min(20, n(stats.heart) + n(pill.v));
      setv(ctx, 'stats', stats);
    }
  }
  if (preparedPill !== null) {
    completeCombatAction(ctx, combat, 'pill', preparedPill);
    if (ctx.s.meta.phase === 'combat') {
      refreshCombatActions(ctx, combat);
      ctx.emit({ type: 'combat-clock', clock: n(combat.clock), phase: combat.phase ?? 'player' });
      ctx.emit({ type: 'combat-round', round: n(combat.round) });
    }
    return;
  }
  setv(ctx, 'preBuff', pre);
  refreshCombatActions(ctx, combat);
};

export const cmdCombatPill: Command<{ id: string }> = (ctx, args) => {
  doCbt(ctx, { sub: 'pill', arg: args.id });
};

export const cmdEquipSkill: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  if (
    !table<Record<string, unknown>[]>(ctx, 'SKILLS').some((s) => s.id === args.id) &&
    !args.id.startsWith('fa:')
  )
    return;
  const equipped = arr(view(ctx).skillsEquip).map(String);
  const index = equipped.indexOf(args.id);
  if (index >= 0) {
    if (args.id === 'zhiquan') {
      notice(ctx, '直取是最后的退路，卸不得');
      return;
    }
    equipped.splice(index, 1);
    log(ctx, `卸下「${args.id}」。`);
  } else {
    const cult = requireCultivate(ctx.s);
    const rankRows = arr(table<Record<string, unknown>>(ctx, 'SECT').ranks).map(rec);
    const limit = view(ctx).sect
      ? n(rankRows[n(rec(view(ctx).sect).rank)]?.equip, 2)
      : Math.min(4, 2 + Math.floor(cult.xRealm / 2));
    if (equipped.length >= limit) {
      notice(ctx, '装配已满');
      return;
    }
    equipped.push(args.id);
    log(ctx, `装上「${args.id}」。`, 'good');
  }
  setv(ctx, 'skillsEquip', equipped);
};

export const cmdEquipShentong: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const all = arr(view(ctx).shenTong).map(String);
  if (!all.includes(args.id)) return;
  const equipped = arr(view(ctx).stEquip).map(String);
  const index = equipped.indexOf(args.id);
  if (index >= 0) equipped.splice(index, 1);
  else equipped.push(args.id);
  setv(ctx, 'stEquip', equipped);
};

export const cmdUseTalisman: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const row = table<Record<string, unknown>[]>(ctx, 'TALISMANS').find(
    (t) => t.id === args.id && t.use === 'outCombat',
  );
  const bag = rec(view(ctx).talismans);
  if (!row || n(bag[args.id]) < 1) {
    notice(ctx, '此符已不在身上');
    return;
  }
  if (args.id === 'jinchuan') {
    const ids = Object.keys(rec(view(ctx).npcs)).filter((id) => rec(rec(view(ctx).npcs)[id]).met);
    if (!ids.length) {
      notice(ctx, '尚无相识之人');
      return;
    }
    advanceCultivationTime(ctx, 1);
    if (ctx.s.meta.phase !== 'play') return;
    const id = pick(ids, ctx.rng.next);
    const npcs = rec(view(ctx).npcs);
    const npc = rec(npcs[id]);
    const before = n(npc.fav);
    npc.fav = Math.min(120, before + 5);
    npcs[id] = npc;
    setv(ctx, 'npcs', npcs);
    bag[args.id] = n(bag[args.id]) - 1;
    setv(ctx, 'talismans', bag);
    log(ctx, `传音符化作轻烟，故人收到了问候（好感 +${n(npc.fav) - before}）。`, 'good');
  } else if (args.id === 'hanhuo') {
    if (requireCultivate(ctx.s).cultivation === 'xian') return;
    bag[args.id] = n(bag[args.id]) - 1;
    setv(ctx, 'talismans', bag);
    const pre = rec(view(ctx).preBuff);
    pre.freeXiansheng = true;
    setv(ctx, 'preBuff', pre);
    log(ctx, '祈雨符箓焚化，下一场显圣不耗香火。', 'good');
  }
};
