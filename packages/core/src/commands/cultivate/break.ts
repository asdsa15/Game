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
  legacyOf,
  num,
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
  realmName,
  reciteVerse,
  rollTribulation,
  tribCounter,
  tribFailPenalty,
  xianBreakRate,
} from '../../rules/break.ts';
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
  pushDestinyPick,
} from '../../rules/destiny.ts';
import { afterAction, consumeQuality, requirePlay } from './shared.ts';

/**
 * 心魔问真人：问题必须指向玩家这一局真实做过的事，从 chronicle 年谱里取。
 * 只叙述已发生的事实，禁止虚构 NPC 或事件。
 */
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
  kind: 'place' | 'pill' | 'guard';
  value: string;
}

function requireXianBreakReady(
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
  if (args.kind === 'place') {
    c.prep.place = ['cave', 'sect', 'wild'].includes(args.value) ? args.value : 'wild';
  } else if (args.kind === 'pill') {
    c.prep.pill = args.value === 'none' ? null : args.value;
  } else if (args.kind === 'guard') {
    c.prep.guard = args.value === 'none' ? null : args.value;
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

function resolveXianBreak(ctx: CmdCtx, rate: number): void {
  const c = requirePlay(ctx);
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
    const damage = Math.round(sharedNum(ctx, 'hpMax') * (0.12 + ctx.rng.next() * 0.15));
    legacyOf(ctx.s).hp = Math.max(1, sharedNum(ctx, 'hp') - damage);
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
    // 道伤：带 scarOnFail 的道果（逆取）让失败留下疤痕，每道伤 -5% 下次破境成功率。
    const scarCount = destinyBonusOf(ctx, c).scarOnFail;
    if (scarCount > 0) {
      const added = addDestinyScars(c, scarCount, c.xRealm);
      if (added > 0) emitLog(ctx, `道伤随身：留下 ${added} 道疤痕。`, 'danger', 'cult');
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
        payload: { rows: gate.rows, art: 'front_moment_break_foundation' },
      });
      return;
    }
    if (gated && ritual.phase === 'foundation') {
      const trib = rollTribulation(ctx, c);
      // 神道玩家：已到天劫则由神道天劫接管本次引劫（飞升除外）。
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
  if (prep.guard) {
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
export const cmdChooseBreakDestiny: Command<{ id: string }> = (ctx, args) => {
  const c = requirePlay(ctx);
  const id = String(args?.id ?? '');
  const row = destinyRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `未知道果：${id}`);
  const pop = c.breakPop;
  if (!pop || pop.phase !== 'settle' || pop.fail) {
    ctx.emit({ type: 'notice', text: '此刻无道果可选', cls: 'danger' });
    return;
  }
  if (destinyPickedInRealm(c, c.xRealm)) {
    ctx.emit({ type: 'notice', text: '此境道果已定', cls: 'danger' });
    return;
  }
  pushDestinyPick(c, { id, realm: c.xRealm });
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
