import type { CmdCtx, Command } from '../../engine/ctx.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { claimQuest } from '../../rules/quest.ts';

/**
 * 领取一条已完成的委托。
 *
 * 只暴露"领取"这一个动作：委托的进度是**派生**的（读 tally / flags / realm），
 * 不需要也不应该有"接取"——否则玩家可以接了不做，白占一条清单位置。
 */
export const cmdQuestClaim: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const id = String(args?.id ?? '').trim();
  if (!id) throw new Error('cmdQuestClaim：id 不能为空');
  claimQuest(ctx as CmdCtx, id);
};
