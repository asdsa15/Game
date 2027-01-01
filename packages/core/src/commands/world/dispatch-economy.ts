// 世界动作分发·economy 域（从 dispatch.ts 拆出）。
import type { CmdCtx } from '../../engine/ctx.ts';
import { table } from '../../rules/cultivate.ts';
import {
  addBag,
  advance,
  arr,
  hasShen,
  ledger,
  log,
  n,
  notice,
  rec,
  set,
  spend,
  v,
  vn,
} from '../../rules/world.ts';
import { cmdTrustee } from './misc.ts';
import { cmdBenmingRefine, cmdEquipSwap } from './companions.ts';
import { cmdTryRefine } from './spirits.ts';
import { clearDaoScar, type DaoScarClearPathId } from '../../rules/dao-scar.ts';
import { acceptSupplyOrder, abandonSupplyOrder, deliverSupplyOrder } from '../../rules/supply.ts';
import { useSupplyFavorRescue } from '../../rules/supply-favor.ts';
import { acceptEscortOrder, actEscortOrder } from '../../rules/escort-order.ts';
import {
  rows,
  optionalRows,
  arg,
  learnSkill,
  doBuy,
  doSell,
  doBook,
  doGather,
  doCraft,
  cmdRefineBatch,
  emitBatchNotice,
  salePriceRow,
  sellUnitPriceOf,
  marketSellFull,
} from './handlers.ts';
import type { Rows } from './handlers.ts';

export function dispatchEconomy(ctx: CmdCtx, name: string, values: unknown[]): boolean {
  switch (name) {
    case 'do_try_refine':
      cmdTryRefine(ctx, { mats: (values[0] ?? {}) as Record<string, number> });
      return true;
    case 'do_refine_batch':
      emitBatchNotice(
        ctx,
        '批量炼制',
        cmdRefineBatch(ctx, {
          recipeId: arg(values),
          n: Number(values[1] ?? 0),
        }),
      );
      return true;
    case 'do_equip_swap':
      emitBatchNotice(
        ctx,
        '法宝换位',
        cmdEquipSwap(ctx, {
          slot: arg(values),
          id: arg(values, 1),
        }),
      );
      return true;
    case 'do_bmrefine':
      cmdBenmingRefine(ctx);
      return true;
    case 'do_clearscar':
      clearDaoScar(ctx, arg(values) as DaoScarClearPathId);
      return true;
    case 'do_trustee':
      cmdTrustee(ctx);
      return true;
    case 'do_buy':
      doBuy(ctx, values);
      return true;
    case 'do_sellitem':
    case 'do_sellch':
      doSell(ctx, values, 'item');
      return true;
    case 'do_sellmat':
      doSell(ctx, values, 'mat');
      return true;
    case 'do_selldan':
      doSell(ctx, values, 'pill');
      return true;
    case 'do_selltal':
      doSell(ctx, values, 'tal');
      return true;
    case 'do_buybook':
      doBook(ctx, values, false);
      return true;
    case 'do_readbook':
      doBook(ctx, values, true);
      return true;
    case 'do_bookswap': {
      const bag = rec(v(ctx).bagMat);
      if (n(bag.zhuShu) < 1) {
        notice(ctx, '注疏不足');
        return true;
      }
      bag.zhuShu = n(bag.zhuShu) - 1;
      set(ctx, 'bagMat', bag);
      doBook(ctx, values, true);
      return true;
    }
    case 'do_buyfa': {
      const id = arg(values);
      const skill = rows<Rows[number]>(ctx, 'SKILLS').find((row) => row.id === id);
      if (!skill || arr(v(ctx).skillsKnown).includes(id)) return true;
      const price = Math.round(
        n(table<Record<string, number>>(ctx, 'SKILL_PRICE')[String(skill.lvl)]) * 1.2,
      );
      if (!spend(ctx, price, '术法 ' + String(skill.name))) {
        notice(ctx, '灵石不足');
        return true;
      }
      learnSkill(ctx, id);
      log(ctx, `购得术法「${skill.name}」。`, 'good', 'trade');
      return true;
    }
    case 'do_gather':
      doGather(ctx, values);
      return true;
    case 'do_supply_accept':
      acceptSupplyOrder(ctx, arg(values));
      return true;
    case 'do_supply_deliver':
      deliverSupplyOrder(ctx, arg(values), values[1] === 'favor' ? 'favor' : 'pay');
      return true;
    case 'do_supply_abandon':
      abandonSupplyOrder(ctx, arg(values));
      return true;
    case 'do_supply_favor_rescue':
      useSupplyFavorRescue(ctx, arg(values));
      return true;
    case 'do_escort_accept':
      acceptEscortOrder(ctx);
      return true;
    case 'do_escort_act':
      actEscortOrder(ctx, arg(values) as 'ward' | 'bodyguard' | 'wait');
      return true;
    case 'do_craftpick':
    case 'do_craftgo':
      doCraft(ctx, values);
      return true;
    case 'do_craftqty':
    case 'do_craftart':
    case 'do_learnart': {
      const id = arg(values);
      const book = rows<Rows[number]>(ctx, 'CRAFT_BOOKS').find((row) => row.id === id);
      if (!book || !spend(ctx, n(book.price), '学艺')) {
        notice(ctx, '灵石不足');
        return true;
      }
      const arts = arr(v(ctx).learnedArts);
      if (!arts.includes(book.art)) arts.push(book.art);
      set(ctx, 'learnedArts', arts);
      log(ctx, `学会${book.art}。`, 'good', 'craft');
      advance(ctx);
      return true;
    }
    case 'do_miaobuy': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'PILL_EXT').find((row) => row.id === id);
      if (!item || !hasShen(ctx) || !spend(ctx, Math.ceil(n(item.price) * 1.2), '香客代购')) {
        notice(ctx, '灵石不足');
        return true;
      }
      addBag(ctx, id, 1);
      log(ctx, `托香客代购${item.name}。`, 'good', 'trade');
      return true;
    }
    case 'do_miaosell': {
      if (!hasShen(ctx)) {
        notice(ctx, '此术唯神道可用');
        return true;
      }
      const id = arg(values);
      const isPill = arg(values, 1) === 'pill';
      const item = rows<Rows[number]>(ctx, isPill ? 'PILL_EXT' : 'TALISMANS').find(
        (row) => row.id === id,
      );
      const bag = rec(v(ctx)[isPill ? 'bag' : 'talismans']);
      if (!item || n(bag[id]) < 1) {
        notice(ctx, '没有');
        return true;
      }
      if (marketSellFull(ctx)) {
        notice(ctx, '坊市摊位本月已满');
        return true;
      }
      const quote = salePriceRow(
        item,
        optionalRows<Rows[number]>(ctx, 'SHOP').find((row) => row.id === id),
      );
      bag[id] = n(bag[id]) - 1;
      set(ctx, isPill ? 'bag' : 'talismans', bag);
      const price = sellUnitPriceOf(quote, { isolateWorld: ctx.isolateWorld });
      set(ctx, 'stones', vn(ctx, 'stones') + price);
      ledger(ctx, 'in', '香客代卖', price);
      const month = rec(v(ctx).sellMonth);
      month.market = n(month.market) + 1;
      set(ctx, 'sellMonth', month);
      log(ctx, `${item.name}经香客出手，得灵石 ${price}。`, 'good', 'trade');
      return true;
    }
    case 'do_buyxiang': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'XIANG_GONG').find((row) => row.id === id);
      if (!item || !hasShen(ctx)) return true;
      const gain = n(item.xiang);
      if (!spend(ctx, n(item.price), '香烛')) {
        notice(ctx, '灵石不足');
        return true;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + gain);
      log(ctx, `庙市买香，香火 +${gain}。`, 'good', 'trade');
      return true;
    }
  }
  return false;
}
