// 世界动作分发·fate 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { cmdFateAdvance, cmdFatePick, cmdFateReroll } from './fate.ts';
import { cmdTimedFate, cmdTimedGo, cmdTimedRush, cmdTimedSkip } from './timed.ts';
import { arg } from './handlers.ts';

export function dispatchFate(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_fatepick':
      cmdFatePick(ctx, { id: arg(values) });
      return true;
    case 'do_fateadv':
      cmdFateAdvance(ctx);
      return true;
    case 'do_faterr':
      cmdFateReroll(ctx);
      return true;
    case 'do_tmgo':
      cmdTimedGo(ctx);
      return true;
    case 'do_tmrush':
      cmdTimedRush(ctx);
      return true;
    case 'do_tmfate':
      cmdTimedFate(ctx);
      return true;
    case 'do_tmskip':
      cmdTimedSkip(ctx);
      return true;
  }
  return false;
}
