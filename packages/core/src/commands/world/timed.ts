import type { Command } from '../../engine/ctx.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { resolveTimed, type TimedChoice } from '../../rules/timed.ts';
import { advance, notice } from '../../rules/world.ts';

function run(ctx: Parameters<typeof requirePlay>[0], choice: TimedChoice): void {
  requirePlay(ctx);
  if (!resolveTimed(ctx, choice)) {
    notice(ctx, choice === 'skip' ? '眼下没有等着的事' : '此事无法按此方式赴约');
    return;
  }
  if (choice !== 'skip' && choice !== 'rush') advance(ctx, 1);
}

export const cmdTimedGo: Command = (ctx) => run(ctx, 'go');
export const cmdTimedRush: Command = (ctx) => run(ctx, 'rush');
export const cmdTimedFate: Command = (ctx) => run(ctx, 'fate');
export const cmdTimedSkip: Command = (ctx) => run(ctx, 'skip');
