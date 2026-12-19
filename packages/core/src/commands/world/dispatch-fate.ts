// 世界动作分发·fate 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { cmdFateAdvance, cmdFatePick, cmdFateReroll } from './fate.ts';
import {
  cmdSectMeetEnd,
  cmdSectMeetEnter,
  cmdSectMeetRetry,
  cmdTimedBeast,
  cmdTimedFate,
  cmdTimedGo,
  cmdTimedRush,
  cmdTimedSkip,
} from './timed.ts';
import { arg } from './handlers.ts';
import { resolveSmallMatter } from '../../rules/small-matters.ts';
import { resolveFloodRelief, resolveSwordLegacy } from '../../rules/region-linkage.ts';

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
    case 'do_tmbeast':
      cmdTimedBeast(ctx);
      return true;
    case 'do_tmskip':
      cmdTimedSkip(ctx);
      return true;
    case 'do_sectmeet_enter':
      cmdSectMeetEnter(ctx);
      return true;
    case 'do_sectmeet_retry':
      cmdSectMeetRetry(ctx);
      return true;
    case 'do_sectmeet_end':
      cmdSectMeetEnd(ctx);
      return true;
    case 'do_smallmatter':
      resolveSmallMatter(ctx, arg(values), arg(values, 1));
      return true;
    case 'do_swordlegacy_choose':
      resolveSwordLegacy(ctx, arg(values));
      return true;
    case 'do_floodrelief':
      resolveFloodRelief(ctx, arg(values));
      return true;
  }
  return false;
}
