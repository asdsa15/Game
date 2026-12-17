// 世界动作分发·体质与灵根域（从 dispatch-misc 独立，避免触碰体量预算）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { notice, rec, set, v } from '../../rules/world.ts';
import {
  forgeAcquiredBody,
  readBodyRootState,
  switchActiveBody,
  toggleReserveSkill,
  type AcquiredBodyId,
} from '../../rules/body-root.ts';

export function dispatchBodyRoot(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  if (name === 'do_body_switch') {
    const res = switchActiveBody(ctx, String(values[0] ?? ''));
    if (!res.ok && res.reason) notice(ctx, res.reason);
    return true;
  }
  if (name === 'do_body_forge') {
    const raw = String(values[0] ?? '');
    const bodyId: AcquiredBodyId =
      raw === 'broken_sword_body' ? 'broken_sword_body' : 'jade_marrow';
    const res = forgeAcquiredBody(ctx, bodyId);
    if (!res.ok && res.reason) notice(ctx, res.reason);
    return true;
  }
  if (name === 'do_body_track') {
    const raw = String(values[0] ?? '');
    const tracked: AcquiredBodyId =
      raw === 'broken_sword_body' ? 'broken_sword_body' : 'jade_marrow';
    const state = readBodyRootState(v(ctx));
    const flags = rec(v(ctx).flags);
    flags.bodyRoot = { ...state, trackedBodyId: tracked };
    set(ctx, 'flags', flags);
    return true;
  }
  if (name === 'do_reserve_skill') {
    const res = toggleReserveSkill(ctx, String(values[0] ?? ''));
    if (!res.ok && res.reason) notice(ctx, res.reason);
    return true;
  }
  return false;
}
