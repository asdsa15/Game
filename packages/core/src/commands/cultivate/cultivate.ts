import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import {
  advanceCultivationTime,
  emitLog,
  gainXianghuo,
  gainXiuwei,
  hasXianLine,
  hasShenLine,
  isBoth,
  isShen,
  legacyOf,
  monthXianghuo,
  monthXiuwei,
  num,
  pillar,
  settleMonth,
  table,
  xrealm,
} from '../../rules/cultivate.ts';
import { sitFull } from '../../rules/break.ts';
import { rec, set, v, vn } from '../../rules/world.ts';
import { XUN_PER_MONTH } from '../../state/types.ts';
import { afterAction, requirePlay } from './shared.ts';

const XUN_SIT = [
  '天没亮就坐了，露水顺着瓦檐滴到石阶上。',
  '日头移到院当中，影子缩到脚边不动了。',
  '夜里坐的，灯芯爆了一下，屋里暗了半瞬。',
];
const SIT_BATCH_MAX = 600;

function cultivateOnce(ctx: CmdCtx): boolean {
  if (ctx.s.meta.phase !== 'play') return false;
  const c = requirePlay(ctx);
  c.meditate = false;
  const left = Math.max(1, XUN_PER_MONTH - ctx.s.meta.xun);
  const xunNow = ctx.s.meta.xun;
  let xiu = 0;
  let incense = 0;
  if (hasXianLine(c)) xiu = gainXiuwei(ctx, (monthXiuwei(ctx, c) / XUN_PER_MONTH) * left, c);
  if (hasShenLine(c))
    incense = gainXianghuo(ctx, (monthXianghuo(ctx, c).capped / XUN_PER_MONTH) * left, c);
  advanceCultivationTime(ctx, left);
  if (ctx.s.meta.phase !== 'play') return false;
  const span = left > 1 ? `（余 ${left} 旬一并坐过去）` : '';
  if (isShen(c)) {
    if (incense > 0) emitLog(ctx, `坐庙温养到月末，香火 +${incense}`, 'good');
    else emitLog(ctx, '香火已满，这些日子白坐。');
  } else if (isBoth(c) && incense > 0) {
    emitLog(ctx, `打坐到月末，修为 +${xiu}，香火 +${incense}`, 'good');
  } else if (xiu > 0) {
    emitLog(ctx, `${XUN_SIT[xunNow] ?? ''}${span}\u3000修为 +${xiu}`, 'good');
  } else {
    emitLog(ctx, '本境修为已满，再坐也只是白坐——该破境了。', '', 'cult');
  }
  afterAction(ctx, c);
  return false;
}

/** 旧 ACT.cultivate：一次坐满本月余旬，收益先入账，再走月度结算。 */
export const cmdCultivate: Command = (ctx) => {
  cultivateOnce(ctx);
};

/**
 * 化香为气（W5-1）：香火 → 修为，按柱位系数（0.6→3）折抵；
 * 先天道体「香火之化 +50%」落为汇率 ×1.5，月限额度与化香火钱共用 EXCHANGE 口径。
 */
export const cmdXiangQi: Command<{ amount: number | 'max' }> = (ctx, args) => {
  const c = requirePlay(ctx);
  if (!hasShenLine(c)) throw new CoreError('COMMAND_PRECONDITION', '此身未立香火之道');
  const data = rec(table<Record<string, unknown>>(ctx, 'EXCHANGE'));
  const box = num(rec(rec(v(ctx)).miaoUp).box);
  // 月限沿用化香火钱的灵石额度口径，按 1 石 = xiangPerStone 香火折算成香火额度。
  const stoneCap =
    num(data.outCapBase) +
    Math.floor(vn(ctx, 'followers') / num(data.outCapPer, 1)) +
    num(data.outCapBox) * box;
  const cap = Math.max(1, stoneCap) * num(data.xiangPerStone, 100);
  const remain = Math.max(0, cap - vn(ctx, 'xiangExchangeMonth'));
  const afford = Math.floor(num(c.xianghuo));
  const asked =
    args?.amount === 'max' || args?.amount === undefined
      ? afford
      : Math.trunc(num(args?.amount));
  const want = Math.min(asked, afford, remain);
  if (want < 1) {
    emitLog(ctx, '香火化不出气：月限已尽，或香火不足。');
    return;
  }
  const coeff = pillar(ctx, c).coeff;
  const bodyMul = c.body === 'dao' ? 1.5 : 1;
  c.xianghuo -= want;
  const gained = gainXiuwei(ctx, want * coeff * bodyMul, c);
  set(ctx, 'xiangExchangeMonth', vn(ctx, 'xiangExchangeMonth') + want);
  emitLog(
    ctx,
    `化香为气：散香火 ${want}，得修为 ${gained}${bodyMul > 1 ? '（先天道体 ×1.5）' : ''}。`,
    gained > 0 ? 'good' : '',
    'cult',
  );
  afterAction(ctx, c);
};

/** 旧 ACT.cultivate_to：逐次调用真实打坐，停止顺序为阶段 → 境满 → 弹窗。 */
export const cmdCultivateTo: Command = (ctx) => {
  const c = requirePlay(ctx);
  c.meditate = false;
  const shenOnly = isShen(c) && !isBoth(c);
  const unit = shenOnly ? '香火' : '修为';
  if (sitFull(ctx, c)) {
    ctx.emit({ type: 'notice', text: `本境已${unit}满——该去破境，不是再坐` });
    return;
  }

  const year0 = ctx.s.meta.year;
  const month0 = ctx.s.meta.month;
  const xiu0 = c.xiuwei;
  const incense0 = c.xianghuo;
  let iterations = 0;
  let reason = `坐满 ${SIT_BATCH_MAX} 个月仍未到境满——去看看修为之外的事。`;
  let promptSeen = false;
  const observed: CmdCtx = {
    ...ctx,
    emit: (event) => {
      if (event.type === 'prompt') promptSeen = true;
      ctx.emit(event);
    },
  };

  for (let i = 0; i < SIT_BATCH_MAX; i++) {
    cultivateOnce(observed);
    iterations += 1;
    if (ctx.s.meta.phase !== 'play') {
      reason = '外界生变，出坐。';
      break;
    }
    if (sitFull(ctx, c)) {
      reason = '本境已满。';
      break;
    }
    if (promptSeen) {
      reason = '途中有事来敲门——先办事，办完可再坐。';
      break;
    }
  }

  const gainedXiu = c.xiuwei - xiu0;
  const gainedIncense = c.xianghuo - incense0;
  const span = `自 ${year0} 年 ${month0} 月至 ${ctx.s.meta.year} 年 ${ctx.s.meta.month} 月，共 ${iterations} 次打坐`;
  if (gainedXiu || gainedIncense) {
    emitLog(
      ctx,
      `久坐入定，${span}${gainedXiu ? `\u3000修为 +${gainedXiu}` : ''}${gainedIncense ? `\u3000香火 +${gainedIncense}` : ''}`,
      'good',
    );
  }
  ctx.emit({ type: 'batch', action: 'cultivate-to', iterations, reason });
  if (!promptSeen) {
    const current = Math.round(shenOnly ? c.xianghuo : c.xiuwei);
    const target = shenOnly ? pillar(ctx, c).need : xrealm(ctx, c).need || '—';
    ctx.emit({
      type: 'prompt',
      promptId: 'cultivate-to-result',
      title: '坐到此境满',
      payload: { span, reason, unit, current, target, gainedXiu, gainedIncense },
    });
  }
};

export interface MeditateArgs {
  years: number;
}

/** 旧 ACT.do_med：整月闭关，跨过本月余旬，按年循环并遵守三类自动停点。 */
export const cmdMeditate: Command<MeditateArgs> = (ctx, args) => {
  const c = requirePlay(ctx);
  const years = Math.trunc(args?.years ?? 0);
  if (!(years > 0) || years > 100)
    throw new CoreError('COMMAND_PRECONDITION', '闭关年数必须是 1~100 的整数');
  const shen = isShen(c);
  const unit = shen ? '香火' : '修为';
  const current = () => (shen ? c.xianghuo : c.xiuwei);
  const goal = () => (shen ? pillar(ctx, c).need : xrealm(ctx, c).need);
  let total = 0;
  let stopped = '';
  const months = years * 12;
  c.meditate = true;
  ctx.s.meta.xun = 0;
  try {
    for (let i = 0; i < months; i++) {
      const before = current();
      if (hasXianLine(c)) gainXiuwei(ctx, monthXiuwei(ctx, c), c);
      if (hasShenLine(c)) gainXianghuo(ctx, monthXianghuo(ctx, c).capped, c);
      settleMonth(ctx);
      if (ctx.s.meta.phase !== 'play') return;
      total += current() - before;
      const need = goal();
      if (need && current() >= need) {
        stopped = `${unit}已满，出关在即。`;
        break;
      }
      if (!c.lifeStop && c.lifeMax > 0 && c.age / c.lifeMax > 0.9) {
        stopped = '寿元将尽，惊觉须出关寻生机。';
        break;
      }
      if (num(legacyOf(ctx.s).collapse) > 0) {
        stopped = '锚已失稳，崩解期开始了。';
        break;
      }
    }
  } finally {
    c.meditate = false;
  }
  emitLog(ctx, `${shen ? '守庙闭关' : '闭关'} ${years} 年，${unit} +${Math.round(total)}`, 'good');
  ctx.emit({
    type: 'prompt',
    promptId: 'meditate-result',
    title: '岁月流逝',
    payload: {
      years,
      unit,
      gained: Math.round(total),
      current: Math.round(current()),
      goal: goal() || '—',
      age: c.age,
      stopped,
    },
  });
};
