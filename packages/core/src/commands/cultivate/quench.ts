import type { Command } from '../../engine/ctx.ts';
import {
  advanceCultivationTime,
  emitLog,
  formatNumber,
  legacyOf,
  num,
  quenchBlock,
  quenchNext,
  recalcCaps,
  sharedNum,
} from '../../rules/cultivate.ts';
import { ledgerAdd, requirePlay } from './shared.ts';

/** 旧 ACT.do_quench：扣料与扣款同源，上限统一交给 recalcCaps。 */
export const cmdQuench: Command = (ctx) => {
  const c = requirePlay(ctx);
  const next = quenchNext(ctx, c);
  if (!next) {
    ctx.emit({ type: 'notice', text: '淬体已至不漏' });
    return;
  }
  if (sharedNum(ctx, 'stones') < next.stones) {
    ctx.emit({ type: 'notice', text: `灵石不足（需 ${next.stones}）`, cls: 'danger' });
    return;
  }
  const materials = legacyOf(ctx.s).bagMat;
  const bag =
    materials && typeof materials === 'object' && !Array.isArray(materials)
      ? (materials as Record<string, unknown>)
      : (legacyOf(ctx.s).bagMat = {});
  if (num(bag[next.herbId]) < next.herbN) {
    ctx.emit({ type: 'notice', text: `药材不足（需 ${next.herbN} 株）`, cls: 'danger' });
    return;
  }
  legacyOf(ctx.s).stones = sharedNum(ctx, 'stones') - next.stones;
  bag[next.herbId] = num(bag[next.herbId]) - next.herbN;
  ledgerAdd(ctx, 'out', `淬体 · ${next.def.name}`, next.stones);
  c.quench = next.lv;
  c.quenchApplied = next.lv;
  recalcCaps(ctx, true, c);
  emitLog(
    ctx,
    `淬体：${next.def.name}。气血上限 ${formatNumber(sharedNum(ctx, 'hpMax'))}，卸力 ${Math.round(quenchBlock(ctx, c) * 100)}%。`,
    'good',
  );
  ctx.emit({ type: 'notice', text: `淬体 · ${next.def.name}`, cls: 'good' });
  advanceCultivationTime(ctx, 1);
};
