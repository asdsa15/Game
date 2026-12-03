// 世界动作注册表与分发（从 index.ts 拆出），处理器实现见 handlers.ts。
import type { Command } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, followLimit, recalcCaps, syncLifeBonus, table } from '../../rules/cultivate.ts';
import { fateMul } from '../../rules/fate.ts';
import { chooseRuin, leaveRuin, searchRuin, startRuin, stepRuin, takeRuin } from '../../rules/ruin.ts';
import { addBag, advance, applyEffect, arr, bump, hasShen, ledger, log, n, notice, rec, set, spend, stat, v, vn } from '../../rules/world.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdFateAdvance, cmdFatePick, cmdFateReroll } from './fate.ts';
import {
  cmdDungeonClaim,
  cmdDungeonChoose,
  cmdDungeonEnter,
  cmdDungeonRetreat,
} from './dungeon.ts';
import { cmdExplore, cmdIndustry, cmdTrustee, cmdUseArt } from './misc.ts';
import {
  addAuctionItem,
  bidAuction,
  openAuction,
  removeAuctionItem,
  setAuctionFloor,
  startAuction,
} from '../../rules/auction.ts';
import { cmdTimedFate, cmdTimedGo, cmdTimedRush, cmdTimedSkip } from './timed.ts';
import { cmdTitleWear } from '../../rules/titles.ts';
import {
  cmdBeastFeed,
  cmdBeastOfficer,
  cmdBeastTrain,
  cmdBeastWar,
  cmdBenmingAdvance,
  cmdBenmingForge,
  cmdBenmingName,
  cmdBenmingPre,
  cmdBenmingRefine,
  cmdBenmingRepair,
  cmdEquipSwap,
  cmdFeedBatch,
} from './companions.ts';
import {
  cmdDiscipleAdd,
  cmdDiscipleBetray,
  cmdDiscipleGraduate,
  cmdDiscipleSend,
  cmdDiscipleStay,
  cmdDiscipleTeach,
  cmdMasterTaken,
  cmdSchoolFound,
  cmdSchoolLecture,
  cmdSchoolMove,
  cmdSchoolRule,
} from './relations.ts';
import { cmdCaveHarvest, cmdCavePlant, cmdCavePromote, cmdCaveUpgradeFacility } from './cave.ts';
import {
  cmdEquipSpirit,
  cmdFeed,
  cmdNatalBind,
  cmdRefineSpirit,
  cmdTryRefine,
  cmdUnequipSpirit,
  feedSpiritBatch,
} from './spirits.ts';
import { spiritDefinition } from '../../rules/spirits.ts';
import { settleCaveDisaster } from '../../rules/cave.ts';
import { setDaotraceMain, setDaotraceSub } from '../../rules/daotrace.ts';
import { rows, arg, integer, maybeAcquireSpirit, learnSkill, usePill, doBuy, doSell, doBook, doGather, doCraft, cmdRefineBatch, emitBatchNotice, doSect, doClan, doNpc, doTransmission, doVengeance, doNpcCall, doFavor, doHookPay, doPayDebt, doEncounter, doShinto, doLife } from './handlers.ts';
import type { WorldActionArgs, Rows } from './handlers.ts';

export const WORLD_ACTIONS = [
  'do_buy',
  'do_sellitem',
  'do_sellmat',
  'do_selldan',
  'do_selltal',
  'do_sellch',
  'do_buybook',
  'do_readbook',
  'do_bookswap',
  'do_buyfa',
  'do_setgf',
  'do_use',
  'do_gather',
  'do_travel',
  'do_free',
  'do_rest',
  'do_upqi',
  'do_buildfac',
  'do_repair',
  'do_craftpick',
  'do_craftgo',
  'do_craftqty',
  'do_craftart',
  'do_learnart',
  'do_dart',
  'do_votc',
  'do_vots',
  'do_miaobuy',
  'do_miaosell',
  'do_miaochan',
  'do_buyxiang',
  'do_exch',
  'do_joinsect',
  'do_secttask',
  'do_sectdeal',
  'do_sectquit',
  'do_sectup',
  'do_libb',
  'do_libskill',
  'do_clanfound',
  'do_clanup',
  'do_clanabsorb',
  'do_clanluck',
  'do_dpadd',
  'do_dpstay',
  'do_dpunstay',
  'do_dpsend',
  'do_dpmaster',
  'do_dpgrad',
  'do_dpteach',
  'do_dpbetray',
  'do_schfound',
  'do_schlecture',
  'do_schrule',
  'do_schmove',
  'do_meetnp',
  'do_ask',
  'do_iaans',
  'do_ia',
  'do_npc',
  'do_favor',
  'do_hookpay',
  'do_paydebt',
  'do_tx',
  'do_veng',
  'do_enc',
  'do_fatepick',
  'do_fateadv',
  'do_faterr',
  'do_tmgo',
  'do_tmrush',
  'do_tmfate',
  'do_tmskip',
  'do_beastfeed',
  'do_feed_batch',
  'do_spirit_feed_batch',
  'do_feed',
  'do_refine_spirit',
  'do_try_refine',
  'do_equip_spirit',
  'do_unequip_spirit',
  'do_natal_bind',
  'do_cave_promote',
  'do_cave_upgrade',
  'do_plant',
  'do_harvest',
  'do_cave_disaster',
  'do_daotrace_main',
  'do_daotrace_sub',
  'do_refine_batch',
  'do_equip_swap',
  'do_title_wear',
  'do_beasttrain',
  'do_beastwar',
  'do_beastofficer',
  'do_bmforge',
  'do_bmrefine',
  'do_bmadv',
  'do_bmrepair',
  'do_bmname',
  'do_bmpre',
  'do_ruinsearch',
  'do_ruingo',
  'do_ruinstep',
  'do_ruinopt',
  'do_ruintake',
  'do_ruinleave',
  'do_dungeonenter',
  'do_dungeonchoose',
  'do_dungeonretreat',
  'do_dungeonclaim',
  'do_trustee',
  'do_useart',
  'do_xing',
  'do_ind',
  'do_aucopen',
  'do_aucfloor',
  'do_aucadd',
  'do_aucdel',
  'do_aucbid',
  'do_aucgo',
  'do_gate',
  'do_xs',
  'do_ritualDo',
  'do_qb',
  'do_anchor',
  'do_preach',
  'do_lu',
  'do_yin',
  'do_st',
  'do_zhenjun',
  'do_zifu',
  'do_gw',
  'do_die',
  'do_burn',
  'do_legacy',
  'do_rebor',
  'do_acht',
  'do_mem',
  'do_memart',
  'do_tut',
  'do_claim',
  'do_retry',
] as const;

export const cmdWorldAction: Command<WorldActionArgs> = (ctx, args) => {
  if (!args?.name) throw new CoreError('COMMAND_PRECONDITION', '世界动作缺少 name');
  const name = args.name;
  const values = args.args ?? [];
  if (name === 'do_bmpre') {
    cmdBenmingPre(ctx);
    return;
  }
  if (
    [
      'do_die',
      'do_burn',
      'do_legacy',
      'do_rebor',
      'do_acht',
      'do_mem',
      'do_memart',
      'do_tut',
    ].includes(name)
  ) {
    doLife(ctx, values, name.slice(3));
    return;
  }
  requirePlay(ctx);
  switch (name) {
    case 'do_fatepick':
      cmdFatePick(ctx, { id: arg(values) });
      return;
    case 'do_fateadv':
      cmdFateAdvance(ctx);
      return;
    case 'do_faterr':
      cmdFateReroll(ctx);
      return;
    case 'do_tmgo':
      cmdTimedGo(ctx);
      return;
    case 'do_tmrush':
      cmdTimedRush(ctx);
      return;
    case 'do_tmfate':
      cmdTimedFate(ctx);
      return;
    case 'do_tmskip':
      cmdTimedSkip(ctx);
      return;
    case 'do_beastfeed':
      cmdBeastFeed(ctx);
      return;
    case 'do_feed_batch': {
      const ids = values.map(String);
      const result = ids.some((id) => spiritDefinition(ctx, id))
        ? feedSpiritBatch(ctx, ids)
        : cmdFeedBatch(ctx, { ids });
      emitBatchNotice(ctx, '批量喂养', result);
      return;
    }
    case 'do_spirit_feed_batch':
      emitBatchNotice(ctx, '灵虫批量喂养', feedSpiritBatch(ctx, values.map(String)));
      return;
    case 'do_feed':
      cmdFeed(ctx, { id: arg(values), n: integer(values, 1, 1) });
      return;
    case 'do_refine_spirit':
      cmdRefineSpirit(ctx, { id: arg(values) });
      return;
    case 'do_try_refine':
      cmdTryRefine(ctx, { mats: (values[0] ?? {}) as Record<string, number> });
      return;
    case 'do_equip_spirit':
      cmdEquipSpirit(ctx, { id: arg(values) });
      return;
    case 'do_unequip_spirit':
      cmdUnequipSpirit(ctx, { id: arg(values) });
      return;
    case 'do_natal_bind':
      cmdNatalBind(ctx, { id: arg(values) });
      return;
    case 'do_cave_promote':
      cmdCavePromote(ctx);
      return;
    case 'do_cave_upgrade':
      cmdCaveUpgradeFacility(ctx, { id: arg(values) });
      return;
    case 'do_plant':
      cmdCavePlant(ctx, { plantId: arg(values), n: integer(values, 1, 1) });
      return;
    case 'do_harvest':
      cmdCaveHarvest(ctx);
      return;
    case 'do_cave_disaster':
      settleCaveDisaster(ctx);
      return;
    case 'do_daotrace_main':
      setDaotraceMain(ctx, arg(values));
      return;
    case 'do_daotrace_sub':
      setDaotraceSub(ctx, arg(values));
      return;
    case 'do_refine_batch':
      emitBatchNotice(
        ctx,
        '批量炼制',
        cmdRefineBatch(ctx, {
          recipeId: arg(values),
          n: Number(values[1] ?? 0),
        }),
      );
      return;
    case 'do_equip_swap':
      emitBatchNotice(
        ctx,
        '法宝换位',
        cmdEquipSwap(ctx, {
          slot: arg(values),
          id: arg(values, 1),
        }),
      );
      return;
    case 'do_title_wear':
      cmdTitleWear(ctx, arg(values));
      return;
    case 'do_beasttrain':
      cmdBeastTrain(ctx);
      return;
    case 'do_beastwar':
      cmdBeastWar(ctx, { index: Number(values[0] ?? 0) });
      return;
    case 'do_beastofficer':
      cmdBeastOfficer(ctx);
      return;
    case 'do_bmforge':
      cmdBenmingForge(ctx, {
        form: arg(values),
        el: arg(values, 1),
        name: arg(values, 2) || undefined,
      });
      return;
    case 'do_bmrefine':
      cmdBenmingRefine(ctx);
      return;
    case 'do_bmadv':
      cmdBenmingAdvance(ctx);
      return;
    case 'do_bmrepair':
      cmdBenmingRepair(ctx);
      return;
    case 'do_bmname':
      cmdBenmingName(ctx, { name: arg(values) });
      return;
    case 'do_ruinsearch':
      searchRuin(ctx);
      return;
    case 'do_ruingo':
      startRuin(ctx, arg(values));
      return;
    case 'do_ruinstep':
      stepRuin(ctx);
      return;
    case 'do_ruinopt':
      chooseRuin(ctx, arg(values), arg(values, 1));
      return;
    case 'do_ruintake':
      takeRuin(ctx, arg(values));
      return;
    case 'do_ruinleave':
      leaveRuin(ctx);
      return;
    case 'do_dungeonenter':
      cmdDungeonEnter(ctx, {
        id: arg(values),
        difficulty: arg(values, 1) === 'hard' ? 'hard' : 'normal',
      });
      return;
    case 'do_dungeonchoose':
      cmdDungeonChoose(ctx, { key: arg(values) });
      return;
    case 'do_dungeonretreat':
      cmdDungeonRetreat(ctx);
      return;
    case 'do_dungeonclaim':
      cmdDungeonClaim(ctx, { choice: values[0] ?? '' });
      return;
    case 'do_trustee':
      cmdTrustee(ctx);
      return;
    case 'do_useart':
      cmdUseArt(ctx, { id: arg(values) });
      return;
    case 'do_xing':
      cmdExplore(ctx, { where: arg(values) });
      return;
    case 'do_ind':
      cmdIndustry(ctx, { id: arg(values), direction: arg(values, 1) });
      return;
    case 'do_aucopen':
      openAuction(ctx);
      return;
    case 'do_aucfloor':
      setAuctionFloor(ctx, arg(values));
      return;
    case 'do_aucadd':
      addAuctionItem(ctx, arg(values), arg(values, 1), arg(values, 2));
      return;
    case 'do_aucdel':
      removeAuctionItem(ctx, Number(values[0]));
      return;
    case 'do_aucbid':
      bidAuction(ctx, Number(values[0]));
      return;
    case 'do_aucgo':
      startAuction(ctx);
      if (!ctx.isolateWorld) maybeAcquireSpirit(ctx, 'auction', 0.1);
      return;
    case 'do_buy':
      doBuy(ctx, values);
      return;
    case 'do_sellitem':
    case 'do_sellch':
      doSell(ctx, values, 'item');
      return;
    case 'do_sellmat':
      doSell(ctx, values, 'mat');
      return;
    case 'do_selldan':
      doSell(ctx, values, 'pill');
      return;
    case 'do_selltal':
      doSell(ctx, values, 'tal');
      return;
    case 'do_buybook':
      doBook(ctx, values, false);
      return;
    case 'do_readbook':
      doBook(ctx, values, true);
      return;
    case 'do_bookswap': {
      const bag = rec(v(ctx).bagMat);
      if (n(bag.zhuShu) < 1) {
        notice(ctx, '注疏不足');
        return;
      }
      bag.zhuShu = n(bag.zhuShu) - 1;
      set(ctx, 'bagMat', bag);
      doBook(ctx, values, true);
      return;
    }
    case 'do_buyfa': {
      const id = arg(values);
      const skill = rows<Rows[number]>(ctx, 'SKILLS').find((row) => row.id === id);
      if (!skill || arr(v(ctx).skillsKnown).includes(id)) return;
      const price = Math.round(
        n(table<Record<string, number>>(ctx, 'SKILL_PRICE')[String(skill.lvl)]) * 1.2,
      );
      if (!spend(ctx, price, '术法 ' + String(skill.name))) {
        notice(ctx, '灵石不足');
        return;
      }
      learnSkill(ctx, id);
      log(ctx, `购得术法「${skill.name}」。`, 'good', 'trade');
      return;
    }
    case 'do_setgf': {
      const id = arg(values);
      const g = rows<Rows[number]>(ctx, 'GONGFA').find((row) => row.id === id);
      if (!g || g.role === 'fa' || !arr(v(ctx).ownedGongfa).includes(id)) return;
      const c = requireCultivate(ctx.s);
      if (c.gongfa[0] !== id) bump(ctx, 'gfChanged');
      const caps = rec(table<Record<string, unknown>>(ctx, 'DAOGONG_CAP'));
      const cap = rec(caps[String(g.tier)]);
      c.gongfa[0] = id;
      c.daogong = id;
      set(ctx, 'topGongfaTier', ['huang', 'xuan', 'di', 'tian', 'xian'].indexOf(String(g.tier)));
      log(ctx, `改修《${g.name}》为道基（修炼功法）。`, '', 'cult');
      if (n(cap.cap) < c.xRealm)
        log(
          ctx,
          `此功法只供得起${cap.to}，你已在更远处——路被这篇法诀重新钉死了。`,
          'danger',
          'combat',
        );
      recalcCaps(ctx, true);
      syncLifeBonus(ctx);
      advance(ctx);
      return;
    }
    case 'do_use': {
      const id = arg(values);
      const bag = rec(v(ctx).bag);
      if (n(bag[id]) < 1) {
        notice(ctx, '没有此物');
        return;
      }
      const item = [
        ...rows<Rows[number]>(ctx, 'SHOP'),
        ...rows<Rows[number]>(ctx, 'PILL_EXT'),
      ].find((row) => row.id === id);
      if (!item || item.cat === 'mat' || item.type === 'mat') {
        notice(ctx, '无法使用');
        return;
      }
      bag[id] = n(bag[id]) - 1;
      set(ctx, 'bag', bag);
      bump(ctx, 'pillUsed');
      set(ctx, 'pillThisMonth', true);
      const note = usePill(ctx, item);
      log(ctx, `用了${item.name}：${note}。`, 'good', 'misc');
      return;
    }
    case 'do_gather':
      doGather(ctx, values);
      return;
    case 'do_travel': {
      const id = arg(values);
      const place = rows<Rows[number]>(ctx, 'REGIONS').find((row) => row.id === id);
      if (!place) return;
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
        return;
      }
      set(ctx, 'place', id);
      const places = rec(v(ctx).tally);
      places.places = rec(places.places);
      rec(places.places)[id] = 1;
      log(ctx, `迁往 ${place.name}。`, '', 'story');
      advance(ctx);
      return;
    }
    case 'do_free': {
      const text = arg(values);
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return;
      const intents = rows<Rows[number]>(ctx, 'INTENTS');
      let best: Rows[number] | null = null;
      let score = 0;
      for (const intent of intents)
        for (const key of arr(intent.keys).map(String)) {
          const at = text.indexOf(key);
          if (at >= 0) {
            const value = key.length * 10 + (at === 0 ? 6 : 0);
            if (value > score) {
              score = value;
              best = intent;
            }
          }
        }
      if (!best) {
        log(ctx, `你${text}。`, '', 'story');
        return;
      }
      const outs = arr(best.outs)
        .map(rec)
        .filter((out) => out.minT == null || requireCultivate(ctx.s).xRealm >= n(out.minT));
      const total = outs.reduce((sum, out) => sum + n(out.w, 1), 0);
      let roll = ctx.rng.next() * total;
      const chosen =
        outs.find((out) => {
          roll -= n(out.w, 1);
          return roll <= 0;
        }) ?? outs[outs.length - 1];
      if (!chosen) return;
      const notes = applyEffect(ctx, rec(chosen.eff));
      log(
        ctx,
        `${chosen.text ?? '事已了结'}${notes.length ? `（${notes.join('，')}）` : ''}`,
        String(chosen.cls ?? '') as '' | 'good' | 'danger',
        'story',
      );
      return;
    }
    case 'do_rest': {
      const count = clamp(integer(values, 0, 1), 1, 12);
      for (let i = 0; i < count; i++) {
        advance(ctx);
        if (ctx.s.meta.phase !== 'play') break;
      }
      log(
        ctx,
        `静养 ${count} 月，气血复至 ${Math.round(vn(ctx, 'hp'))}/${Math.round(vn(ctx, 'hpMax'))}。`,
        '',
        'story',
      );
      return;
    }
    case 'do_upqi': {
      const up = Math.max(integer([vn(ctx, 'lingqiUp')]), integer([vn(ctx, 'lingqi')]));
      const cost = (up + 1) * 800;
      if (up >= rows(ctx, 'LINGQI').length - 1 || !spend(ctx, cost, '灵脉升档')) {
        notice(ctx, '灵石不足');
        return;
      }
      set(ctx, 'lingqiUp', up + 1);
      set(ctx, 'lingqi', up + 1);
      log(ctx, `灵脉升至${rows<Rows[number]>(ctx, 'LINGQI')[up + 1]?.name}。`, 'good', 'trade');
      advance(ctx);
      return;
    }
    case 'do_buildfac': {
      const id = arg(values);
      if (!rows<Rows[number]>(ctx, 'CRAFT_ARTS').some((row) => row.id === id)) return;
      const cave = rec(v(ctx).cave);
      const facilities = rec(cave.facilities);
      if (facilities[id] || !spend(ctx, 800, '兴建作坊')) return;
      facilities[id] = 1;
      cave.facilities = facilities;
      set(ctx, 'cave', cave);
      log(ctx, '洞府里多了一间作坊。', 'good', 'craft');
      advance(ctx);
      return;
    }
    case 'do_repair':
      if (vn(ctx, 'xianghuo') < 300) {
        notice(ctx, '香火不足');
        return;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 300);
      set(ctx, 'templeBroken', false);
      log(ctx, '塑像重修，庙墙补齐。', 'good', 'craft');
      advance(ctx);
      return;
    case 'do_craftpick':
    case 'do_craftgo':
      doCraft(ctx, values);
      return;
    case 'do_craftqty':
    case 'do_craftart':
    case 'do_learnart': {
      const id = arg(values);
      const book = rows<Rows[number]>(ctx, 'CRAFT_BOOKS').find((row) => row.id === id);
      if (!book || !spend(ctx, n(book.price), '学艺')) {
        notice(ctx, '灵石不足');
        return;
      }
      const arts = arr(v(ctx).learnedArts);
      if (!arts.includes(book.art)) arts.push(book.art);
      set(ctx, 'learnedArts', arts);
      log(ctx, `学会${book.art}。`, 'good', 'craft');
      advance(ctx);
      return;
    }
    case 'do_dart': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'DIVINE_ARTIFACTS').find((row) => row.id === id);
      if (!item) return;
      const arts = rec(v(ctx).dArt);
      const level = n(arts[id]);
      if (level >= n(item.max)) {
        notice(ctx, '已至顶');
        return;
      }
      const price = Math.round(n(item.price) * Math.pow(1.6, level));
      if (!spend(ctx, price, '请神器')) {
        notice(ctx, '灵石不足');
        return;
      }
      arts[id] = level + 1;
      set(ctx, 'dArt', arts);
      log(ctx, `请回${item.name}（${level + 1} 级）。`, 'good', 'trade');
      return;
    }
    case 'do_votc': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'VOTIVE_ITEMS').find((row) => row.id === id);
      if (!item || vn(ctx, 'xianghuo') < n(item.xianghuo) || vn(ctx, 'stones') < n(item.stones)) {
        notice(ctx, '本钱不足');
        return;
      }
      const stock = rec(v(ctx).votive);
      for (const [key, count] of Object.entries(rec(item.mats)))
        if (n(stock[key]) < n(count)) {
          notice(ctx, '缺料');
          return;
        }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - n(item.xianghuo));
      set(ctx, 'stones', vn(ctx, 'stones') - n(item.stones));
      for (const [key, count] of Object.entries(rec(item.mats)))
        stock[key] = n(stock[key]) - n(count);
      stock[id] = n(stock[id]) + n(item.out, 1);
      set(ctx, 'votive', stock);
      set(ctx, 'votMade', vn(ctx, 'votMade') + 1);
      log(ctx, `开炉制成 ${item.name}。`, 'good', 'craft');
      return;
    }
    case 'do_vots': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'VOTIVE_ITEMS').find((row) => row.id === id);
      const stock = rec(v(ctx).votive);
      if (!item || n(stock[id]) < 1) {
        notice(ctx, '仓里没有');
        return;
      }
      stock[id] = n(stock[id]) - 1;
      set(ctx, 'votive', stock);
      set(ctx, 'stones', vn(ctx, 'stones') + n(item.price));
      ledger(ctx, 'in', '愿物', n(item.price));
      set(ctx, 'votSold', vn(ctx, 'votSold') + 1);
      set(ctx, 'fame', vn(ctx, 'fame') + 1);
      log(ctx, `香客请走${item.name}，得灵石 ${item.price}。`, 'good', 'trade');
      return;
    }
    case 'do_miaobuy': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'PILL_EXT').find((row) => row.id === id);
      if (!item || !hasShen(ctx) || !spend(ctx, Math.ceil(n(item.price) * 1.2), '香客代购')) {
        notice(ctx, '灵石不足');
        return;
      }
      addBag(ctx, id, 1);
      log(ctx, `托香客代购${item.name}。`, 'good', 'trade');
      return;
    }
    case 'do_miaosell': {
      const id = arg(values);
      const isPill = arg(values, 1) === 'pill';
      const item = rows<Rows[number]>(ctx, isPill ? 'PILL_EXT' : 'TALISMANS').find(
        (row) => row.id === id,
      );
      const bag = rec(v(ctx)[isPill ? 'bag' : 'talismans']);
      if (!item || n(bag[id]) < 1) {
        notice(ctx, '没有');
        return;
      }
      bag[id] = n(bag[id]) - 1;
      set(ctx, isPill ? 'bag' : 'talismans', bag);
      const price = Math.max(1, Math.round(n(item.price) * 0.7));
      set(ctx, 'stones', vn(ctx, 'stones') + price);
      ledger(ctx, 'in', '香客代卖', price);
      log(ctx, `${item.name}经香客出手，得灵石 ${price}。`, 'good', 'trade');
      return;
    }
    case 'do_miaochan': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'MIAO_UP').find((row) => row.id === id);
      const upgrades = rec(v(ctx).miaoUp);
      if (
        !item ||
        n(upgrades[id]) >= n(item.max) ||
        !spend(ctx, n(item.price), String(item.name))
      ) {
        notice(ctx, '灵石不足');
        return;
      }
      upgrades[id] = n(upgrades[id]) + 1;
      set(ctx, 'miaoUp', upgrades);
      log(ctx, `庙市置办「${item.name}」。`, 'good', 'trade');
      return;
    }
    case 'do_buyxiang': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'XIANG_GONG').find((row) => row.id === id);
      if (!item || !hasShen(ctx)) return;
      const gain = n(item.xiang);
      if (!spend(ctx, n(item.price), '香烛')) {
        notice(ctx, '灵石不足');
        return;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + gain);
      log(ctx, `庙市买香，香火 +${gain}。`, 'good', 'trade');
      return;
    }
    case 'do_exch':
      doShinto(ctx, values, 'exchange');
      return;
    case 'do_joinsect':
      doSect(ctx, values, 'join');
      return;
    case 'do_secttask':
      doSect(ctx, values, 'task');
      return;
    case 'do_sectup':
      doSect(ctx, values, 'up');
      return;
    case 'do_sectquit':
      doSect(ctx, values, 'quit');
      return;
    case 'do_libb':
      doSect(ctx, values, 'lib');
      return;
    case 'do_libskill': {
      const id = arg(values);
      const skill = rows<Rows[number]>(ctx, 'SKILLS').find((row) => row.id === id);
      const sect = rec(v(ctx).sect);
      const price = n(table<Record<string, number>>(ctx, 'SKILL_PRICE')[String(skill?.lvl)]);
      if (!skill || n(sect.contrib) < price || arr(v(ctx).skillsKnown).includes(id)) {
        notice(ctx, '贡献不足');
        return;
      }
      sect.contrib = n(sect.contrib) - price;
      set(ctx, 'sect', sect);
      learnSkill(ctx, id);
      log(ctx, `学得术法「${skill.name}」。`, 'good', 'npc');
      advance(ctx);
      return;
    }
    case 'do_sectdeal': {
      const id = arg(values);
      const deals: Record<string, [number, string, number]> = {
        dan: [108, 'bag', 3],
        fu: [144, 'talismans', 5],
        qi: [720, 'arts', 1],
        zhen: [480, 'disks', 1],
      };
      const deal = deals[id];
      if (!deal) return;
      const raw = v(ctx)[deal[1]];
      const bag = rec(raw);
      const key = id === 'dan' ? 'pillHp' : 'fuHuo';
      const have = deal[1] === 'arts' || deal[1] === 'disks' ? arr(raw).length : n(bag[key]);
      if (have < deal[2]) {
        notice(ctx, '没有可交的东西');
        return;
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
      return;
    }
    case 'do_clanfound':
      doClan(ctx, values, 'found');
      return;
    case 'do_clanup':
      doClan(ctx, values, 'up');
      return;
    case 'do_clanabsorb':
      doClan(ctx, values, 'absorb');
      return;
    case 'do_clanluck':
      doClan(ctx, values, 'luck');
      return;
    case 'do_dpadd':
      cmdDiscipleAdd(ctx, { id: arg(values) });
      return;
    case 'do_dpmaster':
      cmdMasterTaken(ctx, { id: arg(values) });
      return;
    case 'do_dpteach':
      cmdDiscipleTeach(ctx, { id: arg(values) });
      return;
    case 'do_dpgrad':
      cmdDiscipleGraduate(ctx, { id: arg(values) });
      return;
    case 'do_dpbetray':
      cmdDiscipleBetray(ctx, { id: arg(values) });
      return;
    case 'do_dpstay':
      cmdDiscipleStay(ctx, { id: arg(values), stay: true });
      return;
    case 'do_dpunstay':
      cmdDiscipleStay(ctx, { id: arg(values), stay: false });
      return;
    case 'do_dpsend':
      cmdDiscipleSend(ctx, { id: arg(values) });
      return;
    case 'do_schfound':
      cmdSchoolFound(ctx, { ruleId: arg(values), name: arg(values, 1) || undefined });
      return;
    case 'do_schlecture':
      cmdSchoolLecture(ctx);
      return;
    case 'do_schrule':
      cmdSchoolRule(ctx, { id: arg(values) });
      return;
    case 'do_schmove':
      cmdSchoolMove(ctx);
      return;
    case 'do_meetnp':
      doNpc(ctx, values, 'meet');
      return;
    case 'do_ask':
      return;
    case 'do_iaans':
      doNpc(ctx, values, 'answer');
      return;
    case 'do_ia':
      doNpc(ctx, values, arg(values, 1) === 'gift' ? 'gift' : 'answer');
      return;
    case 'do_enc':
      doEncounter(ctx, values);
      return;
    case 'do_gate':
      doShinto(ctx, values, 'gate');
      return;
    case 'do_lu':
      doShinto(ctx, values, 'lu');
      return;
    case 'do_yin':
      doShinto(ctx, values, 'yin');
      return;
    case 'do_st':
      doShinto(ctx, values, 'shentong');
      return;
    case 'do_zhenjun':
      doShinto(ctx, values, 'zhenjun');
      return;
    case 'do_anchor': {
      const id = arg(values);
      const item = rows<Rows[number]>(ctx, 'ANCHOR_TYPES').find((row) => row.id === id);
      if (!item || !spend(ctx, n(item.fixStones), '维护' + String(item.name))) {
        notice(ctx, '灵石不足');
        return;
      }
      const anchors = rec(v(ctx).anchors);
      anchors[id] = 1;
      set(ctx, 'anchors', anchors);
      log(ctx, `维护${item.name}，周期重计。`, 'good', 'story');
      return;
    }
    case 'do_xs': {
      if (!hasShen(ctx)) {
        notice(ctx, '显圣唯神道可用');
        return;
      }
      const level = arg(values);
      const spec = (
        {
          small: { cost: 50, chance: 0.75, followers: 20, range: 80, piety: 0.1 },
          mid: { cost: 200, chance: 0.6, followers: 120, range: 380, piety: 0.1 },
          big: { cost: 1000, chance: 0.42, followers: 600, range: 1400, piety: 0.2 },
        } as Record<
          string,
          { cost: number; chance: number; followers: number; range: number; piety: number }
        >
      )[level];
      if (!spec) {
        notice(ctx, '显圣规格无效');
        return;
      }
      const upgrades = rec(v(ctx).miaoUp);
      const arts = rec(v(ctx).dArt);
      const mirrorCut = clamp(n(arts.mirror) * 0.08, 0, 0.6);
      const baseCost = Math.round(spec.cost * (n(upgrades.ling) > 0 ? 0.8 : 1) * (1 - mirrorCut));
      const pre = rec(v(ctx).preBuff);
      const free = !!pre.freeXiansheng;
      const cost = free ? 0 : baseCost;
      if (vn(ctx, 'xianghuo') < cost) {
        notice(ctx, '香火不足');
        return;
      }
      set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - cost);
      if (free) {
        pre.freeXiansheng = false;
        set(ctx, 'preBuff', pre);
        log(ctx, '祈雨符箓化作青烟，此次显圣不耗香火。', 'good');
      }
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return;
      const cultivate = requireCultivate(ctx.s);
      const chance = clamp(
        spec.chance +
          stat(ctx, 'fate') * 0.015 +
          (arr(v(ctx).benmingQuanbing).length > 0 ? 0.05 : 0),
        0.15,
        0.95,
      );
      if (ctx.rng.next() < chance) {
        const limit = followLimit(ctx, cultivate);
        const scale = Math.max(1, limit / 3450);
        const raw = Math.round(
          (spec.followers + Math.floor(ctx.rng.next() * spec.range) + 1) *
            scale *
            (1 + n(arts.staff) * 0.2) *
            fateMul(v(ctx), 'xs'),
        );
        const before = vn(ctx, 'followers');
        const gain = Math.max(0, Math.min(limit, before + raw) - before);
        set(ctx, 'followers', before + gain);
        set(ctx, 'piety', Math.min(2, vn(ctx, 'piety') + spec.piety));
        set(ctx, 'renGong', vn(ctx, 'renGong') + 220);
        log(ctx, `显圣灵验，信众 +${gain}`, 'good');
      } else {
        set(ctx, 'piety', Math.max(0.5, vn(ctx, 'piety') - 0.2));
        set(ctx, 'renGong', vn(ctx, 'renGong') + 60);
        log(ctx, '神迹未显，虔诚 -0.2', 'danger');
      }
      return;
    }
    case 'do_ritualDo':
      advance(ctx);
      if (ctx.rng.next() < 0.12) {
        const anchors = rec(v(ctx).anchors);
        anchors.ren = Math.min(n(anchors.ren), 0.5);
        set(ctx, 'anchors', anchors);
        set(ctx, 'hp', Math.round(vn(ctx, 'hp') * 0.7));
        const stats = rec(v(ctx).stats);
        stats.heart = Math.max(1, n(stats.heart) - 1);
        set(ctx, 'stats', stats);
        log(ctx, '法事为外人所扰，立断一锚，气血 −30%，道心 −1。', 'danger', 'story');
      } else {
        const anchors = rec(v(ctx).anchors);
        anchors.yi = 1;
        set(ctx, 'anchors', anchors);
        log(ctx, '法事如期举行，仪锚复固。', 'good', 'story');
      }
      return;
    case 'do_qb': {
      const name = decodeURIComponent(arg(values));
      const list = arr(v(ctx).benmingQuanbing);
      list.push(name);
      set(ctx, 'benmingQuanbing', list);
      log(ctx, `得本命权柄：${name}`, 'good', 'story');
      advance(ctx);
      return;
    }
    case 'do_preach':
      advance(ctx);
      if (ctx.s.meta.phase !== 'play') return;
      set(ctx, 'followers', vn(ctx, 'followers') + 20);
      set(ctx, 'fame', vn(ctx, 'fame') + 2);
      log(ctx, '你讲了一篇常法，信众 +20，声望 +2。', 'good', 'story');
      return;
    case 'do_zifu': {
      const c = requireCultivate(ctx.s);
      if (c.xRealm !== 3) return;
      const gates = ['升阳关', '蒙昧关', '幻想关'];
      const gate = gates[clamp(c.xStage, 0, 2)] ?? gates[2];
      const rate = clamp(
        0.55 + stat(ctx, 'heart') * 0.02 + stat(ctx, 'insight') * 0.012 - c.xStage * 0.06,
        0.15,
        0.9,
      );
      if (ctx.rng.next() < rate) {
        c.xiuwei = 0;
        if (c.xStage >= 2) {
          c.xRealm = 4;
          c.xStage = 0;
          c.lifeMax = n(rows<Rows[number]>(ctx, 'XIAN_REALMS')[4]?.life);
          recalcCaps(ctx, true);
        } else c.xStage += 1;
        log(ctx, `渡过${gate}，晋入${c.xRealm === 4 ? '金丹' : '紫府下一关'}。`, 'good', 'story');
      } else {
        c.xiuwei =
          c.xStage >= 2 ? 0 : Math.round(n(rows<Rows[number]>(ctx, 'XIAN_REALMS')[3]?.need) * 0.5);
        log(ctx, `${gate}未渡，修为跌半。`, 'danger', 'story');
      }
      advance(ctx);
      return;
    }
    case 'do_gw': {
      const kind = arg(values);
      if (!v(ctx).guowei) {
        notice(ctx, '尚无果位可经营');
        return;
      }
      if (kind === 'fayi') {
        const stamp = ctx.s.meta.year * 12 + ctx.s.meta.month;
        const months = rec(v(ctx).gwMonth);
        if (n(months.fayi) === stamp) return;
        if (!spend(ctx, 500, '果位法仪')) return;
        months.fayi = stamp;
        set(ctx, 'gwMonth', months);
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 8, 0, 100));
        log(ctx, '你设坛行法仪，告天地此位有人主掌。果位稳固 +8。', 'good', 'combat');
      } else if (kind === 'xianxing') {
        if (hasShen(ctx)) {
          if (vn(ctx, 'xianghuo') < 300) return;
          set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - 300);
        } else {
          if (vn(ctx, 'merit') < 40) return;
          set(ctx, 'merit', vn(ctx, 'merit') - 40);
        }
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 5, 0, 100));
        log(ctx, '你显圣于一方，凡人重新记起这一位的主名。果位稳固 +5。', 'good', 'misc');
      } else {
        set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) + 3, 0, 100));
        set(ctx, 'gwRiskBoost', n(v(ctx).gwRiskBoost) + 0.1);
        log(
          ctx,
          '你向凡人布道显灵，名声越响，盯着这个位子的人越多。果位稳固 +3（此后更易被觊觎）。',
          '',
          'combat',
        );
      }
      return;
    }
    case 'do_tx':
      doTransmission(ctx, values);
      return;
    case 'do_veng':
      doVengeance(ctx, values);
      return;
    case 'do_npc':
      doNpcCall(ctx, values);
      return;
    case 'do_favor':
      doFavor(ctx);
      return;
    case 'do_hookpay':
      doHookPay(ctx);
      return;
    case 'do_paydebt':
      doPayDebt(ctx);
      return;
    case 'do_claim':
    case 'do_retry':
      ctx.emit({ type: 'notice', text: '此刻没有可处理之事' });
      return;
    default:
      break;
  }
};

