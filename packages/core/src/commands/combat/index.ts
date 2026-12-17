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
import {
  capturePracticeSnapshot,
  finishPracticeCombat,
  isPracticeCombat,
} from '../../rules/combat-practice.ts';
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
import { beastFirstStrikeLead } from '../../rules/beast-passive.ts';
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
  const isPractice = args?.origin?.kind === 'practice';
  const practiceSnapshot = isPractice ? capturePracticeSnapshot(ctx) : undefined;
  const counter = !!args?.counter;
  const maxRealm = isShen(ctx)
    ? 7
    : table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS').length - 1;
  const up = isPractice ? 0 : counter ? 1 : ctx.rng.next() < 0.28 ? 1 : 0;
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
  /**
   * 敌人基准（《战斗与经济优化方案》§3.2 / 路线图第 3 周）。
   *
   * 优先读内容表 `FOE_BASE` 的绝对属性；该表不存在或该境界没有模板时，
   * 才回落到原来的「玩家战力 × 0.55~1.55 橡皮筋 + min(境界 power)」推算。
   * 回落保留是刻意的：旧内容包、旧存档与单测夹具都不该因为少一张表就跑不起来。
   *
   * 选模板的粒度是「境界 × 位格」：realm 由 foeRealm 定，位格用本次随机数在
   * 该境界的三档（寻常/老练/强横）里挑，这样同一个境界仍有强弱差异，
   * 但整条 TTK 曲线锚在境界上，不再随玩家战力漂移。
   */
  /**
   * 调用方显式注入敌人身份时（秘境 Boss、黄金基线、单测夹具用 `foe.style` 锁定），
   * **不进基准表**：那条路会消耗一次 `ctx.rng.next()` 抽模板，把后续意图抽取的
   * 随机序列整体推后一格，表现为"明明固定了敌人，意图却全变了"。
   * 判据只看 `style` 与 `power`——只覆盖 hp 的 Boss 仍应拿到基准表的 power。
   */
  const callerPinsFoe = foeOverride.style !== undefined || foeOverride.power !== undefined;
  const baseRows = callerPinsFoe
    ? []
    : table<Record<string, unknown>[]>(ctx, 'FOE_BASE')
        .filter((row) => n(row.realm, -1) === foeRealm)
        .sort((a, b) => n(a.power) - n(b.power));
  const picked = baseRows.length
    ? baseRows[Math.min(baseRows.length - 1, Math.floor(ctx.rng.next() * baseRows.length))]
    : null;
  const styles = table<Record<string, unknown>[]>(ctx, 'FOE_STYLES');
  const styleFromBase = picked
    ? styles.find((row) => String(row.id) === String(picked.styleId))
    : undefined;
  /**
   * 调用方显式注入的 `foe.style`（秘境 Boss、黄金基线、单测夹具）必须优先于
   * 基准表给的默认风格：基准表只负责"没指定时给个合理的"，不能覆盖明确意图。
   * 少了这一层，任何显式指定剑修风格的夹具都会拿到基准表里的随机风格，
   * 表现为意图队列整体漂移（sim 的打断场景就是这么丢的）。
   */
  const explicitStyle =
    foeOverride.style !== undefined
      ? styles.find((row) => String(row.id) === String(foeOverride.style))
      : undefined;
  const style =
    explicitStyle ??
    styleFromBase ??
    styles[Math.floor(ctx.rng.next() * styles.length)] ??
    styles[0];

  let foePower: number;
  let foeRank: number;
  let hpMax: number;
  if (picked) {
    // 基准表给绝对属性，只乘玩家侧修正（标记富户 1.15 / 反击 1.25~2 的上限仍生效）
    foePower = Math.max(
      1,
      Math.round(n(picked.power, 10) * (counter ? 1.25 : 1) * (marked.marked_rich ? 1.15 : 1)),
    );
    foeRank = Math.max(0, Math.round(n(picked.rank, 0)));
    hpMax = Math.max(1, Math.round(n(picked.hp, 80) * (counter ? 1.1 : 1)));
  } else {
    foePower = Math.round(myPower * (lo + ctx.rng.next() * Math.max(0.05, hi - lo)) * factor);
    foePower = Math.max(1, Math.min(foePower, Math.round(realmPower)));
    const stages = Math.max(1, arr(pool[foeRealm]?.stages).length || 1);
    const base = isShen(ctx) ? foeRealm * 4 : (rankBase(ctx)[foeRealm] ?? 0);
    foeRank = base + Math.floor(ctx.rng.next() * Math.min(stages, 4));
    hpMax = Math.max(80, Math.round(60 + foePower * 0.8));
  }
  const elements = ['metal', 'wood', 'water', 'fire', 'earth'];
  const el =
    style?.el && ctx.rng.next() < 0.6
      ? style.el
      : elements[Math.floor(ctx.rng.next() * elements.length)];
  const traits = ['brute', 'veteran', 'slippery', 'normal'];
  const foe: FoeState = FoeSchema.parse({
    name: picked
      ? String(picked.name ?? '散修')
      : pick(['邻庙庙祝', '散修', '血奉执事', '游方邪修', '宗门执法', '野祀孤魂'], ctx.rng.next),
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
    ...(practiceSnapshot ? { practiceSnapshot } : {}),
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
  // 雷羽「先手 +1」只作用于开局排程；战斗中补排（stun 后、意图耗尽）不加这一拍。
  ensureIntentQueue(ctx, combat, beastFirstStrikeLead(ctx));
  deployCompanions(ctx, combat);
  refreshCombatActions(ctx, combat);
  setv(ctx, 'combat', combat);
  ctx.s.meta.phase = 'combat';
  if (!isPractice) {
    const tally = rec(view(ctx).tally);
    tally.warFight = n(tally.warFight) + 1;
    setv(ctx, 'tally', tally);
  }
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
  if (args.sub === 'exit-practice') {
    if (!isPracticeCombat(combat)) {
      notice(ctx, '实战之中不可直接退出，请以遁走脱身');
      return;
    }
    finishPracticeCombat(ctx, combat, 'exit');
    return;
  }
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

export function skillEquipLimit(ctx: CmdCtx): number {
  const cult = requireCultivate(ctx.s);
  const v = view(ctx);
  const cleared = rec(v.dungeonCleared);
  const hasDungeonClear = Object.values(cleared).some((row) => n(rec(row).count) > 0);
  const inSect = !!v.sect && n(rec(v.sect).rank) >= 1;
  if (cult.xRealm >= 1 || cult.quench >= 1 || inSect) return 6;
  if (hasDungeonClear) return 5;
  return 4;
}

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
    equipped.splice(index, 1);
    log(ctx, `卸下「${args.id}」。`);
  } else {
    const limit = skillEquipLimit(ctx);
    const usedSlots = equipped.filter((id) => id !== 'zhiquan').length;
    if (args.id !== 'zhiquan' && usedSlots >= limit) {
      notice(ctx, `装配已满（当前上限 ${limit} 格）`);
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
