import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { log, notice } from '../../rules/world.ts';
import { syncNpcLives } from '../../rules/npc-life.ts';
import { requirePlay } from '../cultivate/shared.ts';

/**
 * 探听故人近况（Feat-5 · 方向四）：`do_npclife <sync>`。
 *
 * 世界状态本来就按月推演；这一步只把「玩家亲眼看到的」落盘，
 * 因此不消耗时间、不抽随机数，也不会让黄金样本漂移。
 */
export const cmdNpcLife: Command<{ action?: string }> = (ctx, args) => {
  requirePlay(ctx);
  const action = String(args?.action ?? 'sync');
  if (action !== 'sync')
    throw new CoreError('COMMAND_PRECONDITION', `未知的故人近况动作：${action}`);
  const { changed, notes } = syncNpcLives(ctx);
  if (changed === 0) {
    notice(ctx, '故人近况如常。');
    return;
  }
  for (const note of notes.slice(0, 4)) log(ctx, note, '', 'npc');
  if (notes.length > 4) log(ctx, `另有 ${notes.length - 4} 位故人近况有变。`, '', 'npc');
  log(ctx, `探听故人近况：${changed} 人境遇有变。`, 'good', 'npc');
};
