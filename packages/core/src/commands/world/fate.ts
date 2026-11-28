import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { cmdCompleteAfterBreak } from '../cultivate/break.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { fateCandidates, fateInfo } from '../../rules/fate.ts';
import { table } from '../../rules/cultivate.ts';
import { advance, log, n, notice, rec, set, v } from '../../rules/world.ts';

export interface FatePickArgs {
  id: string;
}

export const cmdFatePick: Command<FatePickArgs> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  if (!fateCandidates(v(ctx)).includes(id) || v(ctx).fate) {
    throw new CoreError('COMMAND_PRECONDITION', '此命格不在当前候选或命格已定');
  }
  const info = fateInfo({ ...v(ctx), fate: { id, tier: 1 } });
  set(ctx, 'fate', { id, tier: 1 });
  log(ctx, `道痕入骨：${info?.name ?? id}。${info?.cost ?? ''}`, 'good', 'cult');
  ctx.emit({ type: 'notice', text: `道痕 · ${info?.name ?? id}`, cls: 'good' });
  const queue = Array.isArray(v(ctx).afterBreak) ? (v(ctx).afterBreak as unknown[]) : [];
  if (queue.includes('fate')) cmdCompleteAfterBreak(ctx, { step: 'fate' });
};

export const cmdFateAdvance: Command = (ctx) => {
  requirePlay(ctx);
  const info = fateInfo(v(ctx));
  if (!info?.canAdvance) {
    notice(ctx, info ? `进阶需：${info.advanceRequirement}` : '命格未定');
    return;
  }
  const fate = rec(v(ctx).fate);
  fate.tier = 2;
  set(ctx, 'fate', fate);
  log(ctx, `命格进阶：${info.name}。${info.gain}`, 'good', 'cult');
  ctx.emit({ type: 'notice', text: '命格进阶', cls: 'good' });
};

export const cmdFateReroll: Command = (ctx) => {
  const c = requirePlay(ctx);
  const info = fateInfo(v(ctx));
  if (!info) {
    notice(ctx, '命格未定');
    return;
  }
  if (!info.canReroll) {
    notice(ctx, '此生只有一次重悟');
    return;
  }
  const realm = table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS')[c.xRealm];
  set(ctx, 'fateReroll', 1);
  set(ctx, 'fate', null);
  c.xiuwei = Math.round(n(realm?.need, 100) * 0.3);
  log(ctx, '你把旧痕从骨里刮了出去。修为散了大半，这一旬用在了静室里。', 'danger', 'cult');
  advance(ctx, 1);
  ctx.emit({
    type: 'prompt',
    promptId: 'fate-choice',
    title: '道痕 · 重悟择一',
    payload: { candidates: fateCandidates(v(ctx)), rerolled: true },
  });
};
