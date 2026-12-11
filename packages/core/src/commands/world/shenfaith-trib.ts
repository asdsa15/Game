/** W7-2 信仰天劫的世界动作：`do_shentrib <ascend|resentment|heart>`。 */
import type { CmdCtx, Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { faceShenTrib, type ShenTribKind } from '../../rules/shenfaith-trib.ts';

const KINDS: readonly ShenTribKind[] = ['ascend', 'resentment', 'heart'];

function parseKind(arg: string): ShenTribKind {
  if (!KINDS.includes(arg as ShenTribKind))
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `未知天劫：${arg || '空'}（ascend/resentment/heart）`,
    );
  return arg as ShenTribKind;
}

export const cmdShenTrib: Command<{ kind?: string }> = (ctx: CmdCtx, args) => {
  requirePlay(ctx);
  faceShenTrib(ctx, parseKind(String(args?.kind ?? '')));
};
