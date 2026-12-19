import type { Command } from '../../engine/ctx.ts';
import { gameView } from '../../state/view.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { resolveTimed, type TimedChoice } from '../../rules/timed.ts';
import { rec } from '../../rules/base.ts';
import { advance, notice } from '../../rules/world.ts';
import { cmdStartCombat } from '../combat/index.ts';
import {
  clearSectMeetRun,
  forfeitPaidRetry,
  prepareSectMeetEnter,
  prepareSectMeetRetry,
  readSectMeetRun,
  recordSectMeetQuick,
} from '../../rules/sect-meet.ts';

function run(ctx: Parameters<typeof requirePlay>[0], choice: TimedChoice): void {
  requirePlay(ctx);
  const pendingId = String(rec(gameView(ctx.s).timed).id ?? '');
  if (!resolveTimed(ctx, choice)) {
    notice(ctx, choice === 'skip' ? '眼下没有等着的事' : '此事无法按此方式赴约');
    return;
  }
  if (pendingId === 'sect_meet' && choice !== 'skip' && choice !== 'fate') {
    recordSectMeetQuick(ctx, choice);
  }
  if (pendingId === 'sect_meet') clearSectMeetRun(ctx);
  if (choice !== 'skip' && choice !== 'rush') advance(ctx, 1);
}

export const cmdTimedGo: Command = (ctx) => run(ctx, 'go');
export const cmdTimedRush: Command = (ctx) => run(ctx, 'rush');
export const cmdTimedFate: Command = (ctx) => run(ctx, 'fate');
export const cmdTimedSkip: Command = (ctx) => run(ctx, 'skip');
export const cmdTimedBeast: Command = (ctx) => run(ctx, 'beast');

/** D2 宗门大比 · 亲自上场（演武隔离，不触发真实败北死亡）。 */
export const cmdSectMeetEnter: Command = (ctx) => {
  requirePlay(ctx);
  const pending = rec(gameView(ctx.s).timed);
  if (pending.id !== 'sect_meet') {
    notice(ctx, '眼下没有大比可上');
    return;
  }
  const fight = prepareSectMeetEnter(ctx);
  if (!fight) {
    const existing = readSectMeetRun(gameView(ctx.s));
    notice(
      ctx,
      existing && existing.results.length >= 1 ? '若要再战，须押 10 石' : '今年大比无人可对',
    );
    return;
  }
  cmdStartCombat(ctx, { origin: { kind: 'practice' }, foe: fight.foe });
};

/** D2 宗门大比 · 押 10 石再战一次（已押注但中途退出则免费续战）。 */
export const cmdSectMeetRetry: Command = (ctx) => {
  requirePlay(ctx);
  const result = prepareSectMeetRetry(ctx);
  if (!result.ok) {
    notice(ctx, result.reason);
    return;
  }
  cmdStartCombat(ctx, { origin: { kind: 'practice' }, foe: result.fight.foe });
};

/** D2 宗门大比 · 收手：已押注再战却中途退出时按败收尾；未战则等同“不去”。 */
export const cmdSectMeetEnd: Command = (ctx) => {
  requirePlay(ctx);
  if (forfeitPaidRetry(ctx)) return;
  const view = gameView(ctx.s);
  const pending = rec(view.timed);
  const run = readSectMeetRun(view);
  if (pending.id === 'sect_meet' && run && run.results.length === 0) {
    if (resolveTimed(ctx, 'skip')) clearSectMeetRun(ctx);
    return;
  }
  if (run && run.ended) {
    clearSectMeetRun(ctx);
    return;
  }
  notice(ctx, '眼下没有可收手的大比');
};
