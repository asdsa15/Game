import type { CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requireCultivate, type CultivateState } from '../../state/cultivate.ts';
import { gameView as legacyOf } from '../../state/view.ts';

export function requirePlay(ctx: CmdCtx): CultivateState {
  if (!ctx.s.meta.started || ctx.s.meta.phase !== 'play') {
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `命令需要 play 阶段（当前 ${ctx.s.meta.phase}，started=${ctx.s.meta.started}）`,
    );
  }
  return requireCultivate(ctx.s);
}

export function ledgerAdd(ctx: CmdCtx, kind: 'in' | 'out', label: string, amount: number): void {
  const legacy = legacyOf(ctx.s);
  const ledger =
    legacy.ledger && typeof legacy.ledger === 'object' && !Array.isArray(legacy.ledger)
      ? (legacy.ledger as Record<string, unknown>)
      : (legacy.ledger = { income: [], expense: [] });
  const key = kind === 'in' ? 'income' : 'expense';
  const rows = Array.isArray(ledger[key]) ? (ledger[key] as unknown[]) : (ledger[key] = []);
  rows.push({ label, amount });
}

export function consumeQuality(ctx: CmdCtx, id: string): boolean {
  const crafted = legacyOf(ctx.s).craftedQ;
  if (!crafted || typeof crafted !== 'object' || Array.isArray(crafted)) return false;
  const rows = (crafted as Record<string, unknown>)[id];
  if (!Array.isArray(rows)) return false;
  const row = rows.find(
    (item) => item && typeof item === 'object' && Number((item as Record<string, unknown>).n) > 0,
  ) as Record<string, unknown> | undefined;
  if (!row) return false;
  row.n = Number(row.n) - 1;
  return true;
}

export function afterAction(ctx: CmdCtx, c: CultivateState): void {
  if (!c.holdEvent) ctx.emit({ type: 'signal', signal: 'maybe-event' });
}
