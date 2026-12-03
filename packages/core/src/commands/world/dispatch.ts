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

import { dispatchCreatures } from './dispatch-creatures.ts';
import { dispatchEconomy } from './dispatch-economy.ts';
import { dispatchSocial } from './dispatch-social.ts';
import { dispatchFate } from './dispatch-fate.ts';
import { dispatchExplore } from './dispatch-explore.ts';
import { dispatchMisc } from './dispatch-misc.ts';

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
  if (dispatchCreatures(ctx, name, values)) return;
  if (dispatchEconomy(ctx, name, values)) return;
  if (dispatchSocial(ctx, name, values)) return;
  if (dispatchFate(ctx, name, values)) return;
  if (dispatchExplore(ctx, name, values)) return;
  if (dispatchMisc(ctx, name, values)) return;
};


