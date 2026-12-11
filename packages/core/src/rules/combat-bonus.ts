import type { CmdCtx } from '../engine/ctx.ts';
import { beastEvolMods } from './companions.ts';
import { tianjiangBonus } from './tianjiang.ts';

/**
 * 战斗乘区接线（W4-4 / W6-3 收尾）。
 *
 * 两个来源汇到一处，避免各战斗调用点各算一套：
 * - 灵兽当前形态的 `mods.atk / mods.def`（BEAST_GROWTH 的 evol 行，只看主战兽**当前阶**，不回算低阶）；
 * - 六部天将 `grant.power` 之和（`tianjiangBonus`）。
 *
 * 只做乘区，不改基础数值；上限由调用处各自 clamp（`computePower` 的 multiplier 仍封顶 4）。
 */
export function battleAtkBonus(ctx: CmdCtx): number {
  return Math.max(0, beastEvolMods(ctx).atk + tianjiangBonus(ctx));
}

/** 减伤：只取灵兽形态（玄甲/负碑），封顶 30%，防止叠出免伤。 */
export function battleDefGuard(ctx: CmdCtx): number {
  return Math.min(0.3, Math.max(0, beastEvolMods(ctx).def));
}
