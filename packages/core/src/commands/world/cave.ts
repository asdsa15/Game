import type { Command } from '../../engine/ctx.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { harvestCave, plantCave, promoteCave, upgradeCaveFacility } from '../../rules/cave.ts';

export interface CavePlantArgs {
  plantId: string;
  n: number;
}

export interface CaveFacilityArgs {
  id: string;
}

export const cmdCaveUpgradeFacility: Command<CaveFacilityArgs> = (ctx, args) => {
  requirePlay(ctx);
  upgradeCaveFacility(ctx, args?.id ?? '');
};

/** 对应世界动作 do_cave_promote；时间推进由世界动作统一包装。 */
export const cmdCavePromote: Command = (ctx) => {
  requirePlay(ctx);
  promoteCave(ctx);
};

/** 对应世界动作 do_plant <plantId> <n>。 */
export const cmdCavePlant: Command<CavePlantArgs> = (ctx, args) => {
  requirePlay(ctx);
  plantCave(ctx, args?.plantId ?? '', Number(args?.n));
};

/** 对应世界动作 do_harvest。 */
export const cmdCaveHarvest: Command = (ctx) => {
  requirePlay(ctx);
  harvestCave(ctx);
};
