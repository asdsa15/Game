// 世界动作分发·explore 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp } from '../../rules/cultivate.ts';
import {
  chooseRuin,
  leaveRuin,
  searchRuin,
  startRuin,
  stepRuin,
  takeRuin,
} from '../../rules/ruin.ts';
import { advance, arr, log, n, notice, rec, set, v } from '../../rules/world.ts';
import {
  cmdDungeonClaim,
  cmdDungeonChoose,
  cmdDungeonEnter,
  cmdDungeonRetreat,
} from './dungeon.ts';
import { cmdCavePromote, cmdCaveUpgradeFacility } from './cave.ts';
import { cmdTrialClaim, cmdTrialEnter, cmdTrialFight } from './trial.ts';
import { cmdChain } from './event-chain.ts';
import { cmdShadow } from './shadow.ts';
import { cmdInherit } from './inheritance.ts';
import { cmdQuestClaim } from './quest.ts';
import { settleCaveDisaster } from '../../rules/cave.ts';
import { rows, arg } from './handlers.ts';
import type { Rows } from './handlers.ts';

export function dispatchExplore(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_cave_promote':
      cmdCavePromote(ctx);
      return true;
    case 'do_cave_upgrade':
      cmdCaveUpgradeFacility(ctx, { id: arg(values) });
      return true;
    case 'do_cave_disaster': {
      const dispatch = arg(values) === 'clan' ? 'clan' : 'normal';
      settleCaveDisaster(ctx, { dispatch });
      return true;
    }
    case 'do_ruinsearch':
      searchRuin(ctx);
      return true;
    case 'do_ruingo':
      startRuin(ctx, arg(values));
      return true;
    case 'do_ruinstep':
      stepRuin(ctx);
      return true;
    case 'do_ruinopt':
      chooseRuin(ctx, arg(values), arg(values, 1));
      return true;
    case 'do_ruintake':
      takeRuin(ctx, arg(values));
      return true;
    case 'do_ruinleave':
      leaveRuin(ctx);
      return true;
    case 'do_dungeonenter':
      cmdDungeonEnter(ctx, {
        id: arg(values),
        difficulty: arg(values, 1) === 'hard' ? 'hard' : 'normal',
      });
      return true;
    case 'do_dungeonchoose':
      cmdDungeonChoose(ctx, { key: arg(values) });
      return true;
    case 'do_dungeonretreat':
      cmdDungeonRetreat(ctx);
      return true;
    case 'do_dungeonclaim':
      cmdDungeonClaim(ctx, { choice: values[0] ?? '' });
      return true;
    case 'do_questclaim':
      cmdQuestClaim(ctx, { id: arg(values) });
      return true;
    case 'do_trialenter':
      cmdTrialEnter(ctx, { id: arg(values) });
      return true;
    case 'do_trialfight':
      cmdTrialFight(ctx, { id: arg(values) });
      return true;
    case 'do_trialclaim':
      cmdTrialClaim(ctx, { id: arg(values) });
      return true;
    case 'do_chain':
      cmdChain(ctx, {
        action: arg(values) || 'advance',
        id: arg(values, 1),
        choice: arg(values, 2),
      });
      return true;
    case 'do_shadow':
      cmdShadow(ctx, {
        action: arg(values) || 'spar',
        name: arg(values, 1),
        realmName: arg(values, 2),
        power: Number(values[3] ?? 10),
      });
      return true;
    case 'do_inherit':
      cmdInherit(ctx, {
        action: arg(values) || 'claim',
        ending: arg(values, 1),
        name: arg(values, 2),
      });
      return true;
    case 'do_travel': {
      const id = arg(values);
      const place = rows<Rows[number]>(ctx, 'REGIONS').find((row) => row.id === id);
      if (!place) return true;
      const cultivate = requireCultivate(ctx.s);
      let rank: number;
      if (cultivate.cultivation !== 'shen') {
        const realms = rows<Rows[number]>(ctx, 'XIAN_REALMS');
        const realmIndex = clamp(cultivate.xRealm, 0, Math.max(0, realms.length - 1));
        let base = 0;
        for (let i = 0; i < realmIndex; i++) base += arr(realms[i]?.stages).length;
        rank = base + clamp(cultivate.xStage, 0, 99);
      } else {
        rank = cultivate.pillar * 4 + cultivate.pos;
      }
      if (rank < n(place.danger) * 2) {
        notice(ctx, '境界不足');
        return true;
      }
      set(ctx, 'place', id);
      const places = rec(v(ctx).tally);
      places.places = rec(places.places);
      rec(places.places)[id] = 1;
      log(ctx, `迁往 ${place.name}。`, '', 'story');
      advance(ctx);
      return true;
    }
  }
  return false;
}
