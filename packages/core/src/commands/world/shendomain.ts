/** W7-1 神域进出的两个世界动作。规则见 rules/shendomain.ts。 */
import type { CmdCtx, Command } from '../../engine/ctx.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { claimShenThrone, enterShenDomain, exitShenDomain } from '../../rules/shendomain.ts';

export const cmdShenEnter: Command = (ctx: CmdCtx) => {
  requirePlay(ctx);
  enterShenDomain(ctx);
};

export const cmdShenExit: Command = (ctx: CmdCtx) => {
  requirePlay(ctx);
  exitShenDomain(ctx);
};

export const cmdShenClaim: Command = (ctx: CmdCtx) => {
  requirePlay(ctx);
  claimShenThrone(ctx);
};
