import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { claimInheritance } from '../../rules/inheritance.ts';
import { requirePlay } from '../cultivate/shared.ts';

/** 二周目道痕：`do_inherit claim <ending> <name>`。一世只领一次。 */
export const cmdInherit: Command<{ action?: string; ending?: string; name?: string }> = (
  ctx,
  args,
) => {
  requirePlay(ctx);
  const action = String(args?.action ?? 'claim');
  if (action !== 'claim') throw new CoreError('COMMAND_PRECONDITION', `未知的传承动作：${action}`);
  claimInheritance(ctx, String(args?.ending ?? ''), String(args?.name ?? ''));
};
