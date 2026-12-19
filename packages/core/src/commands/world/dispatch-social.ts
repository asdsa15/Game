// 世界动作分发·social 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { arr, log, n, notice, rec, set, v } from '../../rules/world.ts';
import { cmdTitleWear } from '../../rules/titles.ts';
import { readLetter, replyLetter } from '../../rules/letters.ts';
import {
  arg,
  doSect,
  doClan,
  doNpcCall,
  doFavor,
  doHook,
  doHookPay,
  doPayDebt,
} from './handlers.ts';

export function dispatchSocial(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_title_wear':
      cmdTitleWear(ctx, arg(values));
      return true;
    case 'do_letter_read':
      readLetter(ctx, arg(values));
      return true;
    case 'do_letter_reply':
      replyLetter(ctx, arg(values), arg(values, 1));
      return true;
    case 'do_joinsect':
      doSect(ctx, values, 'join');
      return true;
    case 'do_secttask':
      doSect(ctx, values, 'task');
      return true;
    case 'do_sectup':
      doSect(ctx, values, 'up');
      return true;
    case 'do_sectfaction':
      doSect(ctx, values, 'faction');
      return true;
    case 'do_sectduty':
      doSect(ctx, values, 'duty');
      return true;
    case 'do_sectbuild':
      doSect(ctx, values, 'build');
      return true;
    case 'do_secttournament':
      doSect(ctx, values, 'tournament');
      return true;
    case 'do_sectquit':
      doSect(ctx, values, 'quit');
      return true;
    case 'do_sectdeal': {
      const id = arg(values);
      const deals: Record<string, [number, string, number]> = {
        dan: [108, 'bag', 3],
        fu: [144, 'talismans', 5],
        qi: [720, 'arts', 1],
        zhen: [480, 'disks', 1],
      };
      const deal = deals[id];
      if (!deal) return true;
      const raw = v(ctx)[deal[1]];
      const bag = rec(raw);
      const key = id === 'dan' ? 'pillHp' : 'fuHuo';
      const have = deal[1] === 'arts' || deal[1] === 'disks' ? arr(raw).length : n(bag[key]);
      if (have < deal[2]) {
        notice(ctx, '没有可交的东西');
        return true;
      }
      if (deal[1] === 'arts' || deal[1] === 'disks') set(ctx, deal[1], arr(raw).slice(deal[2]));
      else {
        bag[key] = have - deal[2];
        set(ctx, deal[1], bag);
      }
      const sect = rec(v(ctx).sect);
      sect.contrib = n(sect.contrib) + deal[0];
      set(ctx, 'sect', sect);
      log(ctx, `交上一批成品，换得贡献 +${deal[0]}。`, 'good', 'npc');
      return true;
    }
    case 'do_sectniming': {
      const sect = rec(v(ctx).sect);
      if (!v(ctx).sect) {
        notice(ctx, '尚未加入宗门');
        return true;
      }
      const niming = rec(rec(ctx.c.COMBAT_BALANCE).nimingFu);
      const cost = Math.max(1, Math.trunc(n(niming.sectContribCost, 180)));
      if (n(sect.contrib) < cost) {
        notice(ctx, `宗门贡献不足（需 ${cost}）`);
        return true;
      }
      sect.contrib = n(sect.contrib) - cost;
      set(ctx, 'sect', sect);
      const bagMat = rec(v(ctx).bagMat);
      bagMat.nimingFu = n(bagMat.nimingFu) + 1;
      set(ctx, 'bagMat', bagMat);
      log(ctx, `以 ${cost} 宗门贡献换得「逆命符」×1。`, 'good', 'npc');
      return true;
    }
    case 'do_clanfound':
      doClan(ctx, values, 'found');
      return true;
    case 'do_clanup':
      doClan(ctx, values, 'up');
      return true;
    case 'do_clanabsorb':
      doClan(ctx, values, 'absorb');
      return true;
    case 'do_clanluck':
      doClan(ctx, values, 'luck');
      return true;
    case 'do_clanproject':
      doClan(ctx, values, 'project');
      return true;
    case 'do_clancouncil':
      doClan(ctx, values, 'council');
      return true;
    case 'do_npc':
      doNpcCall(ctx, values);
      return true;
    case 'do_favor':
      doFavor(ctx);
      return true;
    case 'do_hookpay':
      doHookPay(ctx);
      return true;
    case 'do_hook':
      doHook(ctx, values);
      return true;
    case 'do_paydebt':
      doPayDebt(ctx);
      return true;
  }
  return false;
}
