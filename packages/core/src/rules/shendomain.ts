/**
 * W7-1 神域进出节点（神道方案 §九·一）。
 * 只做「进得去、出得来、待得住」：准入（位阶/香火/不与洞天并存）、退出、守位计时与香火供奉。
 * 真君争位与 shenjun 结局另行接线，不在本文件伪造。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { log, n, rec, set, v, vn } from './base.ts';
import { shenOrderOf } from './shenorder.ts';

/** 与 rules/world.ts 的 hasShen 同义；此处内联以免 rules 互相 import 成环。 */
function hasShenLine(ctx: CmdCtx): boolean {
  return requireCultivate(ctx.s).cultivation !== 'xian';
}

export const SHEN_DOMAIN = {
  /** 香主（rank 3）以上才踏得进神域门。 */
  minRank: 3,
  /** 过门香火。 */
  enterCost: 50,
  /** 入域后必须留下的底香，避免进门即空。 */
  minLeft: 120,
  /** 守位（争位成功后）每月香火供奉。 */
  holdCost: 120,
  /** 守位满十年才谈结局。 */
  holdMonths: 120,
} as const;

export interface ShenDomainState {
  /** 是否人在神域。 */
  inDomain: boolean;
  /** 已连续守位月数（进出不清零，褫夺才清零）。 */
  months: number;
  /** 争位结果：'' 未争 / 'won' 得位 / 'lost' 失位 / 'struck' 被褫夺。 */
  claim: string;
  /** 连续断供次数，满 3 次褫夺。 */
  struck: number;
  /** 争位与守位都满，等结局判定取用。 */
  ready: boolean;
}

const DEFAULTS: ShenDomainState = {
  inDomain: false,
  months: 0,
  claim: '',
  struck: 0,
  ready: false,
};

export function shenDomainOf(ctx: CmdCtx): ShenDomainState {
  const raw = rec(v(ctx).shenDomain);
  const state = { ...DEFAULTS };
  state.inDomain = raw.inDomain === true;
  state.months = Math.max(0, Math.trunc(n(raw.months)));
  state.claim = String(raw.claim ?? '');
  state.struck = Math.max(0, Math.trunc(n(raw.struck)));
  state.ready = raw.ready === true;
  return state;
}

export function setShenDomain(ctx: CmdCtx, state: ShenDomainState): void {
  set(ctx, 'shenDomain', state);
}

/** 准入缺口逐项列出，不只报「条件不足」。 */
export function shenEnterGaps(ctx: CmdCtx): string[] {
  const gaps: string[] = [];
  if (!hasShenLine(ctx)) gaps.push('未立神道香火');
  const rank = n(shenOrderOf(ctx).rank);
  if (rank < SHEN_DOMAIN.minRank) gaps.push(`位阶不足（需香主，现 ${rank}）`);
  if (v(ctx).inDongtian) gaps.push('尚在洞天，须先归阳世');
  if (shenDomainOf(ctx).inDomain) gaps.push('已在神域');
  const incense = Math.trunc(vn(ctx, 'xianghuo'));
  if (incense < SHEN_DOMAIN.enterCost + SHEN_DOMAIN.minLeft)
    gaps.push(`香火不足（需 ${SHEN_DOMAIN.enterCost + SHEN_DOMAIN.minLeft}，现 ${incense}）`);
  return gaps;
}

/** 过神域门：扣过门香火，置 inDomain，与洞天互斥。 */
export function enterShenDomain(ctx: CmdCtx): void {
  const gaps = shenEnterGaps(ctx);
  if (gaps.length) throw new CoreError('COMMAND_PRECONDITION', `进不得神域：${gaps.join('；')}`);
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - SHEN_DOMAIN.enterCost);
  const state = shenDomainOf(ctx);
  state.inDomain = true;
  setShenDomain(ctx, state);
  log(
    ctx,
    `过神域门，云海无声。香火散 ${SHEN_DOMAIN.enterCost}，门下已无回头路。`,
    'good',
    'story',
  );
}

/** 归阳世：随时可退，守位月数不清零（断供才罚）。 */
export function exitShenDomain(ctx: CmdCtx): void {
  const state = shenDomainOf(ctx);
  if (!state.inDomain) throw new CoreError('COMMAND_PRECONDITION', '本不在神域');
  state.inDomain = false;
  setShenDomain(ctx, state);
  log(ctx, '踏出神域门，云海在身后合拢。人间风里带着土腥气。', '', 'story');
}

/**
 * 月结：守位计时与供奉。
 * 未争位者只计时（为争位后的守位年资铺路）；已得位者按月扣香火，
 * 香火不够则记断供，满三次褫夺（claim 转 struck、月数清零）。
 */
export function settleShenDomainMonth(ctx: CmdCtx): void {
  const state = shenDomainOf(ctx);
  if (!state.inDomain) return;
  state.months += 1;
  if (state.claim === 'won') {
    if (vn(ctx, 'xianghuo') >= SHEN_DOMAIN.holdCost) {
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - SHEN_DOMAIN.holdCost);
      state.struck = 0;
    } else {
      state.struck += 1;
      log(
        ctx,
        `殿中香火断了第 ${state.struck} 个月，位子开始不稳。`,
        'danger',
        'trade',
      );
      if (state.struck >= 3) {
        state.claim = 'struck';
        state.months = 0;
        state.ready = false;
        log(ctx, '连续三月无香，神廷收回了这位真君的名分。', 'danger', 'story');
      }
    }
    if (state.claim === 'won' && state.months >= SHEN_DOMAIN.holdMonths) state.ready = true;
  }
  setShenDomain(ctx, state);
}
export const SHEN_CLAIM = {
  /** 神使（rank 5）才谈得上争位。 */
  reqRank: 5,
  /** 争位试资（香火）；一次不成可再来。 */
  cost: 1000,
  /** 道心试门槛：功德。 */
  merit: 300,
  /** 斗法试成算（与既有器劫同口径：掷中才算过）。 */
  duelRate: 0.65,
  /** 失位反扑：再扣香火。 */
  backlash: 500,
} as const;

export interface ShenClaimResult {
  won: boolean;
  lines: string[];
}

/** 争位三试：香火（试资）/ 道心（功德）/ 斗法（掷骰）。失败记反扑，可再来。 */
export function claimShenThrone(ctx: CmdCtx): ShenClaimResult {
  const state = shenDomainOf(ctx);
  if (!state.inDomain) throw new CoreError('COMMAND_PRECONDITION', '须身在神域才谈得上争位');
  if (state.claim === 'won') throw new CoreError('COMMAND_PRECONDITION', '此位已在手，守位便是');
  const rank = n(shenOrderOf(ctx).rank);
  if (rank < SHEN_CLAIM.reqRank)
    throw new CoreError('COMMAND_PRECONDITION', `位阶不足（需神使，现 ${rank}）`);
  if (vn(ctx, 'xianghuo') < SHEN_CLAIM.cost)
    throw new CoreError('COMMAND_PRECONDITION', `试资不足（需 ${SHEN_CLAIM.cost} 香火）`);

  const lines: string[] = [];
  set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - SHEN_CLAIM.cost);
  lines.push(`香火试已过，散一千香火作试资。`);
  log(ctx, lines[0]!, 'good', 'story');

  // 道心试
  if (vn(ctx, 'merit') < SHEN_CLAIM.merit) {
    set(ctx, 'xianghuo', Math.max(0, vn(ctx, 'xianghuo') - SHEN_CLAIM.backlash));
    state.claim = 'lost';
    state.months = 0;
    state.struck += 1;
    setShenDomain(ctx, state);
    log(
      ctx,
      `道心试未过：功德不足 ${SHEN_CLAIM.merit}，神廷反扑再夺 ${SHEN_CLAIM.backlash} 香火。`,
      'danger',
      'story',
    );
    lines.push('道心试未过');
    return { won: false, lines };
  }
  log(ctx, '道心试已过，一念不动，雷部验名。', 'good', 'story');
  lines.push('道心试已过');

  // 斗法试
  if (ctx.rng.next() >= SHEN_CLAIM.duelRate) {
    set(ctx, 'xianghuo', Math.max(0, vn(ctx, 'xianghuo') - SHEN_CLAIM.backlash));
    state.claim = 'lost';
    state.months = 0;
    state.struck += 1;
    setShenDomain(ctx, state);
    log(
      ctx,
      `斗法试落败：三场之中让了一手，位子暂悬。香火再散 ${SHEN_CLAIM.backlash}。`,
      'danger',
      'story',
    );
    lines.push('斗法试落败');
    return { won: false, lines };
  }
  state.claim = 'won';
  state.months = 0;
  state.struck = 0;
  state.ready = false;
  setShenDomain(ctx, state);
  log(
    ctx,
    '斗法试已过。雷部收名，星君台让席——真君之位，自此归你；往后每月须供一百二十香火。',
    'good',
    'story',
  );
  lines.push('斗法试已过');
  return { won: true, lines };
}
