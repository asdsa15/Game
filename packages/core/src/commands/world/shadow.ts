import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { v, vn } from '../../rules/base.ts';
import { clearPastShadow, pastShadowOf, recordPastShadow, shadowFoe } from '../../rules/shadow.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { requirePlay } from '../cultivate/shared.ts';

/**
 * 前世留影：`do_shadow <record|spar|clear> [name] [realmName] [power]`。
 * `record` 只接收 WDS2 验签后的摘要；`spar` 走真实斗法，来源标记 shadow。
 */
export const cmdShadow: Command<{
  action?: string;
  name?: string;
  realmName?: string;
  power?: number;
}> = (ctx, args) => {
  requirePlay(ctx);
  const action = String(args?.action ?? 'spar');
  if (action === 'record') {
    recordPastShadow(
      ctx,
      String(args?.name ?? ''),
      String(args?.realmName ?? ''),
      Number(args?.power ?? 10),
    );
    return;
  }
  if (action === 'clear') {
    clearPastShadow(ctx);
    return;
  }
  if (action === 'spar') {
    const shadow = pastShadowOf(v(ctx));
    if (!shadow) throw new CoreError('COMMAND_PRECONDITION', '尚无前世留影可切磋');
    if (vn(ctx, 'hp') <= 0) throw new CoreError('COMMAND_PRECONDITION', '气血未复，暂不可切磋');
    cmdStartCombat(ctx, { origin: { kind: 'shadow' }, foe: shadowFoe(ctx, shadow) });
    return;
  }
  throw new CoreError('COMMAND_PRECONDITION', `未知的留影动作：${action}`);
};
