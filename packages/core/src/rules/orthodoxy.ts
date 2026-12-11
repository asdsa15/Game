import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { log, n, notice, rec, set, spend, v, vn } from './world.ts';

export type OrthodoxyStatus = 'none' | 'orthodox' | 'wild' | 'heretic' | 'wanted';

export interface OrthodoxyView {
  hasShen: boolean;
  status: OrthodoxyStatus;
  statusLabel: string;
  actStage: 0 | 1 | 2;
  yinsiStage: number;
  redirectCount: number;
  arrestPending: boolean;
  xiejuReady: boolean;
  canOpenAct1: boolean;
  canTriggerAct2: boolean;
  canCrownXieju: boolean;
  canRepent: boolean;
}

function getFlags(ctx: CmdCtx): Record<string, unknown> {
  return rec(v(ctx).flags);
}

function setFlags(ctx: CmdCtx, flags: Record<string, unknown>): void {
  set(ctx, 'flags', flags);
}

function xiesiActRow(ctx: CmdCtx, act: 1 | 2): Record<string, unknown> | null {
  const raw = ctx.c.XIESI_ACTS;
  if (!Array.isArray(raw)) return null;
  const hit = raw.find((item) => rec(item).act === act);
  return hit ? rec(hit) : null;
}

/**
 * 正祀 / 淫祀 / 邪祀三幕与祀部缉拿的只读视图（单一真源）。
 * 状态全部存于现有松域 meta.flags，不改 SaveEnvelopeV2Schema 与旧档结构。
 */
export function orthodoxyView(view: Record<string, unknown>): OrthodoxyView {
  const cultivation = String(view.cultivation ?? 'xian');
  const hasShen = cultivation !== 'xian';
  const flags = rec(view.flags);
  const karma = Math.max(0, n(view.karma));
  const xianghuo = Math.max(0, n(view.xianghuo));
  const resentment = Math.max(0, n(view.resentment));
  const vowDebt = Math.max(0, n(view.vowDebt));
  const faxiang = String(view.faxiang ?? '');
  const orderRank = Math.max(0, Math.trunc(n(rec(rec(view.miaoUp).order).rank)));

  const act1 = !!flags.xiesiAct1;
  const act2 = !!flags.xiesiAct2;
  const actStage: 0 | 1 | 2 = act2 ? 2 : act1 ? 1 : 0;
  const yinsiStage = Math.max(0, Math.trunc(n(flags.yinsiStage)));
  const redirectCount = Math.max(0, Math.trunc(n(flags.xiesiRedirectCount)));
  const arrestPending = !!flags.yinsiArrestPending;
  const xiejuFlag = !!flags.xieju;

  let status: OrthodoxyStatus = 'none';
  let statusLabel = '未入神道';
  if (hasShen) {
    if (arrestPending || yinsiStage >= 3) {
      status = 'wanted';
      statusLabel = '祀部缉拿';
    } else if (xiejuFlag || yinsiStage >= 2 || act2) {
      status = 'heretic';
      statusLabel = '淫祀坐实';
    } else if (act1 || yinsiStage >= 1 || redirectCount >= 1) {
      status = 'wild';
      statusLabel = '淫祀初现';
    } else if (orderRank > 0) {
      status = 'orthodox';
      statusLabel = '正祀在册';
    } else {
      status = 'wild';
      statusLabel = '民间野祀';
    }
  }

  const canOpenAct1 =
    hasShen && !act1 && (karma >= 30 || faxiang === 'g6' || faxiang === 'g10' || vowDebt >= 1);
  const canTriggerAct2 = hasShen && act1 && !act2 && (karma >= 120 || resentment >= 6);
  const xiejuReady = hasShen && xiejuFlag && karma >= 500 && xianghuo >= 2000;
  const canRepent = hasShen && (yinsiStage >= 1 || act1 || arrestPending || xiejuFlag);

  return {
    hasShen,
    status,
    statusLabel,
    actStage,
    yinsiStage,
    redirectCount,
    arrestPending,
    xiejuReady,
    canOpenAct1,
    canTriggerAct2,
    canCrownXieju: xiejuReady,
    canRepent,
  };
}

/** 触发邪祀第一幕《血香初燃》（每局至多一次）。 */
export function triggerXiesiAct1(ctx: CmdCtx): boolean {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') return false;
  const flags = getFlags(ctx);
  if (flags.xiesiAct1) return false;
  flags.xiesiAct1 = 1;
  flags.yinsiStage = Math.max(n(flags.yinsiStage), 1);
  setFlags(ctx, flags);
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + 120);
  set(ctx, 'followers', vn(ctx, 'followers') + 40);
  set(ctx, 'karma', vn(ctx, 'karma') + 25);
  const row = xiesiActRow(ctx, 1);
  log(
    ctx,
    String(row?.log ?? '邪祀第一幕《血香初燃》：邪祀既立，不问善恶；百求百应，皆作孽债。'),
    'danger',
    'story',
  );
  if (row) {
    ctx.emit({
      type: 'prompt',
      promptId: 'xiesi-act',
      title: String(row.title ?? '第一幕 · 血香初燃'),
      payload: row,
    });
  }
  return true;
}

/** 触发邪祀第二幕《以业代劫》（需已立第一幕，每局至多一次）。 */
export function triggerXiesiAct2(ctx: CmdCtx): boolean {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') return false;
  const flags = getFlags(ctx);
  if (!flags.xiesiAct1 || flags.xiesiAct2) return false;
  flags.xiesiAct2 = 1;
  flags.xieju = 1;
  flags.yinsiStage = Math.max(n(flags.yinsiStage), 2);
  setFlags(ctx, flags);
  set(ctx, 'resentment', Math.floor(vn(ctx, 'resentment') / 2));
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + 300);
  set(ctx, 'karma', vn(ctx, 'karma') + 40);
  const row = xiesiActRow(ctx, 2);
  log(
    ctx,
    String(
      row?.log ?? '邪祀第二幕《以业代劫》：以业抗劫，神躯虽存而道心已蚀；自此以后，唯进无退。',
    ),
    'danger',
    'story',
  );
  if (row) {
    ctx.emit({
      type: 'prompt',
      promptId: 'xiesi-act',
      title: String(row.title ?? '第二幕 · 以业代劫'),
      payload: row,
    });
  }
  return true;
}

/** 邪祀线主动动作：open（第一幕）/ act2（第二幕）/ crown（邪祀自封结局 xieju）。 */
export function cmdXiesi(ctx: CmdCtx, action: string): void {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') {
    notice(ctx, '仙道之身不立邪祀');
    return;
  }
  const view = orthodoxyView(v(ctx));
  if (action === 'open') {
    if (!view.canOpenAct1) {
      notice(ctx, view.actStage >= 1 ? '邪祀第一幕已启' : '业力或法相未至，尚立不起血香');
      return;
    }
    triggerXiesiAct1(ctx);
    return;
  }
  if (action === 'act2') {
    if (!view.canTriggerAct2) {
      notice(ctx, view.actStage >= 2 ? '邪祀第二幕已过' : '需先立第一幕且业力 ≥ 120 或怨念 ≥ 6');
      return;
    }
    triggerXiesiAct2(ctx);
    return;
  }
  if (action === 'crown') {
    if (!view.canCrownXieju) {
      notice(ctx, '需邪祀坐实（二幕已过）、业力 ≥ 500 且香火 ≥ 2000');
      return;
    }
    set(ctx, 'endingId', 'xieju');
    ctx.s.meta.phase = 'over';
    set(ctx, 'combat', null);
    set(ctx, 'deathReason', '邪敕自封，神格将成而真我已泯。满殿高呼真君号，再无当年修道人。');
    log(ctx, '邪敕自封——香火成牢，再无当年修道人。', 'danger', 'story');
    return;
  }
  throw new CoreError('COMMAND_PRECONDITION', `未知邪祀动作：${action}`);
}

/**
 * 祀部缉拿月结（置于 settleWorldMonth，不消耗 ctx.rng，黄金对照期间不触发）。
 */
export function settleOrthodoxyMonth(ctx: CmdCtx): void {
  if (ctx.contentDraw === false) return;
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') return;
  const flags = getFlags(ctx);
  const karma = vn(ctx, 'karma');
  const redirectCount = n(flags.xiesiRedirectCount);
  if (!flags.xiesiAct1 && karma < 60 && redirectCount < 1) return;

  let stage = Math.max(0, Math.trunc(n(flags.yinsiStage)));
  if (stage < 2 && (karma >= 150 || redirectCount >= 3)) {
    stage = 2;
    flags.yinsiStage = 2;
    flags.xieju = 1;
    setFlags(ctx, flags);
    log(ctx, '查祀文书到庙，账目对不上了。正祀之路，自此关了一半。', 'danger', 'story');
  }

  const cooldown = n(flags.yinsiArrestCooldownTurn);
  if (karma >= 250 && stage >= 2 && !flags.yinsiArrestPending && ctx.s.meta.turn >= cooldown) {
    flags.yinsiStage = 3;
    flags.yinsiArrestPending = 1;
    setFlags(ctx, flags);
    log(ctx, '祀部缉文出城。来者不止差役，还有几个从前帮过的人。', 'danger', 'story');
    ctx.emit({
      type: 'prompt',
      promptId: 'yinsi-arrest',
      title: '祀部缉拿 · 淫祀查办',
      payload: {
        karma,
        xianghuo: vn(ctx, 'xianghuo'),
        stones: vn(ctx, 'stones'),
        actStage: flags.xiesiAct2 ? 2 : flags.xiesiAct1 ? 1 : 0,
      },
    });
  }
}

/** 祀部缉拿与正淫转换裁决：bribe / repent / defy / surrender。 */
export function cmdYinsi(ctx: CmdCtx, choice: string): void {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') {
    notice(ctx, '仙道之身不受祀部查办');
    return;
  }
  const flags = getFlags(ctx);
  const pending = !!flags.yinsiArrestPending;
  const stage = Math.max(0, Math.trunc(n(flags.yinsiStage)));

  if (choice === 'bribe') {
    if (!pending) {
      notice(ctx, '此刻尚无祀部缉文');
      return;
    }
    if (vn(ctx, 'xianghuo') < 300 || vn(ctx, 'stones') < 400) {
      notice(ctx, '需香火 300 与灵石 400 方可暂压缉文');
      return;
    }
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 300);
    spend(ctx, 400, '祀部打点');
    flags.yinsiArrestPending = 0;
    flags.yinsiArrestCooldownTurn = ctx.s.meta.turn + 12;
    setFlags(ctx, flags);
    log(ctx, '你散去香火与灵石打点差役，缉文暂压十二月。', 'danger', 'npc');
    return;
  }

  if (choice === 'repent') {
    if (stage < 1 && !flags.xiesiAct1 && !pending && !flags.xieju) {
      notice(ctx, '庙中本无淫祀旧账');
      return;
    }
    set(ctx, 'xianghuo', Math.floor(vn(ctx, 'xianghuo') * 0.5));
    set(ctx, 'karma', Math.max(0, vn(ctx, 'karma') - 120));
    flags.yinsiStage = 0;
    flags.yinsiArrestPending = 0;
    flags.xieju = 0;
    flags.yinsiArrestCooldownTurn = ctx.s.meta.turn + 12;
    setFlags(ctx, flags);
    log(
      ctx,
      '庙中旧物清出，重挂敕额。转正那日香客不多；可进来的每一位，眼睛都是干净的。',
      'good',
      'story',
    );
    return;
  }

  if (choice === 'defy') {
    if (!pending) {
      notice(ctx, '此刻尚无祀部缉文');
      return;
    }
    if (vn(ctx, 'xianghuo') >= 800 && flags.xiesiAct2) {
      const damage = Math.max(1, Math.round(vn(ctx, 'hpMax') * 0.3));
      set(ctx, 'hp', Math.max(1, vn(ctx, 'hp') - damage));
      set(ctx, 'templeBroken', n(v(ctx).templeBroken) + 1);
      set(ctx, 'karma', vn(ctx, 'karma') + 50);
      flags.yinsiArrestPending = 0;
      flags.yinsiArrestCooldownTurn = ctx.s.meta.turn + 6;
      setFlags(ctx, flags);
      log(
        ctx,
        `你以邪火逼退祀部差役，气血 −${damage}，庙宇受损，六月后恐再有大军压境。`,
        'danger',
        'combat',
      );
      return;
    }
    // 实力不济强行抗法，当场定罪转入 yinsi 结局
  } else if (choice !== 'surrender') {
    throw new CoreError('COMMAND_PRECONDITION', `未知祀部缉拿选项：${choice}`);
  } else if (!pending && (stage < 3 || vn(ctx, 'karma') < 250)) {
    notice(ctx, '尚未至祀部定罪之时');
    return;
  }

  flags.yinsiArrestPending = 0;
  setFlags(ctx, flags);
  set(ctx, 'endingId', 'yinsi');
  ctx.s.meta.phase = 'over';
  set(ctx, 'combat', null);
  set(
    ctx,
    'deathReason',
    '司刑真官查账定罪，敕额摘下，神像抬走。镇子那头传来午饭香气，人间照常开饭。',
  );
  log(ctx, '祀部缉拿定罪：淫祀之殇。', 'danger', 'story');
}

export function recordXiesiRedirect(ctx: CmdCtx): void {
  const flags = getFlags(ctx);
  flags.xiesiRedirectCount = n(flags.xiesiRedirectCount) + 1;
  setFlags(ctx, flags);
  set(ctx, 'karma', vn(ctx, 'karma') + 15);
  if (ctx.contentDraw !== false && !flags.xiesiAct1) {
    triggerXiesiAct1(ctx);
  }
}
