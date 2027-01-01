import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { settleShenBreakTrib, shenBreakTribKind } from '../../rules/shenfaith-trib.ts';
import {
  advanceCultivationTime,
  clamp,
  emitLog,
  getDaogong,
  hasDebuff,
  hasXianLine,
  isBoth,
  legacyOf,
  num,
  pillar,
  recalcCaps,
  sharedNum,
  stat,
  syncLifeBonus,
  table,
  xrealm,
} from '../../rules/cultivate.ts';
import {
  breakGate,
  breakReady,
  bumpUnlock,
  healOnMajorBreak,
  isMajorXianBreak,
  jindanRate,
  pillarRate,
  realmName,
  reciteLiturgy,
  reciteVerse,
  rollTribulation,
  shenBreakGateRows,
  shenRealmRow,
  tribCounter,
  tribFailPenalty,
  xianBreakRate,
  type BreakMode,
} from '../../rules/break.ts';
import { addShenxingPoints } from '../../rules/shenxing.ts';
import {
  consumeSupplyFavorAtBreak,
  recordSupplyFavorFail,
  supplyFavorCards,
} from '../../rules/supply-favor.ts';
import { gameView } from '../../state/view.ts';
import { triggerXiesiAct1, triggerXiesiAct2 } from '../../rules/orthodoxy.ts';
import {
  applyTribLayerPenalty,
  grantTribLayerReward,
  recordTribLayerPass,
} from '../../rules/trib-layer.ts';
import {
  addDestinyScars,
  destinyBonusOf,
  destinyPickedInRealm,
  destinyRows,
  destinyScarPenalty,
  pushDestinyPick,
} from '../../rules/destiny.ts';
import { afterAction, consumeQuality, requirePlay } from './shared.ts';

/**
 * 心魔问真人：问题必须指向玩家这一局真实做过的事，从 chronicle 年谱里取。
 * 只叙述已发生的事实，禁止虚构 NPC 或事件。
 */
function breakGateMeta(ctx: CmdCtx, id: string): Record<string, unknown> | null {
  const rows = ctx.c.BREAK_GATES;
  if (!Array.isArray(rows)) return null;
  const hit = (rows as Record<string, unknown>[]).find((item) => item.id === id);
  return hit ?? null;
}

function maybeTriggerXiesiAct2(ctx: CmdCtx): void {
  if (ctx.contentDraw === false) return;
  const c = requirePlay(ctx);
  if (c.cultivation === 'xian') return;
  const flags = legacyOf(ctx.s).flags;
  const f =
    flags && typeof flags === 'object' && !Array.isArray(flags)
      ? (flags as Record<string, unknown>)
      : {};
  if (f.xiesiAct1 && !f.xiesiAct2 && sharedNum(ctx, 'karma') >= 120) {
    triggerXiesiAct2(ctx);
  }
}

function chronicleQuestion(ctx: CmdCtx): { q: string; source: string } | null {
  const meta =
    ctx.s.domains.meta &&
    typeof ctx.s.domains.meta === 'object' &&
    !Array.isArray(ctx.s.domains.meta)
      ? (ctx.s.domains.meta as Record<string, unknown>)
      : {};
  const raw = meta.chronicle;
  if (!Array.isArray(raw)) return null;
  const entries = raw.filter(
    (item): item is Record<string, unknown> =>
      item !== null &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).txt === 'string',
  );
  if (entries.length === 0) return null;

  // 优先取 danger / combat / npc 类的真实事迹，这些最有"心魔"重量。
  const weight = (e: Record<string, unknown>): number => {
    const cls = String(e.cls ?? '');
    const cat = String(e.cat ?? '');
    const txt = String(e.txt ?? '');
    let s = 0;
    if (cls === 'danger') s += 30;
    if (cat === 'combat') s += 20 + (/死|败|逃|斩|杀/.test(txt) ? 15 : 0);
    if (cat === 'npc') s += 15 + (/别|亡|誓|恩|债|负/.test(txt) ? 15 : 0);
    if (cat === 'story') s += 10;
    return s;
  };
  const scored = entries
    .map((e) => ({ e, s: weight(e) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || Number(a.e.turn ?? 0) - Number(b.e.turn ?? 0));
  const pick = scored[0]?.e;
  if (!pick) return null;

  const txt = String(pick.txt ?? '').trim();
  const cat = String(pick.cat ?? '');
  const stem =
    cat === 'combat'
      ? '你曾亲身历此——'
      : cat === 'npc'
        ? '你曾与此人有一段未了——'
        : '你曾亲手种下这一段——';
  const tail =
    cat === 'combat'
      ? '——今日破境，那口气还压得住么？'
      : cat === 'npc'
        ? '——如今要往前走了，这段因果放得下么？'
        : '——回首之际，你可无悔？';
  return { q: `${stem}${txt}${tail}`, source: txt };
}

export interface PrepareBreakArgs {
  kind: 'place' | 'pill' | 'guard' | 'favor';
  value: string;
}

export function requireXianBreakReady(
  ctx: CmdCtx,
  c: ReturnType<typeof requirePlay>,
  action: '破境' | '结丹',
): boolean {
  if (!hasXianLine(c)) {
    ctx.emit({ type: 'notice', text: `当前法门不可${action}`, cls: 'danger' });
    return false;
  }
  const realm = xrealm(ctx, c);
  if (c.xRealm >= 4 || c.xStage >= realm.stages.length) {
    ctx.emit({ type: 'notice', text: `仙道阶段不可${action}`, cls: 'danger' });
    return false;
  }
  const gate = breakGate(ctx, c);
  if (!gate.ok) {
    ctx.emit({
      type: 'notice',
      text: `${action}条件未足：${gate.blocked.map((row) => row.label).join('、')}`,
      cls: 'danger',
    });
    return false;
  }
  if (!breakReady(ctx, c, 'xian')) {
    ctx.emit({ type: 'notice', text: `修为未满，不能${action}`, cls: 'danger' });
    return false;
  }
  return true;
}

export const cmdPrepareBreak: Command<PrepareBreakArgs> = (ctx, args) => {
  const c = requirePlay(ctx);
  if (!args) throw new CoreError('COMMAND_PRECONDITION', '破境准备参数缺失');
  if (!c.prep) c.prep = { place: 'wild', pill: null, guard: null };
  const prep = c.prep as Record<string, unknown>;
  if (args.kind === 'place') {
    prep.place = ['cave', 'sect', 'wild'].includes(args.value) ? args.value : 'wild';
  } else if (args.kind === 'pill') {
    prep.pill = args.value === 'none' ? null : args.value;
  } else if (args.kind === 'guard') {
    prep.guard = args.value === 'none' ? null : args.value;
    // 照应请托占用护法位，二者不叠加。
    if (args.value !== 'none') delete prep.favor;
  } else if (args.kind === 'favor') {
    if (args.value === 'none') {
      delete prep.favor;
    } else {
      const card = supplyFavorCards(gameView(ctx.s), ctx.c).find(
        (item) => item.slotId === args.value,
      );
      if (!card) {
        ctx.emit({ type: 'notice', text: '没有这笔照应', cls: 'danger' });
      } else if (!card.canPrepare) {
        ctx.emit({
          type: 'notice',
          text: `此时请不动这位照应：${card.prepareReason}`,
          cls: 'danger',
        });
      } else {
        prep.favor = card.slotId;
        // 占用本次护法位，不叠加普通护法收益。
        prep.guard = null;
      }
    }
  } else {
    throw new CoreError('COMMAND_PRECONDITION', `未知破境准备类型：${args.kind}`);
  }
};

function bumpTally(ctx: CmdCtx, key: string, amount = 1): void {
  const tally = legacyOf(ctx.s).tally;
  const map =
    tally && typeof tally === 'object' && !Array.isArray(tally)
      ? (tally as Record<string, unknown>)
      : (legacyOf(ctx.s).tally = {});
  map[key] = num(map[key]) + amount;
}

function canGrantShenTong(ctx: CmdCtx, c: ReturnType<typeof requirePlay>): boolean {
  const cfg = table<Record<string, { fromRealm?: number; fromPillar?: number }>>(
    ctx,
    'SHENTONG_GRANT',
  ).xian;
  if (!cfg || c.xRealm < (cfg.fromRealm ?? 0)) return false;
  const limit =
    c.xRealm === 3
      ? 5
      : c.xRealm === 2
        ? ({ 黄基: 1, 玄基: 2, 地基: 3, 天基: 4 }[c.xianji ?? ''] ?? 1)
        : 0;
  return limit > 0 && c.shenTong.length < limit;
}

/** C4 新试炼终局：直接走真实晋升 / 真实失败结算，不重掷概率。 */
export function resolveXianBreakTrial(ctx: CmdCtx, success: boolean): void {
  resolveXianBreak(ctx, success ? 1 : 0);
}

function resolveXianBreak(ctx: CmdCtx, rate: number): void {
  const c = requirePlay(ctx);
  const ritualNow = (c.breakRitual ?? {}) as Record<string, unknown>;
  const favorSlot = typeof ritualNow.favorSlot === 'string' ? ritualNow.favorSlot : '';
  const favorName = typeof ritualNow.favorName === 'string' ? ritualNow.favorName : '';
  const clearFavorMarker = (): void => {
    if (!c.breakRitual || typeof c.breakRitual !== 'object') return;
    const next = { ...(c.breakRitual as Record<string, unknown>) };
    delete next.favorSlot;
    delete next.favorBuyer;
    delete next.favorName;
    c.breakRitual = next;
  };
  if (ctx.rng.next() < rate) {
    const realm = xrealm(ctx, c);
    if (c.xStage < realm.stages.length - 1) {
      c.xStage += 1;
      c.xiuwei = 0;
      recalcCaps(ctx, true, c);
      emitLog(ctx, `破境：晋 ${realmName(ctx, c)}。`, 'good');
      const verse = reciteVerse(ctx, 'breakStage', c);
      if (verse) emitLog(ctx, `· ${verse}`);
      if (c.xRealm >= 2 && c.daoyin.length < 4) {
        ctx.emit({ type: 'prompt', promptId: 'daoyin', title: '道途四印' });
      }
    } else {
      if (c.xRealm >= 5) {
        c.xiuwei = 0;
        clearFavorMarker();
        ctx.emit({ type: 'notice', text: '道胎既成，破境之路已尽' });
        return;
      }
      const lifeBefore = c.lifeMax;
      c.xRealm += 1;
      c.xStage = 0;
      c.xiuwei = 0;
      const next = xrealm(ctx, c);
      c.lifeMax = next.life ?? 0;
      c.lifeGfBonus = 0;
      syncLifeBonus(ctx, c);
      recalcCaps(ctx, true, c);
      healOnMajorBreak(ctx);
      if (next.idx === 1) bumpUnlock(ctx, 'xian', 2, c);
      if (next.idx === 2) bumpUnlock(ctx, 'xian', 3, c);
      if (next.idx === 3) bumpUnlock(ctx, 'xian', 4, c);
      emitLog(ctx, `破境成功：晋入 ${next.name}。`, 'good');
      const verse = reciteVerse(ctx, 'breakXian', c);
      if (verse) emitLog(ctx, `· ${verse}`, 'good');
      c.afterBreak = [];
      if (next.idx === 2) c.afterBreak.push('xianji');
      if (next.idx === 2 && !legacyOf(ctx.s).benming && c.cultivation !== 'shen')
        c.afterBreak.push('forge');
      if (next.idx >= 2 && c.daoyin.length < 4) c.afterBreak.push('daoyin');
      if (canGrantShenTong(ctx, c)) c.afterBreak.push('shentong');
      if (ctx.s.meta.started && !legacyOf(ctx.s).fate) c.afterBreak.push('fate');
      c.holdEvent = true;
      if (ctx.contentDraw !== false) c.breakRitual = { ...(c.breakRitual ?? {}), phase: 'settle' };
      c.breakPop = {
        title: `破境 · ${next.name}`,
        phase: 'settle',
        mode: c.cultivation,
        poem: verse,
        sub: realmName(ctx, c),
        life: lifeBefore && next.life ? next.life - lifeBefore : 0,
      };
    }
    const renGong = legacyOf(ctx.s).renGong;
    legacyOf(ctx.s).renGong = num(renGong) + 80;
    if (c.trib) {
      // F20 劫层（叠加，不替代既有天劫结算）：过关记一层并给本层补偿。
      const layerLine = grantTribLayerReward(ctx, c.trib.id);
      if (layerLine) emitLog(ctx, layerLine, 'good');
      recordTribLayerPass(ctx);
      emitLog(ctx, `天劫已渡：${c.trib.name}此关，得生路焉。`, 'good');
      settleShenBreakTrib(ctx, c.trib);
      c.trib = null;
    }
    maybeTriggerXiesiAct2(ctx);
    ctx.emit({ type: 'notice', text: `破境 · ${realmName(ctx, c)}`, cls: 'good' });
    if (hasDebuff(ctx, 'borrowed_luck') && ctx.rng.next() < 0.15) {
      const damage = Math.round(sharedNum(ctx, 'hpMax') * 0.3);
      legacyOf(ctx.s).hp = Math.max(1, sharedNum(ctx, 'hp') - damage);
      c.xiuwei = Math.round((xrealm(ctx, c).need || 100) * 0.2);
      emitLog(ctx, `一缕非我之气忽焉逆冲，是为气机倒行。气血 −${damage}，修为退。`, 'danger');
      bumpTally(ctx, 'heartBreak');
      ctx.emit({ type: 'notice', text: '气机逆行', cls: 'danger' });
    }
  } else {
    const keep = c.jinxing ? 0.88 : 0.7;
    if (c.jinxing) emitLog(ctx, '金性不动，修为未散，此夜终难度。', 'good');
    c.xiuwei = Math.round((xrealm(ctx, c).need || 100) * keep);
    let damage = Math.round(sharedNum(ctx, 'hpMax') * (0.12 + ctx.rng.next() * 0.15));
    // C2 事前请托：照应挡下一半基础气血损失（向下取整）。
    if (favorSlot && isMajorXianBreak(ctx, c)) {
      damage = Math.floor(damage / 2);
      emitLog(ctx, `${favorName || '买家'}如约照应，气血逆冲之势减半。`, 'good', 'npc');
    }
    const hpBefore = sharedNum(ctx, 'hp');
    const hpAfter = Math.max(1, hpBefore - damage);
    legacyOf(ctx.s).hp = hpAfter;
    const hpLost = Math.max(0, hpBefore - hpAfter);
    const verses = table<{ fail: string[] }>(ctx, 'VERSES');
    const line = verses.fail[Math.floor(ctx.rng.next() * verses.fail.length)] ?? '';
    emitLog(ctx, `· ${line}`, 'danger');
    legacyOf(ctx.s).lastLiturgy = line;
    const extra = c.xRealm === 1 ? '六轮复归气海，须重修一段' : '';
    emitLog(ctx, `破境未成，气血逆冲 −${damage}，修为退至七成。`, 'danger', 'cult');
    if (c.trib) {
      tribFailPenalty(ctx, c);
      // F20：既有惩罚照旧，劫层再叠加一档（先判后清 c.trib.id，否则拿不到层）。
      applyTribLayerPenalty(ctx, c.trib.id);
      settleShenBreakTrib(ctx, c.trib);
      c.trib = null;
    }
    maybeTriggerXiesiAct2(ctx);
    // 道伤：带 scarOnFail 的道果（逆取）或高境大境破境失败（筑基及以上，contentDraw!==false）留下疤痕，每道伤 -5% 下次破境成功率。
    const baseScar = ctx.contentDraw !== false && isMajorXianBreak(ctx, c) && c.xRealm >= 2 ? 1 : 0;
    const scarCount = destinyBonusOf(ctx, c).scarOnFail + baseScar;
    let scarsAdded = 0;
    if (scarCount > 0) {
      const added = addDestinyScars(c, scarCount, c.xRealm);
      scarsAdded = added;
      if (added > 0)
        emitLog(
          ctx,
          `道伤随身：留下 ${added} 道疤痕（可经丹房清道丹、家族宗祠或本命器域清除）。`,
          'danger',
          'cult',
        );
    }
    // C2 事后求援：只在此局确实持有可用照应时记下本次实损气血与新添道伤，
    // 供持照应者花一旬求援；无照应不落字段，避免给旧局/黄金样本添无谓状态。
    if (favorSlot || supplyFavorCards(gameView(ctx.s), ctx.c).some((card) => card.active)) {
      recordSupplyFavorFail(ctx, {
        turn: ctx.s.meta.turn,
        hpLost,
        scarsAdded,
        scarsCleared: 0,
        hpRescued: false,
      });
    }
    c.holdEvent = true;
    if (ctx.contentDraw !== false) c.breakRitual = { ...(c.breakRitual ?? {}), phase: 'trib' };
    c.breakPop = {
      title: `破境未成 · ${realmName(ctx, c)}`,
      phase: 'trib',
      poem: line,
      fail: true,
      damage,
      extra,
    };
    ctx.emit({ type: 'notice', text: '此关未过', cls: 'danger' });
  }
  clearFavorMarker();
  advanceCultivationTime(ctx, 1);
  if (c.breakPop && ctx.s.meta.phase === 'play') {
    const pop = c.breakPop;
    ctx.emit({
      type: 'prompt',
      promptId: 'break-result',
      title: String(pop.title ?? '破境结果'),
      payload: pop,
    });
    return;
  }
  afterAction(ctx, c);
}

/** 旧 ACT.do_xbreak / do_tribGo：第一次跨大境先定劫，确认后才掷破境结果。 */
export const cmdBreakXian: Command = (ctx) => {
  const c = requirePlay(ctx);
  if (!requireXianBreakReady(ctx, c, '破境')) return;
  if (c.tribLock > 0) {
    ctx.emit({ type: 'notice', text: `天劫余威未散，还需 ${c.tribLock} 旬`, cls: 'danger' });
    return;
  }
  if (isMajorXianBreak(ctx, c) && !c.trib && c.xRealm < 5) {
    const ritual = c.breakRitual ?? {};
    // 黄金对照（contentDraw:false）保持旧一键链；新流程强制先过“立基”关。
    const gated = ctx.contentDraw !== false;
    if (gated && ritual.phase !== 'foundation' && ritual.phase !== 'tribulation') {
      const gate = breakGate(ctx, c);
      if (!gate.ok) {
        ctx.emit({
          type: 'notice',
          text: `立基未成：${gate.blocked.map((row) => row.label).join('、')}`,
          cls: 'danger',
        });
        return;
      }
      c.breakRitual = { ...ritual, phase: 'foundation' };
      ctx.emit({
        type: 'prompt',
        promptId: 'break-phase:foundation',
        title: '破境 · 立基',
        payload: {
          mode: c.cultivation,
          gatePath: 'xian',
          rows: gate.rows,
          shenRows: isBoth(c) ? shenBreakGateRows(ctx, c) : [],
          shenRealm: isBoth(c) ? shenRealmRow(ctx, c.pillar) : null,
          gateMeta: breakGateMeta(ctx, 'foundation'),
          art: 'front_moment_break_foundation',
        },
      });
      return;
    }
    if (gated && ritual.phase === 'foundation') {
      const trib = rollTribulation(ctx, c);
      // 神道玩家：已到天劫则由神道天劫接管本次引劫（飞升除外）。
      const shenKind = ctx.contentDraw === false ? null : shenBreakTribKind(ctx);
      c.trib = shenKind ? { ...trib, shen: shenKind } : { ...trib };
      c.breakRitual = { ...ritual, phase: 'tribulation' };
      const gatePaths =
        ritual.gatePaths && typeof ritual.gatePaths === 'object'
          ? (ritual.gatePaths as Record<string, unknown>)
          : {};
      ctx.emit({
        type: 'prompt',
        promptId: 'tribulation',
        title: `天劫 · ${trib.name}`,
        payload: {
          mode: c.cultivation,
          gatePath: gatePaths.foundation === 'shen' ? 'shen' : 'xian',
          gateMeta: breakGateMeta(ctx, 'tribulation'),
          rate: xianBreakRate(ctx, c),
          tribulation: trib,
          counter: tribCounter(ctx, String(trib.id), c),
          shen: shenKind,
        },
      });
      return;
    }
    const trib = rollTribulation(ctx, c);
    const shenKind = ctx.contentDraw === false ? null : shenBreakTribKind(ctx);
    c.trib = shenKind ? { ...trib, shen: shenKind } : { ...trib };
    c.breakRitual = { ...ritual, phase: 'tribulation' };
    ctx.emit({
      type: 'prompt',
      promptId: 'tribulation',
      title: `天劫 · ${trib.name}`,
      payload: {
        rate: xianBreakRate(ctx, c),
        tribulation: trib,
        counter: tribCounter(ctx, String(trib.id), c),
        shen: shenKind,
      },
    });
    return;
  }
  let rate = xianBreakRate(ctx, c);
  if (c.trib) rate = clamp(rate + tribCounter(ctx, String(c.trib.id), c).bonus, 0.05, 0.95);
  const prep = c.prep ?? { place: 'wild', pill: null, guard: null };
  if (prep.pill) {
    const bag = legacyOf(ctx.s).bag;
    const count =
      bag && typeof bag === 'object' && !Array.isArray(bag)
        ? num((bag as Record<string, unknown>)[String(prep.pill)])
        : 0;
    if (count < 1) {
      ctx.emit({ type: 'notice', text: '丹已不在手中', cls: 'danger' });
      c.prep = null;
      return;
    }
    (bag as Record<string, unknown>)[String(prep.pill)] = count - 1;
    consumeQuality(ctx, String(prep.pill));
    const pill = table<{ id: string; name: string }[]>(ctx, 'PILL_EXT').find(
      (item) => item.id === prep.pill,
    );
    emitLog(ctx, `服下${pill?.name ?? '丹药'}，气机一沉。`);
  }
  if (prep.guard && !prep.favor) {
    const npcs = legacyOf(ctx.s).npcs;
    const guard =
      npcs && typeof npcs === 'object' && !Array.isArray(npcs)
        ? ((npcs as Record<string, unknown>)[String(prep.guard)] as
            Record<string, unknown> | undefined)
        : undefined;
    if (guard) {
      guard.fav = clamp(num(guard.fav) - 15, 0, 120);
      const npc = table<{ id: string; name: string }[]>(ctx, 'NPC_POOL').find(
        (item) => item.id === prep.guard,
      );
      emitLog(ctx, `${npc?.name ?? '护法者'}在关外守了一夜。这份人情记下了。`, '', 'npc');
    }
  }
  if (prep.favor) {
    // C2 事前请托：正式入关才锁定并扣除（成功也不返还）；此处若已不可用则降级为不请，不消耗。
    const res = consumeSupplyFavorAtBreak(ctx, String(prep.favor));
    if (res.ok) {
      c.breakRitual = {
        ...(c.breakRitual ?? {}),
        favorSlot: String(prep.favor),
        favorBuyer: res.buyer,
        favorName: res.buyerName,
      };
      emitLog(ctx, `${res.buyerName}应下照应：这一关若失手，损血减半。`, '', 'npc');
    } else if (res.reason) {
      ctx.emit({ type: 'notice', text: `照应未能用上：${res.reason}`, cls: 'danger' });
    }
  }
  c.prep = null;
  c.breakBonus = 0;
  c.cultBonus = 1;
  if (sharedNum(ctx, 'karma') >= 30) {
    const odds = clamp(sharedNum(ctx, 'karma') / 100, 0.3, 0.85);
    if (ctx.rng.next() < odds) {
      c.hdRate = rate;
      ctx.emit({
        type: 'prompt',
        promptId: 'heart-demon',
        title: `心魔 · ${realmName(ctx, c)}`,
        payload: { rate, question: chronicleQuestion(ctx) },
      });
      return;
    }
  }
  resolveXianBreak(ctx, rate);
};

export const cmdConfirmTribulation: Command = cmdBreakXian;

function resolveShenPillarBreak(ctx: CmdCtx, shenMode: BreakMode): void {
  const c = requirePlay(ctx);
  const pillars = table<{ name: string; miao: string; life: number | null; need: number }[]>(
    ctx,
    'PILLARS',
  );
  if (c.pillar >= pillars.length - 1) {
    ctx.emit({ type: 'notice', text: '八柱正位已是终点' });
    return;
  }
  const tribId = String(c.trib?.id ?? 'lei');
  const counter = tribCounter(ctx, tribId, c);
  let rate = pillarRate(ctx, shenMode, c) / 100 - destinyScarPenalty(c) + counter.bonus;
  rate = clamp(rate, 0.05, 0.95);
  const lifeBefore = c.lifeMax;
  if (ctx.rng.next() < rate) {
    c.pillar += 1;
    c.pos = 0;
    c.xianghuo = 0;
    c.lastBreakMode = shenMode;
    const next = pillars[c.pillar];
    if (!next) throw new CoreError('SAVE_STATE_INVALID', `破柱后的柱位不存在：${c.pillar}`);
    c.miao = next.miao;
    c.lifeMax = next.life ?? 0;
    const realmRow = shenRealmRow(ctx, c.pillar);
    if (realmRow && realmRow.realmIdx > c.xRealm) {
      c.xRealm = realmRow.realmIdx;
    }
    recalcCaps(ctx, true, c);
    if (!c.miaoHao) {
      const first = ['清微', '玄裳', '沧溟', '白岩'][Math.floor(ctx.rng.next() * 4)] ?? '清微';
      const second =
        ['显应侯', '灵应公', '土地正神', '真君'][Math.floor(ctx.rng.next() * 4)] ?? '土地正神';
      c.miaoHao = first + second;
    }
    if (shenMode === 'seize') {
      bumpTally(ctx, 'seizeWin');
      legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 20;
      legacyOf(ctx.s).enemy = true;
      legacyOf(ctx.s).enemyName =
        ['邻庙庙祝', '血奉执事', '游方邪修'][Math.floor(ctx.rng.next() * 3)] ?? '游方邪修';
      emitLog(ctx, `毁${legacyOf(ctx.s).enemyName}之庙，自是结一死仇。`, 'danger');
      if (ctx.contentDraw !== false) triggerXiesiAct1(ctx);
    }
    bumpUnlock(ctx, 'shen', Math.min(8, c.pillar + 1), c);
    emitLog(ctx, `受敕破柱功成，晋入 ${realmName(ctx, c)}。`, 'good');
    legacyOf(ctx.s).followers = Math.round(sharedNum(ctx, 'followers') * 1.5);
    legacyOf(ctx.s).renGong = sharedNum(ctx, 'renGong') + 600;
    reciteLiturgy(ctx, 'breakShen', c);
    if (c.trib) {
      settleShenBreakTrib(ctx, c.trib);
      c.trib = null;
    }
    addShenxingPoints(ctx, realmRow?.shenxingCost ?? 5);
    maybeTriggerXiesiAct2(ctx);
    const verse = reciteVerse(ctx, 'breakShen', c);
    c.holdEvent = true;
    c.breakRitual = { ...(c.breakRitual ?? {}), phase: 'settle' };
    c.breakPop = {
      title: `受敕 · ${realmName(ctx, c)}`,
      phase: 'settle',
      mode: 'shen',
      poem: verse,
      sub: realmName(ctx, c),
      life: lifeBefore && next.life ? next.life - lifeBefore : 0,
    };
    ctx.emit({ type: 'notice', text: `破柱 · ${realmName(ctx, c)}`, cls: 'good' });
  } else {
    c.xianghuo = Math.round(c.xianghuo * 0.65);
    legacyOf(ctx.s).followers = Math.round(sharedNum(ctx, 'followers') * 0.85);
    legacyOf(ctx.s).templeBroken = true;
    bumpTally(ctx, 'templeBroken');
    const added = addDestinyScars(c, 1, c.pillar);
    if (c.trib) {
      settleShenBreakTrib(ctx, c.trib);
      c.trib = null;
    }
    maybeTriggerXiesiAct2(ctx);
    c.tribLock = 4;
    emitLog(
      ctx,
      `破柱未成：香火散三成五，庙墙颓其一角${added > 0 ? `，留下 ${added} 道道伤` : ''}。`,
      'danger',
      'cult',
    );
    c.holdEvent = true;
    c.breakRitual = { ...(c.breakRitual ?? {}), phase: 'trib' };
    c.breakPop = {
      title: `显圣未成 · ${realmName(ctx, c)}`,
      phase: 'trib',
      mode: 'shen',
      poem: '',
      fail: true,
      damage: 0,
    };
    ctx.emit({ type: 'notice', text: '此关未过', cls: 'danger' });
  }
  advanceCultivationTime(ctx, 1);
  if (c.breakPop && ctx.s.meta.phase === 'play') {
    const pop = c.breakPop;
    ctx.emit({
      type: 'prompt',
      promptId: 'break-result',
      title: String(pop.title ?? '受敕结果'),
      payload: pop,
    });
  }
}

/**
 * 三关仪式统一推进入口（支持仙道、纯神道立愿/显圣/受敕、双修逐关混选）。
 */
export const cmdBreakPhase: Command<unknown[]> = (ctx, values = []) => {
  const c = requirePlay(ctx);
  const arg0 = String(values[0] ?? '');
  const arg1 = String(values[1] ?? '');

  if (arg0 === 'shen-start') {
    if (c.cultivation === 'xian') {
      ctx.emit({ type: 'notice', text: '仙道之身不可行神道立愿', cls: 'danger' });
      return;
    }
    const pillars = table<{ need: number }[]>(ctx, 'PILLARS');
    if (c.pillar >= pillars.length - 1) {
      ctx.emit({ type: 'notice', text: '八柱正位已是终点' });
      return;
    }
    const p = pillar(ctx, c);
    if (c.xianghuo < p.need) {
      ctx.emit({ type: 'notice', text: `香火未满（需 ${p.need}）`, cls: 'danger' });
      return;
    }
    if (c.tribLock > 0) {
      ctx.emit({ type: 'notice', text: `天劫余威未散，还需 ${c.tribLock} 旬`, cls: 'danger' });
      return;
    }
    const shenRows = shenBreakGateRows(ctx, c);
    const blocked = shenRows.filter((row) => !row.ok);
    if (blocked.length) {
      ctx.emit({
        type: 'notice',
        text: `立愿未成：${blocked.map((row) => row.label).join('、')}`,
        cls: 'danger',
      });
      return;
    }
    const shenMode: BreakMode = ['self', 'borrow', 'seize'].includes(arg1)
      ? (arg1 as BreakMode)
      : 'self';
    const ritual = c.breakRitual ?? {};
    c.breakRitual = {
      ...ritual,
      phase: 'foundation',
      path: 'shen',
      shenMode,
      gatePaths: { foundation: 'shen' },
    };
    ctx.emit({
      type: 'prompt',
      promptId: 'break-phase:foundation',
      title: '破柱 · 立愿',
      payload: {
        mode: c.cultivation,
        gatePath: 'shen',
        rows: shenRows,
        shenRows,
        shenRealm: shenRealmRow(ctx, c.pillar),
        gateMeta: breakGateMeta(ctx, 'foundation'),
        art: 'front_moment_break_foundation',
      },
    });
    return;
  }

  const ritual = (c.breakRitual ?? {}) as Record<string, unknown>;
  const isShenRitual = ritual.path === 'shen';

  if (arg0 === 'confirm') {
    if (isShenRitual) {
      const shenMode: BreakMode = ['self', 'borrow', 'seize'].includes(
        String(ritual.shenMode ?? ''),
      )
        ? (ritual.shenMode as BreakMode)
        : 'self';
      resolveShenPillarBreak(ctx, shenMode);
      return;
    }
    if (arg1 === 'shen' && isBoth(c)) {
      const gatePaths =
        ritual.gatePaths && typeof ritual.gatePaths === 'object'
          ? { ...(ritual.gatePaths as Record<string, unknown>) }
          : {};
      gatePaths.tribulation = 'shen';
      c.breakRitual = { ...ritual, gatePaths };
      addShenxingPoints(ctx, 5);
      emitLog(ctx, '双修显圣：以香火愿力引动天劫，神性 +5。', 'good', 'cult');
    }
    cmdBreakXian(ctx);
    return;
  }

  if (isShenRitual) {
    const shenMode: BreakMode = ['self', 'borrow', 'seize'].includes(String(ritual.shenMode ?? ''))
      ? (ritual.shenMode as BreakMode)
      : 'self';
    addShenxingPoints(ctx, 5);
    emitLog(ctx, '立愿既成，香烟上达神廷（神性 +5）。', 'good', 'cult');
    const trib = rollTribulation(ctx, c);
    const shenKind = ctx.contentDraw === false ? null : shenBreakTribKind(ctx);
    c.trib = shenKind ? { ...trib, shen: shenKind } : { ...trib };
    c.breakRitual = { ...ritual, phase: 'tribulation' };
    const counter = tribCounter(ctx, String(trib.id), c);
    const rate = clamp(
      pillarRate(ctx, shenMode, c) / 100 - destinyScarPenalty(c) + counter.bonus,
      0.05,
      0.95,
    );
    ctx.emit({
      type: 'prompt',
      promptId: 'tribulation',
      title: `显圣 · ${trib.name}`,
      payload: {
        mode: c.cultivation,
        gatePath: 'shen',
        gateMeta: breakGateMeta(ctx, 'tribulation'),
        rate,
        tribulation: trib,
        counter,
        shen: shenKind,
      },
    });
    return;
  }

  // 仙道或双修第一关推进：支持 arg0 === 'shen' 切换第一关为立愿
  if (arg0 === 'shen' && isBoth(c)) {
    const shenRows = shenBreakGateRows(ctx, c);
    const blocked = shenRows.filter((row) => !row.ok);
    if (blocked.length) {
      ctx.emit({
        type: 'notice',
        text: `立愿未成：${blocked.map((row) => row.label).join('、')}`,
        cls: 'danger',
      });
      return;
    }
    const gatePaths =
      ritual.gatePaths && typeof ritual.gatePaths === 'object'
        ? { ...(ritual.gatePaths as Record<string, unknown>) }
        : {};
    gatePaths.foundation = 'shen';
    c.breakRitual = { ...ritual, gatePaths };
    addShenxingPoints(ctx, 5);
    emitLog(ctx, '双修立愿：借柱位折抵立基，神性 +5。', 'good', 'cult');
  }
  cmdBreakXian(ctx);
};

export type HeartDemonChoice = 'admit' | 'fight' | 'borrow';

export const cmdAnswerHeartDemon: Command<{ choice: HeartDemonChoice }> = (ctx, args) => {
  const c = requirePlay(ctx);
  const base = c.hdRate || 0.5;
  c.hdRate = 0;
  let rate = base;
  if (args?.choice === 'admit') {
    rate = clamp(base * 1.1, 0.05, 0.95);
    const stats = legacyOf(ctx.s).stats as Record<string, unknown>;
    stats.heart = Math.max(1, stat(ctx, 'heart') - 1);
    legacyOf(ctx.s).karma = Math.max(0, sharedNum(ctx, 'karma') - 5);
    emitLog(ctx, '你说了实话。心魔退了一步，你也退了一步。', '', 'story');
  } else if (args?.choice === 'fight') {
    rate = clamp(base * 0.85, 0.05, 0.95);
    const stats = legacyOf(ctx.s).stats as Record<string, unknown>;
    stats.heart = Math.min(20, stat(ctx, 'heart') + 2);
    emitLog(ctx, '你把那句话按了回去。按住了，手却在抖。', '', 'story');
  } else {
    rate = clamp(base * 1.35, 0.05, 0.95);
    legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 15;
    legacyOf(ctx.s).merit = Math.max(0, sharedNum(ctx, 'merit') - 10);
    emitLog(ctx, '你借了它的力。它没有讨价，只是记下了。', 'danger', 'story');
  }
  resolveXianBreak(ctx, rate);
};

export type BreakDestinyChoice = 'bold' | 'steady' | 'risk';

/**
 * 道果三选（成长性方案 §三「逆天改命/道果」）。
 *
 * 规则（内核为准，前端只回填）：
 * - 只能在**破境成功晋入新大境**后的定境面板选（breakPop.phase === 'settle'）；
 *   破境失败的结算面板（phase 'trib'）不提供道果。
 * - 每个大境只能选一个：同一大境重复选 → 拒绝。
 * - 选完即**永久被动**：效果记在 breakRitual.destinies，由 rules/destiny.ts
 *   在破境率与修行所得处统一读取，不会被 breakBonus / cultBonus 的逐次清零冲掉。
 * - 数值全部来自内容表 BREAK_DESTINY，内核不写死倍率。
 */
export const cmdChooseBreakDestiny: Command<{ id: string; path?: 'xian' | 'shen' }> = (
  ctx,
  args,
) => {
  const c = requirePlay(ctx);
  const id = String(args?.id ?? '');
  const row = destinyRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `未知道果：${id}`);
  const pop = c.breakPop;
  if (!pop || pop.phase !== 'settle' || pop.fail) {
    ctx.emit({ type: 'notice', text: '此刻无道果可选', cls: 'danger' });
    return;
  }
  const path =
    args?.path === 'shen' || (args?.path === undefined && pop.mode === 'shen') ? 'shen' : 'xian';
  const settleRealm = pop.mode === 'shen' ? c.pillar : c.xRealm;
  if (destinyPickedInRealm(c, settleRealm)) {
    ctx.emit({ type: 'notice', text: '此境道果已定', cls: 'danger' });
    return;
  }
  pushDestinyPick(
    c,
    path === 'shen' ? { id, realm: settleRealm, path } : { id, realm: settleRealm },
  );
  if (path === 'shen' && c.cultivation !== 'xian') {
    addShenxingPoints(ctx, 5);
    if (id === 'risk') {
      legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 15;
      if (ctx.contentDraw !== false) triggerXiesiAct1(ctx);
    }
    const label = String((row as unknown as Record<string, unknown>).shenName ?? row.name ?? id);
    const effect = String(row.effect ?? '');
    emitLog(ctx, `受敕道果·${label}：${effect}（神性 +5）。`, 'good', 'cult');
    return;
  }
  const effect = String(row.effect ?? '');
  emitLog(ctx, `道果·${String(row.name ?? id)}：${effect}。`, 'good', 'cult');
};

export const cmdContinueAfterBreak: Command = (ctx) => {
  const c = requirePlay(ctx);
  c.breakPop = null;
  if (!c.afterBreak.length) {
    c.holdEvent = false;
    ctx.emit({ type: 'signal', signal: 'after-break' });
    return;
  }
  const step = c.afterBreak[0];
  if (step === 'xianji') {
    const gongfa =
      table<{ id: string; tier: string }[]>(ctx, 'GONGFA').find(
        (item) => item.id === c.gongfa[0],
      ) ?? getDaogong(ctx, c);
    const tierIdx = ['huang', 'xuan', 'di', 'tian', 'xian'].indexOf(gongfa.tier);
    const lingqi = sharedNum(ctx, 'lingqi');
    let auto = Math.min(tierIdx, lingqi >= 1 ? 3 : 2);
    if (c.root === 'heaven') auto = Math.min(3, auto + 1);
    const result = ['黄基', '玄基', '地基', '天基'][clamp(auto, 0, 3)] ?? '黄基';
    const element = c.rootEls[0] ?? 'water';
    const mapping = table<Record<string, string[]>>(ctx, 'QI_TO_DAOTONG');
    const daotong =
      (mapping[element] ?? ['坎水', '府水'])[
        Math.floor(ctx.rng.next() * (mapping[element] ?? ['坎水', '府水']).length)
      ] ?? '坎水';
    const sanxuan = ['qing', 'tong', 'dou'][Math.floor(ctx.rng.next() * 3)] ?? 'qing';
    c.xianji = result;
    c.daotong = daotong;
    c.sanxuan = sanxuan;
    emitLog(ctx, `筑基，铸 ${result}，道统显形：${daotong}`, 'good');
    ctx.emit({
      type: 'prompt',
      promptId: 'after-break:xianji',
      title: '筑基 · 仙基与道统',
      payload: { step, xianji: result, daotong, sanxuan },
    });
    return;
  }
  ctx.emit({
    type: 'prompt',
    promptId: `after-break:${step}`,
    title: '破境后续',
    payload: { step },
  });
};

export const cmdCompleteAfterBreak: Command<{ step?: string }> = (ctx, args) => {
  const c = requirePlay(ctx);
  c.breakPop = null;
  const queue = c.afterBreak.slice();
  if (queue.length && (!args?.step || queue[0] === args.step)) queue.shift();
  else if (args?.step) {
    const index = queue.indexOf(args.step);
    if (index >= 0) queue.splice(index, 1);
  }
  c.afterBreak = queue;
  if (!queue.length) {
    c.holdEvent = false;
    ctx.emit({ type: 'signal', signal: 'after-break' });
  } else {
    cmdContinueAfterBreak(ctx);
  }
};

export const cmdEstablishJindan: Command<{ name: string }> = (ctx, args) => {
  const c = requirePlay(ctx);
  if (!requireXianBreakReady(ctx, c, '结丹')) return;
  const realm = xrealm(ctx, c);
  if (c.xRealm !== 3 || c.xStage !== realm.stages.length - 1) {
    ctx.emit({ type: 'notice', text: '须紫府三关圆满方可结丹', cls: 'danger' });
    return;
  }
  const name = args?.name ?? '';
  const guowei = table<Record<string, unknown>[]>(ctx, 'GUOWEI').find((row) => row.n === name);
  if (!guowei) throw new CoreError('COMMAND_PRECONDITION', `果位不存在：${name}`);
  const rate = jindanRate(ctx, String(guowei.rank), c);
  if (ctx.rng.next() >= rate) {
    c.xiuwei = 0;
    legacyOf(ctx.s).hp = Math.max(
      1,
      Math.round(sharedNum(ctx, 'hp') - sharedNum(ctx, 'hpMax') * 0.3),
    );
    legacyOf(ctx.s).karma = sharedNum(ctx, 'karma') + 3;
    emitLog(ctx, `取「${name}」未得。丹碎于气海，修为尽散，气血去三成。`, 'danger');
    ctx.emit({ type: 'notice', text: '证位未成', cls: 'danger' });
    advanceCultivationTime(ctx, 1);
    return;
  }
  c.guowei = { ...guowei };
  c.guoweiStab = { 余位: 70, 闰位: 65, 正统: 55, 至尊: 45 }[String(guowei.rank)] ?? 60;
  c.xRealm = 4;
  c.xStage = 0;
  c.xiuwei = 0;
  c.lifeMax = 1200;
  recalcCaps(ctx, true, c);
  c.jinxing = true;
  bumpUnlock(ctx, 'xian', 5, c);
  emitLog(ctx, `结丹得果位：${name}（${guowei.rank}）。以己心代天心。`, 'good');
  ctx.emit({ type: 'notice', text: `金丹 · ${name}`, cls: 'good' });
  advanceCultivationTime(ctx, 1);
};

export const cmdTransformDaotai: Command = (ctx) => {
  const c = requirePlay(ctx);
  c.xRealm = 5;
  c.xStage = 0;
  recalcCaps(ctx, true, c);
  c.lifeMax = 0;
  c.lifeStop = true;
  c.anchors = { wu: 1, ren: 1, shi: 1, yi: 1 };
  bumpUnlock(ctx, 'xian', 6, c);
  emitLog(ctx, '道胎既化，寿元遂空，唯锚相系。', 'good');
  ctx.emit({ type: 'notice', text: '道胎 · 寿元已尽，唯锚系之', cls: 'good' });
  advanceCultivationTime(ctx, 1);
};
