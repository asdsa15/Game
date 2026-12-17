// 世界动作分发·creatures 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import {
  cmdBeastClass,
  cmdBeastEvol,
  cmdBeastExplore,
  cmdBeastFeed,
  cmdBeastFormation,
  cmdBeastGroom,
  cmdBeastOfficer,
  cmdBeastTrain,
  cmdBeastWar,
  cmdFeedBatch,
} from './companions.ts';
import {
  cmdEquipSpirit,
  cmdFeed,
  cmdNatalBind,
  cmdRefineSpirit,
  cmdUnequipSpirit,
  feedSpiritBatch,
} from './spirits.ts';
import { spiritDefinition } from '../../rules/spirits.ts';
import {
  setBeastBranch,
  setBeastStance,
  setSupportBeast,
  type BeastStance,
} from '../../rules/beast-orders.ts';
import { notice } from '../../rules/world.ts';
import { arg, integer, emitBatchNotice } from './handlers.ts';

export function dispatchCreatures(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_beastfeed':
      cmdBeastFeed(ctx);
      return true;
    case 'do_feed_batch': {
      const ids = values.map(String);
      const result = ids.some((id) => spiritDefinition(ctx, id))
        ? feedSpiritBatch(ctx, ids)
        : cmdFeedBatch(ctx, { ids });
      emitBatchNotice(ctx, '批量喂养', result);
      return true;
    }
    case 'do_spirit_feed_batch':
      emitBatchNotice(ctx, '灵虫批量喂养', feedSpiritBatch(ctx, values.map(String)));
      return true;
    case 'do_feed':
      cmdFeed(ctx, { id: arg(values), n: integer(values, 1, 1) });
      return true;
    case 'do_refine_spirit':
      cmdRefineSpirit(ctx, { id: arg(values) });
      return true;
    case 'do_equip_spirit':
      cmdEquipSpirit(ctx, { id: arg(values) });
      return true;
    case 'do_unequip_spirit':
      cmdUnequipSpirit(ctx, { id: arg(values) });
      return true;
    case 'do_natal_bind':
      cmdNatalBind(ctx, { id: arg(values) });
      return true;
    case 'do_beasttrain':
      cmdBeastTrain(ctx);
      return true;
    case 'do_beastwar':
      cmdBeastWar(ctx, { index: Number(values[0] ?? 0) });
      return true;
    case 'do_beastclass':
      cmdBeastClass(ctx, { cls: arg(values) });
      return true;
    case 'do_beastofficer':
      cmdBeastOfficer(ctx);
      return true;
    case 'do_beastexplore':
      cmdBeastExplore(ctx);
      return true;
    case 'do_beastgroom':
      cmdBeastGroom(ctx);
      return true;
    case 'do_beastevo':
      cmdBeastEvol(ctx);
      return true;
    case 'do_beastformation':
      cmdBeastFormation(ctx, { id: arg(values) });
      return true;
    case 'do_beast_stance': {
      const raw = String(values[0] ?? 'assist');
      const stance: BeastStance = raw === 'guard' || raw === 'standby' ? raw : 'assist';
      const res = setBeastStance(ctx, stance);
      if (!res.ok && res.reason) notice(ctx, res.reason);
      return true;
    }
    case 'do_beast_branch': {
      const res = setBeastBranch(ctx, arg(values));
      if (!res.ok && res.reason) notice(ctx, res.reason);
      return true;
    }
    case 'do_beast_support': {
      const res = setSupportBeast(ctx, Number(values[0] ?? -1));
      if (!res.ok && res.reason) notice(ctx, res.reason);
      return true;
    }
  }
  return false;
}
