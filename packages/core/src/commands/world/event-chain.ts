import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { n, rec, set, v } from '../../rules/base.ts';
import {
  abandonEventChain,
  advanceEventChain,
  chainFoe,
  chooseEventChain,
  declineEventChain,
  eventChainRows,
  startEventChain,
} from '../../rules/event-chain.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { requirePlay } from '../cultivate/shared.ts';

/**
 * 多幕事件链：`do_chain <start|advance|fight|choose|abandon|decline> [id|choice]`。
 * 第三幕用真实斗法引擎，胜利由 `settleWin` 回跳到第四幕；失败由 `settleLose` 断线。
 * `decline`（这次不去）零扣款、不激活；`advance` 首幕才垫付并记 depositPaid。
 */
export const cmdChain: Command<{ action?: string; id?: string; choice?: string }> = (ctx, args) => {
  requirePlay(ctx);
  const action = String(args?.action ?? 'advance');
  if (action === 'start') {
    startEventChain(ctx, String(args?.id ?? ''));
    return;
  }
  if (action === 'advance') {
    advanceEventChain(ctx);
    return;
  }
  if (action === 'abandon') {
    abandonEventChain(ctx);
    return;
  }
  if (action === 'decline') {
    declineEventChain(ctx);
    return;
  }
  if (action === 'choose') {
    chooseEventChain(ctx, String(args?.choice || args?.id || ''));
    return;
  }
  if (action === 'fight') {
    const active = rec(rec(v(ctx).flags).eventChain);
    const id = String(active.id ?? '');
    if (!id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
    const row = eventChainRows(ctx).find((item) => item.id === id);
    if (!row) throw new CoreError('COMMAND_PRECONDITION', '因果内容缺失');
    const step = Math.max(1, n(active.step, 1));
    if (step !== 3) throw new CoreError('COMMAND_PRECONDITION', '此刻不必斗法');
    const stepRow = row.steps[2];
    if (!stepRow?.foe) throw new CoreError('COMMAND_PRECONDITION', '第三幕没有可战之敌');
    cmdStartCombat(ctx, {
      origin: { kind: 'chain', chainId: row.id, step: 3 },
      foe: chainFoe(ctx, stepRow),
    });
    // 记下「第三幕已开战」：若玩家遁走回到原幕，行程查询据此显示内容表的 fleeText 回响。
    // 不改战斗规则，只在开战成功后落一个自由形状标记；胜/败/放下都会清链或推进。
    const flags = rec(v(ctx).flags);
    flags.eventChain = { ...active, battleStarted: true };
    set(ctx, 'flags', flags);
    return;
  }
  throw new CoreError('COMMAND_PRECONDITION', `未知的因果动作：${action}`);
};
