import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, followLimit, recalcCaps, syncLifeBonus, table } from '../../rules/cultivate.ts';
import { fateAdd, fateMul } from '../../rules/fate.ts';
import { captureFruit } from '../../rules/fruit.ts';
import {
  chooseRuin,
  leaveRuin,
  revealRuin,
  searchRuin,
  startRuin,
  stepRuin,
  takeRuin,
} from '../../rules/ruin.ts';
import {
  addBag,
  addMat,
  addTalisman,
  advance,
  applyEffect,
  arr,
  bump,
  encOp,
  hasShen,
  hasXian,
  ledger,
  log,
  n,
  notice,
  pick,
  rec,
  set,
  spend,
  stat,
  v,
  vn,
} from '../../rules/world.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdStartCombat } from '../combat/index.ts';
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
import { seasonFactors } from '../../rules/season.ts';
import { craftSpeedBonus, craftSpeedMultiplier } from '../../rules/bonus.ts';
import { batchNoticeText, batchResult, type BatchResult } from '../../rules/batch.ts';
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
import {
  daotraceMultiplier,
  gainCraftDaotrace,
  setDaotraceMain,
  setDaotraceSub,
} from '../../rules/daotrace.ts';
import { recordCodexSeen, resonanceBonus } from '../../rules/codex.ts';
import { acquireSpirit, drawSpirit, spiritName } from '../../rules/spirits.ts';
import {
  alignmentAxis,
  alignmentEndingId,
  alignmentShopMultiplier,
} from '../../rules/alignment.ts';

export interface WorldActionArgs {
  name: string;
  args?: unknown[];
}

type Rows = Record<string, unknown>[];
const rows = <T>(ctx: CmdCtx, key: string): T[] => table<T[]>(ctx, key);
const arg = (args: unknown[], index = 0): string => String(args[index] ?? '');
const integer = (args: unknown[], index = 0, fallback = 0): number =>
  Math.trunc(n(args[index], fallback));
function maybeAcquireSpirit(
  ctx: CmdCtx,
  source: 'drop' | 'shop' | 'auction' | 'refine',
  chance: number,
): void {
  if (ctx.isolateWorld || ctx.rng.next() >= chance) return;
  const id = drawSpirit(ctx, source);
  if (!id) return;
  acquireSpirit(ctx, id);
  log(ctx, `灵虫「${spiritName(ctx, id)}」回应了你的机缘。`, 'good', 'story');
}

function craftDaotong(ctx: CmdCtx, recipe: Rows[number], out: string): string | null {
  if (typeof recipe.daotong === 'string' && recipe.daotong) return recipe.daotong;
  for (const key of ['PILL_EXT', 'TALISMANS', 'ARTIFACT_EXT', 'ARRAY_DISKS']) {
    const item = rows<Rows[number]>(ctx, key).find((row) => row.id === out);
    if (typeof item?.daotong === 'string' && item.daotong) return item.daotong;
    if (typeof item?.el === 'string' && item.el) {
      const groups = table<Record<string, string[]>>(ctx, 'DAOTONG');
      if (groups[item.el]) return item.el;
    }
  }
  return requireCultivate(ctx.s).daotong;
}

function itemName(ctx: CmdCtx, id: string): string {
  for (const key of [
    'SHOP',
    'PILL_EXT',
    'MATERIAL_EXT',
    'TALISMANS',
    'ARTIFACT_EXT',
    'DAOSHU',
    'GONGFA',
    'SKILLS',
  ]) {
    const found = rows<Rows[number]>(ctx, key).find((row) => row.id === id);
    if (found) return String(found.name ?? id);
  }
  return id;
}
function buyPrice(ctx: CmdCtx, row: Rows[number]): number {
  let price = n(row.price);
  const fate = rec(v(ctx).fate);
  if (fate.id === 'fuxin') price += 15;
  const material = row.cat === 'mat' || row.type === 'mat';
  const season = !ctx.isolateWorld && material ? seasonFactors(ctx.s.meta).materialPrice : 1;
  const alignment = alignmentShopMultiplier(alignmentAxis(vn(ctx, 'merit'), vn(ctx, 'karma')));
  return Math.round(price * (vn(ctx, 'fame') >= 1000 ? 0.95 : 1) * season * alignment);
}
function sellPrice(ctx: CmdCtx, base: number): number {
  return Math.max(1, Math.round(base * 0.6));
}
function itemUnit(row: Rows[number] | undefined): string {
  return String(row?.unit ?? '').trim();
}
function itemBundle(row: Rows[number]): number {
  return Math.max(1, Math.trunc(n(row.bundle, 1)));
}
function unitText(row: Rows[number] | undefined): string {
  const unit = itemUnit(row);
  return unit ? `（${unit}）` : '';
}
function learnGongfa(ctx: CmdCtx, id: string): void {
  const owned = arr(v(ctx).ownedGongfa);
  if (!owned.includes(id)) owned.push(id);
  set(ctx, 'ownedGongfa', owned);
}
function learnSkill(ctx: CmdCtx, id: string): void {
  const known = arr(v(ctx).skillsKnown);
  if (!known.includes(id)) known.push(id);
  set(ctx, 'skillsKnown', known);
}
function usePill(ctx: CmdCtx, row: Rows[number]): string {
  const type = String(row.type);
  const value = Math.round(n(row.v) * fateMul(v(ctx), 'pill'));
  let note = '';
  if (type === 'hp') {
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + value));
    note = `气血 +${value}`;
  } else if (type === 'hpPct' || type === 'hpFull') {
    const gain =
      type === 'hpFull' ? vn(ctx, 'hpMax') - vn(ctx, 'hp') : Math.round(vn(ctx, 'hpMax') * value);
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + gain));
    note = `气血 +${gain}`;
  } else if (type === 'mp') {
    set(ctx, 'mp', Math.min(vn(ctx, 'mpMax'), vn(ctx, 'mp') + value));
    note = `灵力 +${value}`;
  } else if (type === 'mpPct' || type === 'mpFull') {
    const gain =
      type === 'mpFull' ? vn(ctx, 'mpMax') - vn(ctx, 'mp') : Math.round(vn(ctx, 'mpMax') * value);
    set(ctx, 'mp', Math.min(vn(ctx, 'mpMax'), vn(ctx, 'mp') + gain));
    note = `灵力 +${gain}`;
  } else if (type === 'heart') {
    const stats = rec(v(ctx).stats);
    stats.heart = clamp(n(stats.heart) + value, 1, 20);
    set(ctx, 'stats', stats);
    note = `道心 +${value}`;
  } else if (type === 'life') {
    set(ctx, 'lifeMax', Math.max(20, vn(ctx, 'lifeMax') + value));
    note = `寿元 +${value}`;
  } else if (type === 'xiang') {
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') + value);
    note = `香火 +${value}`;
  } else if (type === 'cultXun') {
    set(ctx, 'kaiMaiXun', n(row.turns, 3));
    note = '开脉药力已入身';
  } else if (type === 'insight') {
    set(ctx, 'wuXinBuff', value);
    note = '悟心药力已蓄';
  } else if (type === 'cure') {
    set(ctx, 'hp', Math.min(vn(ctx, 'hpMax'), vn(ctx, 'hp') + Math.round(vn(ctx, 'hpMax') * 0.25)));
    note = '伤势渐愈';
  } else if (type === 'break') {
    set(ctx, 'breakBonus', n(v(ctx).breakBonus) + value);
    note = `破境之机 +${Math.round(value * 100)}%`;
  }
  return note;
}

function doBuy(ctx: CmdCtx, args: unknown[]): void {
  const id = arg(args);
  const land = rows<Rows[number]>(ctx, 'SHOP').find((row) => row.id === id && row.type === 'land');
  if (land) {
    const price = buyPrice(ctx, land);
    if (!spend(ctx, price, '灵脉契')) {
      notice(ctx, '灵石不足');
      return;
    }
    set(ctx, 'lingqiUp', integer([vn(ctx, 'lingqiUp')]) + 1);
    const level = Math.max(integer([vn(ctx, 'lingqiUp')]), integer([vn(ctx, 'lingqi')]));
    set(ctx, 'lingqi', level);
    log(
      ctx,
      `立灵脉契，洞府灵气升一档：${rows<Rows[number]>(ctx, 'LINGQI')[level]?.name}。`,
      'good',
      'trade',
    );
    return;
  }
  const row = rows<Rows[number]>(ctx, 'SHOP').find((item) => item.id === id);
  if (!row) return;
  if (row.type === 'xiang' && !hasShen(ctx)) {
    notice(ctx, '此物唯神道受用');
    return;
  }
  if (row.cat === 'art' && arr(v(ctx).arts).includes(id)) {
    notice(ctx, '已拥有此法宝');
    return;
  }
  const price = buyPrice(ctx, row);
  if (!spend(ctx, price, '购 ' + String(row.name))) {
    notice(ctx, '灵石不足');
    return;
  }
  const bundle = ctx.isolateWorld ? 1 : itemBundle(row);
  if (row.cat === 'art') {
    const arts = arr(v(ctx).arts);
    arts.push(id);
    set(ctx, 'arts', arts);
  } else if (rows<Rows[number]>(ctx, 'TALISMANS').some((item) => item.id === id))
    addTalisman(ctx, id, bundle);
  else addBag(ctx, id, bundle);
  const metadata = bundle > 1 || itemUnit(row) ? ` ×${bundle}${unitText(row)}` : '';
  log(ctx, `购得「${row.name}」${metadata}。`, 'good', 'trade');
  maybeAcquireSpirit(ctx, 'shop', 0.08);
}
function doSell(ctx: CmdCtx, args: unknown[], kind: string): void {
  const id = arg(args);
  let base = 0;
  let name = id;
  let bagKey = 'bag';
  let source: Rows[number] | undefined;
  if (kind === 'pill') {
    const row = rows<Rows[number]>(ctx, 'PILL_EXT').find((item) => item.id === id);
    if (!row) return;
    source = row;
    base = n(row.price);
    name = String(row.name);
  } else if (kind === 'tal') {
    const row = rows<Rows[number]>(ctx, 'TALISMANS').find((item) => item.id === id);
    if (!row) return;
    source = row;
    base = n(row.price);
    name = String(row.name);
    bagKey = 'talismans';
  } else if (kind === 'mat') {
    const row = rows<Rows[number]>(ctx, 'MATERIAL_EXT').find((item) => item.id === id);
    if (!row) return;
    source = row;
    base = n(row.price);
    name = String(row.name);
    bagKey = 'bagMat';
  } else {
    const row = rows<Rows[number]>(ctx, 'SHOP').find((item) => item.id === id);
    if (!row) return;
    source = row;
    base = n(row.price);
    name = String(row.name);
  }
  const bag = rec(v(ctx)[bagKey]);
  if (n(bag[id]) < 1) {
    notice(ctx, '没有');
    return;
  }
  bag[id] = n(bag[id]) - 1;
  set(ctx, bagKey, bag);
  const price =
    ctx.isolateWorld ||
    source?.buyback === undefined ||
    source.buyback === null ||
    source.buyback === ''
      ? sellPrice(ctx, base)
      : Math.max(0, Math.trunc(n(source.buyback)));
  const unit = unitText(source);
  set(ctx, 'stones', vn(ctx, 'stones') + price);
  ledger(ctx, 'in', `卖 ${name}${unit}${kind === 'mat' ? '' : '（中品）'}`, price);
  const tally = rec(v(ctx).tally);
  tally.sell = n(tally.sell) + 1;
  tally.sellMax = Math.max(n(tally.sellMax), price);
  set(ctx, 'tally', tally);
  const month = rec(v(ctx).sellMonth);
  month.market = n(month.market) + 1;
  set(ctx, 'sellMonth', month);
  if (kind !== 'mat')
    log(ctx, `在坊市摆摊卖出 ${name}${unit}（中品），得灵石 ${price}。`, 'good', 'trade');
}
function doBook(ctx: CmdCtx, args: unknown[], read: boolean): void {
  const id = arg(args);
  const book = rows<Rows[number]>(ctx, 'DAOSHU').find((row) => row.id === id);
  if (!book) return;
  const books = arr(v(ctx).books).map(String);
  if (!read) {
    if (books.includes(id)) {
      notice(ctx, '此书已在架上');
      return;
    }
    const price = n(book.price);
    if (!spend(ctx, price, '购 ' + String(book.name))) {
      notice(ctx, '灵石不足');
      return;
    }
    books.push(id);
    set(ctx, 'books', books);
    log(ctx, `购得 ${book.name}。`, 'good', 'trade');
    return;
  }
  if (!books.includes(id)) return;
  const counts = rec(v(ctx).bookRead);
  const rereads = rec(v(ctx).bookReread);
  const layers = arr(book.layers);
  const rereadLayers = arr(book.reread);
  const count = n(counts[id]);
  const reread = n(rereads[id]);
  const isReread = count >= layers.length;
  const layer = rec(isReread ? rereadLayers[reread] : layers[count]);
  if (!layer.name && !layer.text && !layer.eff) {
    notice(ctx, isReread ? '重读已尽，再读亦无新意' : '已经读尽了');
    return;
  }
  const need = rec(layer.need);
  if (need.insight && stat(ctx, 'insight') < n(need.insight)) {
    notice(ctx, `需要悟性 ${need.insight}`);
    return;
  }
  if (need.heart && stat(ctx, 'heart') < n(need.heart)) {
    notice(ctx, `需要道心 ${need.heart}`);
    return;
  }
  if (need.realm && requireCultivate(ctx.s).xRealm < n(need.realm)) {
    notice(ctx, `需要境界 ${need.realm}`);
    return;
  }
  if (isReread) rereads[id] = reread + 1;
  else counts[id] = count + 1;
  set(ctx, 'bookRead', counts);
  set(ctx, 'bookReread', rereads);
  advance(ctx);
  if (ctx.s.meta.phase !== 'play') return;
  const gain = String(layer.gain ?? '');
  const applyGain = (pattern: RegExp, key: string, attribute = false): void => {
    const match = gain.match(pattern);
    if (!match) return;
    const amount = Number(match[1]);
    if (attribute) {
      const stats = rec(v(ctx).stats);
      stats[key] = clamp(n(stats[key], 8) + amount, 1, 20);
      set(ctx, 'stats', stats);
    } else if (key === 'lifeMax') set(ctx, key, vn(ctx, key) + amount);
    else if (key === 'xiuwei') set(ctx, key, vn(ctx, key) + amount);
    else set(ctx, key, vn(ctx, key) + amount);
  };
  applyGain(/道心\s*\+\s*(\d+)/, 'heart', true);
  applyGain(/悟性\s*\+\s*(\d+)/, 'insight', true);
  applyGain(/资质\s*\+\s*(\d+)/, 'qualify', true);
  applyGain(/寿元\s*\+\s*(\d+)/, 'lifeMax');
  applyGain(/修为\s*\+\s*(\d+)/, 'xiuwei');
  if (/阅历/.test(gain)) {
    let xp = 1 + fateAdd(v(ctx), 'book');
    if (vn(ctx, 'wuXinBuff') > 0) {
      xp += vn(ctx, 'wuXinBuff');
      set(ctx, 'wuXinBuff', 0);
    }
    set(ctx, 'insightXp', vn(ctx, 'insightXp') + xp);
  }
  if (!v(ctx).bookRuinClue && count >= 1) {
    const site = revealRuin(v(ctx));
    if (site) {
      set(ctx, 'bookRuinClue', 1);
      log(
        ctx,
        `你在《${String(book.name ?? '').replace(/[《》]/g, '')}》的夹缝里读出一条路：${site.name}。`,
        'good',
        'enc',
      );
    }
  }
  if (isReread) addMat(ctx, 'zhuShu', 1);
  const fx = rec(layer.fx);
  if (n(fx.breakBonus)) set(ctx, 'breakBonus', n(v(ctx).breakBonus) + n(fx.breakBonus));
  log(
    ctx,
    `读 ${book.name}${isReread ? ` 第 ${reread + 1} 重读：` : ` 第 ${count + 1} 层：`}${gain}`,
    'good',
    'enc',
  );
}
function doGather(ctx: CmdCtx, args: unknown[]): void {
  const id = arg(args);
  const spot =
    rows<Rows[number]>(ctx, 'REGIONS').find((row) => row.id === id) ??
    rows<Rows[number]>(ctx, 'GATHER_SPOTS').find((row) => row.id === id);
  if (!spot) return;
  const want =
    arg(args, 1) === 'max' ? Math.max(1, 3 - ctx.s.meta.xun) : clamp(integer(args, 1, 1), 1, 12);
  const pool = arr(spot.drops).map(String);
  if (!pool.length) {
    notice(ctx, '此境采不到东西');
    return;
  }
  for (let i = 0; i < want; i++) {
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') break;
    const count = Math.max(
      1,
      Math.round(
        (2 + Math.floor(ctx.rng.next() * 2) + (stat(ctx, 'sense') >= 15 ? 1 : 0)) *
          (ctx.isolateWorld ? 1 : seasonFactors(ctx.s.meta).gather),
      ),
    );
    for (let j = 0; j < count; j++)
      addMat(ctx, pool[Math.floor(ctx.rng.next() * pool.length)] ?? pool[0] ?? '', 1);
    if (
      ctx.rng.next() <
        (0.1 + requireCultivate(ctx.s).xRealm * 0.05 + vn(ctx, 'lingqi') * 0.04) *
          seasonFactors(ctx.s.meta).gather &&
      pool.length > 1
    )
      addMat(ctx, pool[pool.length - 1] ?? '', 1);
    log(
      ctx,
      `进山${String(spot.name ?? id).replace(/山野|溪畔|废弃/g, '')}一趟，收获见下。`,
      '',
      'craft',
    );
    maybeAcquireSpirit(ctx, 'drop', 0.08);
  }
}
function craftMaterialFailure(recipe: Rows[number], bag: Record<string, unknown>): string | null {
  for (const [key, count] of Object.entries(rec(recipe.mats)))
    if (n(bag[key]) < n(count)) return '材料不足';
  return null;
}

function recordCraftQuality(ctx: CmdCtx, out: string, count: number, chance: number): void {
  if (chance <= 0) return;
  const quality = ctx.rng.next() < chance ? 'shang' : 'zhong';
  const crafted = rec(v(ctx).craftedQ);
  const list = arr(crafted[out]).map(rec);
  const row = list.find((item) => item.q === quality);
  if (row) row.n = n(row.n) + count;
  else list.push({ q: quality, n: count });
  crafted[out] = list;
  set(ctx, 'craftedQ', crafted);
}

/** 单次炼制只做一次完整预校验；批量与单条共用同一执行口。 */
function craftOnce(ctx: CmdCtx, id: string): string | null {
  const recipe = rows<Rows[number]>(ctx, 'RECIPES').find((row) => row.id === id);
  if (!recipe) return '丹方不存在';
  const failure = craftMaterialFailure(recipe, rec(v(ctx).bagMat));
  if (failure) return failure;
  const bag = rec(v(ctx).bagMat);
  for (const [key, count] of Object.entries(rec(recipe.mats))) bag[key] = n(bag[key]) - n(count);
  set(ctx, 'bagMat', bag);
  const kind = String(recipe.kind);
  const speed = { ...craftSpeedBonus(ctx, kind) };
  speed.pct += resonanceBonus(ctx).craft;
  const traceId = craftDaotong(ctx, recipe, String(recipe.out));
  const traceMul = traceId ? daotraceMultiplier(ctx, traceId) : 1;
  const rate = clamp(
    (n(recipe.base, 0.5) +
      n(
        rows<Rows[number]>(ctx, 'CRAFT_LEVELS')[Math.max(0, n(rec(v(ctx).craftLv)[kind], 1) - 1)]
          ?.rate,
      ) +
      (stat(
        ctx,
        String(rec(rows<Rows[number]>(ctx, 'CRAFT_ARTS').find((a) => a.id === kind)).stat),
        10,
      ) -
        10) *
        0.012) *
      craftSpeedMultiplier(ctx, kind) *
      traceMul +
      speed.flat,
    0.15,
    0.95,
  );
  const success = ctx.rng.next() < rate;
  const craft = rec(v(ctx).craft);
  const progress = Math.max(1, Math.round((success ? 8 : 3) * (1 + speed.pct) + speed.flat));
  craft[kind] = n(craft[kind]) + progress;
  set(ctx, 'craft', craft);
  if (success) {
    const out = String(recipe.out);
    const count = n(recipe.need, 1);
    if (kind === 'dan') addBag(ctx, out, count);
    else if (kind === 'fu') addTalisman(ctx, out, count);
    else if (kind === 'qi') {
      const arts = arr(v(ctx).arts);
      arts.push(out);
      set(ctx, 'arts', arts);
      recordCodexSeen(ctx, out, count);
    } else {
      const disks = arr(v(ctx).disks);
      disks.push({ id: out });
      set(ctx, 'disks', disks);
      recordCodexSeen(ctx, out, count);
    }
    if (traceId) gainCraftDaotrace(ctx, traceId);
    maybeAcquireSpirit(ctx, 'refine', 0.08);
    if (kind === 'dan' || kind === 'fu') {
      recordCraftQuality(ctx, out, count, clamp(speed.pct + speed.flat, 0, 1));
    }
    log(ctx, `制成${itemName(ctx, out)} ×${count}。`, 'good', 'craft');
  } else log(ctx, '火候失常，这一炉废了。', 'danger', 'craft');
  advance(ctx);
  return null;
}

function doCraft(ctx: CmdCtx, args: unknown[]): void {
  requirePlay(ctx);
  const id = arg(args);
  if (!rows<Rows[number]>(ctx, 'RECIPES').some((row) => row.id === id)) return;
  const failure = craftOnce(ctx, id);
  if (failure) notice(ctx, failure);
}

export interface RefineBatchArgs {
  recipeId: string;
  n: number;
}

export function cmdRefineBatch(ctx: CmdCtx, args: RefineBatchArgs): BatchResult {
  requirePlay(ctx);
  const recipeId = String(args?.recipeId ?? '');
  const rawCount = Number(args?.n ?? 0);
  const count = Math.trunc(rawCount);
  const recipe = rows<Rows[number]>(ctx, 'RECIPES').find((row) => row.id === recipeId);
  if (!recipe) return batchResult(0, [{ id: recipeId, reason: '丹方不存在' }]);
  if (!Number.isInteger(rawCount) || count < 1) {
    return batchResult(0, [{ id: recipeId, reason: '数量须为正整数' }]);
  }
  const available = { ...rec(v(ctx).bagMat) };
  let feasible = 0;
  while (feasible < count && !craftMaterialFailure(recipe, available)) {
    for (const [key, amount] of Object.entries(rec(recipe.mats)))
      available[key] = n(available[key]) - n(amount);
    feasible += 1;
  }
  let ok = 0;
  for (; ok < feasible; ok++) {
    if (ctx.s.meta.phase !== 'play') {
      return batchResult(ok, [{ id: recipeId, reason: '当前不可炼制' }]);
    }
    const failure = craftOnce(ctx, recipeId);
    if (failure) return batchResult(ok, [{ id: recipeId, reason: failure }]);
  }
  return batchResult(ok, feasible < count ? [{ id: recipeId, reason: '材料不足' }] : []);
}

function emitBatchNotice(ctx: CmdCtx, label: string, result: BatchResult): void {
  ctx.emit({
    type: 'notice',
    text: batchNoticeText(label, result),
    cls: result.fail.length ? 'danger' : 'good',
  });
}
function doSect(ctx: CmdCtx, args: unknown[], action: string): void {
  const sect = rec(v(ctx).sect);
  const data = rec(table<Record<string, unknown>>(ctx, 'SECT'));
  if (action === 'join') {
    const hall = clamp(integer(args), 0, arr(data.halls).length - 1);
    set(ctx, 'sect', {
      rank: 0,
      contrib: 0,
      hall,
      peak: null,
      joinedTurn: ctx.s.meta.turn,
      sworn: true,
    });
    set(ctx, 'fame', vn(ctx, 'fame') + 10);
    log(ctx, `入${arr(data.halls)[hall]}做记名弟子，立下玄景之誓。`, 'good', 'npc');
    return;
  }
  if (!v(ctx).sect) {
    notice(ctx, '尚未加入宗门');
    return;
  }
  if (action === 'task') {
    const list = arr(data.tasks).map(rec);
    const task = list[clamp(integer(args), 0, list.length - 1)] ?? list[0];
    if (!task) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    const gain = n(task.contrib) + Math.floor(stat(ctx, 'insight') * 1.5);
    sect.contrib = n(sect.contrib) + gain;
    set(ctx, 'sect', sect);
    set(ctx, 'stones', vn(ctx, 'stones') + Math.round(n(task.contrib) * 0.3));
    const drops: Record<string, [string, number][]> = {
      caoyao: [
        ['lanyouCao', 3],
        ['buqiCao', 2],
        ['gulingHua', 1],
      ],
      liandan: [
        ['heshenHua', 2],
        ['buqiCao', 1],
        ['gulingHua', 1],
      ],
      xunshan: [
        ['tieMu', 2],
        ['fuZhi', 3],
        ['zhuSha', 3],
      ],
      lieyao: [
        ['mudanYao', 1],
        ['huanShi', 1],
        ['longYan', 1],
      ],
      zhensou: [
        ['zhenQi', 1],
        ['jinLing', 2],
        ['starSand', 1],
      ],
    };
    for (const [id, count] of drops[String(task.id)] ?? drops.caoyao ?? []) addMat(ctx, id, count);
    log(ctx, `完成${task.name}：贡献 +${gain}。`, '', 'npc');
    if (ctx.rng.next() < n(task.risk)) {
      const damage = Math.round(vn(ctx, 'hpMax') * (0.1 + ctx.rng.next() * 0.2));
      set(ctx, 'hp', Math.max(1, vn(ctx, 'hp') - damage));
      log(ctx, `任务中受了伤，气血 −${damage}。`, 'danger', 'npc');
    }
  } else if (action === 'up') {
    const ranks = arr(data.ranks).map(rec);
    const next = ranks[n(sect.rank) + 1];
    if (!next || n(sect.contrib) < n(next.need)) {
      notice(ctx, '贡献不足');
      return;
    }
    sect.rank = n(sect.rank) + 1;
    if (n(sect.rank) >= 2 && sect.peak == null)
      sect.peak = Math.floor(ctx.rng.next() * arr(data.peaks).length);
    set(ctx, 'sect', sect);
    log(ctx, `晋升${next.name}。`, 'good', 'npc');
    advance(ctx);
  } else if (action === 'quit') {
    const betray = rec(data.betray);
    const c = requireCultivate(ctx.s);
    c.xRealm = Math.max(0, c.xRealm + n(betray.realm, -1));
    c.xStage = 0;
    c.xiuwei = 0;
    const stats = rec(v(ctx).stats);
    stats.heart = clamp(n(stats.heart) + n(betray.heart, -3), 1, 20);
    set(ctx, 'stats', stats);
    set(ctx, 'sect', null);
    set(ctx, 'enemySect', true);
    set(ctx, 'karma', vn(ctx, 'karma') + 20);
    bump(ctx, 'leftSect');
    log(ctx, '玄景破碎。一身修为如同流水一般倾泻而出。', 'danger', 'npc');
  } else if (action === 'lib') {
    const id = arg(args);
    const g = rows<Rows[number]>(ctx, 'GONGFA').find((row) => row.id === id);
    if (!g) return;
    const price =
      ({ huang: 200, xuan: 700, di: 2600, tian: 9000, xian: 30000 } as Record<string, number>)[
        String(g.tier)
      ] ?? 200;
    if (n(sect.contrib) < price) {
      notice(ctx, '贡献不足');
      return;
    }
    sect.contrib = n(sect.contrib) - price;
    set(ctx, 'sect', sect);
    learnGongfa(ctx, id);
    log(ctx, `以 ${price} 贡献换得《${g.name}》。`, 'good', 'npc');
    advance(ctx);
  }
}
function doClan(ctx: CmdCtx, args: unknown[], action: string): void {
  const clan = rec(v(ctx).clan);
  const data = rec(table<Record<string, unknown>>(ctx, 'CLAN'));
  if (action === 'found') {
    const c = requireCultivate(ctx.s);
    if (
      !hasXian(ctx) ||
      c.xRealm < n(data.foundRealm, 2) ||
      !spend(ctx, n(data.foundCost), '立族')
    ) {
      notice(ctx, '条件不足');
      return;
    }
    const pool = arr(data.rules)
      .map((row) => rec(row).id)
      .filter(Boolean) as string[];
    const rules: string[] = [];
    for (let i = 0; i < 3 && pool.length; i++)
      rules.push(String(pool.splice(Math.floor(ctx.rng.next() * pool.length), 1)[0]));
    set(ctx, 'clan', {
      name: String(v(ctx).name ?? '李').slice(0, 1),
      lv: 1,
      pop: 120,
      luck: 60,
      ident: 'di',
      rules,
      founded: ctx.s.meta.turn,
      peaks: null,
      ind: { farm: 0, work: 0, trade: 0, study: 0 },
      elder: pick(['shou', 'jin', 'li'], ctx.rng.next),
    });
    log(ctx, '立祠堂，开族府。', 'good', 'npc');
    advance(ctx);
  } else if (v(ctx).clan) {
    if (action === 'up') {
      const ranks = arr(data.hallRanks).map(rec);
      const next = ranks[n(clan.lv) + 1];
      if (!next || !spend(ctx, n(next.cost), '扩建祠堂')) {
        notice(ctx, '灵石不足');
        return;
      }
      clan.lv = n(clan.lv) + 1;
      set(ctx, 'clan', clan);
      log(ctx, `祠堂扩为${next.name}。`, 'good', 'npc');
      advance(ctx);
    } else if (action === 'absorb') {
      if (n(clan.luck) < 300) {
        notice(ctx, '族运不足');
        return;
      }
      clan.luck = n(clan.luck) - 300;
      const add = 40 + Math.floor(ctx.rng.next() * 80);
      clan.pop = n(clan.pop) + add;
      set(ctx, 'clan', clan);
      set(ctx, 'merit', vn(ctx, 'merit') + 10);
      log(ctx, `族人 +${add}。`, 'good', 'npc');
      advance(ctx);
    } else if (action === 'luck') {
      if (n(clan.luck) < 100) {
        notice(ctx, '族运不足');
        return;
      }
      clan.luck = n(clan.luck) - 100;
      set(ctx, 'clan', clan);
      if (arg(args) === 'shen') set(ctx, 'followers', vn(ctx, 'followers') + 60);
      else set(ctx, 'xiuwei', vn(ctx, 'xiuwei') + 10);
      log(ctx, '族运化作一线助力。', 'good', 'npc');
    }
  }
}
function doNpc(ctx: CmdCtx, args: unknown[], action: string): void {
  const id = arg(args);
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[id]);
  if (action === 'meet') {
    const unknown = rows<Rows[number]>(ctx, 'NPC_POOL').filter(
      (row) => !rec(npcs[String(row.id)]).met,
    );
    if (!unknown.length) {
      notice(ctx, '都见过了');
      return;
    }
    const fit = unknown.filter((row) => n(row.realm) <= requireCultivate(ctx.s).xRealm + 2);
    const chosen = pick(fit.length ? fit : unknown, ctx.rng.next);
    if (!chosen) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    npcs[String(chosen.id)] = {
      ...rec(npcs[String(chosen.id)]),
      met: true,
      fav: n(rec(npcs[String(chosen.id)]).fav),
    };
    set(ctx, 'npcs', npcs);
    log(ctx, `遇见${chosen.name}。`, '', 'npc');
  } else if (action === 'answer') {
    const person = rows<Rows[number]>(ctx, 'NPC_POOL').find((row) => row.id === id);
    const option = rec(arr(rec(person?.ask).opts)[integer(args, 1)]);
    if (!option.t) return;
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
    let delta = n(option.fav, 3);
    if (arr(v(ctx).talents).includes('peach')) delta = Math.round(delta * 1.2);
    const before = n(npc.fav);
    npc.fav = clamp(before + delta, 0, 120);
    npc.met = true;
    npcs[id] = npc;
    set(ctx, 'npcs', npcs);
    log(ctx, `${person?.name}记住了你的回答（好感 +${n(npc.fav) - before}）。`, 'good', 'npc');
  } else if (action === 'gift') {
    if (!spend(ctx, 80, '送礼')) {
      notice(ctx, '灵石不足');
      return;
    }
    const delta = 6 + Math.floor(ctx.rng.next() * 7);
    npc.fav = clamp(n(npc.fav) + delta, 0, 120);
    npc.met = true;
    npcs[id] = npc;
    set(ctx, 'npcs', npcs);
    log(ctx, `送礼（好感 +${delta}）。`, 'good', 'npc');
  }
}
function doTransmission(ctx: CmdCtx, args: unknown[]): void {
  const id = arg(args);
  const opt = arg(args, 1);
  set(ctx, 'pendingTx', null);
  const transmission = rows<Rows[number]>(ctx, 'TRANSMISSIONS').find((row) => row.id === id);
  if (!transmission) return;
  const roll = 1 + Math.floor(ctx.rng.next() * 100);
  const chance = 45 + stat(ctx, 'insight') * 2 + stat(ctx, 'heart') * 1.5;
  if (opt === 'take') {
    set(ctx, 'txScroll', vn(ctx, 'txScroll') + 1);
    const stats = rec(v(ctx).stats);
    stats.insight = clamp(n(stats.insight) + 1, 1, 20);
    set(ctx, 'stats', stats);
    log(ctx, '你拓下碑文。悟性 +1。', 'good', 'npc');
    return;
  }
  if (opt === 'sit') {
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return;
  }
  if (opt === 'refuse') {
    set(ctx, 'merit', vn(ctx, 'merit') + 20);
    log(ctx, '他没答，只是笑了笑。功德 +20。', 'good', 'npc');
    return;
  }
  if (roll <= chance + (opt === 'sit' ? 25 : opt === 'ask' ? 10 : 0)) {
    const pool = rows<Rows[number]>(ctx, 'GONGFA_EXT').filter(
      (row) => row.tier === transmission.tier && !arr(v(ctx).ownedGongfa).includes(row.id),
    );
    if (pool.length) {
      const gongfa = pick(pool, ctx.rng.next);
      if (gongfa) {
        learnGongfa(ctx, String(gongfa.id));
        log(ctx, `法诀入心——「${gongfa.name}」。`, 'good', 'npc');
      }
    } else log(ctx, '你已领会其中法诀。', '', 'npc');
  } else {
    set(ctx, 'hp', Math.max(1, vn(ctx, 'hp') - Math.round(vn(ctx, 'hpMax') * 0.2)));
    const stats = rec(v(ctx).stats);
    stats.insight = Math.max(1, n(stats.insight) - 1);
    set(ctx, 'stats', stats);
    log(ctx, '强行参悟，气机逆冲，气血二成、悟性 −1。', 'danger', 'npc');
  }
}
function doVengeance(ctx: CmdCtx, args: unknown[]): void {
  const choice = arg(args);
  const source = String(v(ctx).vengeanceSrc ?? 'person');
  if (choice === 'fight') {
    cmdStartCombat(ctx, { counter: true });
    const combat = rec(v(ctx).combat);
    const foe = rec(combat.foe);
    foe.name =
      source === 'sect'
        ? '宗门执法'
        : source === 'guowei'
          ? '夺位者'
          : String(v(ctx).enemyName ?? foe.name ?? '仇家');
    if (source === 'sect') {
      foe.power = Math.round(n(foe.power) * 1.15);
      foe.hpMax = Math.round(n(foe.hpMax) * 1.15);
      foe.hp = foe.hpMax;
    }
    if (source === 'guowei') foe.power = Math.round(n(foe.power) * 1.1);
    combat.foe = foe;
    combat.isVengeance = source;
    set(ctx, 'combat', combat);
    return;
  }
  const cost = Math.round(vn(ctx, 'stones') * 0.3);
  set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') - cost));
  ledger(ctx, 'out', '了断旧怨', cost);
  if (source === 'guowei') set(ctx, 'guoweiStab', clamp(vn(ctx, 'guoweiStab', 60) - 10, 0, 100));
  else set(ctx, 'followers', Math.round(vn(ctx, 'followers') * 0.9));
  set(ctx, 'enemy', false);
  set(ctx, 'pendingVengeance', false);
  log(ctx, `你把 ${cost} 块灵石推过去。他收了，什么也没说，走了。`, '', 'npc');
  advance(ctx);
}
function doNpcCall(ctx: CmdCtx, args: unknown[]): void {
  const call = rec(v(ctx).npcCall);
  if (!call.id) return;
  const choice = arg(args);
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[String(call.id)]);
  set(ctx, 'npcCall', null);
  if (call.kind === 'hurt') {
    if (choice === 'heal') {
      if (n(rec(v(ctx).bag).heal) > 0) {
        const bag = rec(v(ctx).bag);
        bag.heal = n(bag.heal) - 1;
        set(ctx, 'bag', bag);
      } else if (vn(ctx, 'stones') >= 300) {
        set(ctx, 'stones', vn(ctx, 'stones') - 300);
        ledger(ctx, 'out', '抓药', 300);
      } else {
        set(ctx, 'npcCall', call);
        notice(ctx, '灵石不足');
        return;
      }
      npc.fav = clamp(n(npc.fav) + 14, 0, 120);
      npc.injured = false;
      set(ctx, 'merit', vn(ctx, 'merit') + 12);
    } else {
      npc.fav = Math.max(0, n(npc.fav) - 12);
      npc.injured = true;
      set(ctx, 'karma', vn(ctx, 'karma') + 6);
    }
  } else {
    npc.fav = clamp(n(npc.fav) + (choice === 'guard' ? 18 : 2), 0, 120);
    set(ctx, 'insightXp', vn(ctx, 'insightXp') + (choice === 'guard' ? 20 : 0));
  }
  npcs[String(call.id)] = npc;
  set(ctx, 'npcs', npcs);
  log(ctx, '故人的事已了结。', '', 'npc');
}
function doFavor(ctx: CmdCtx): void {
  const pending = rec(v(ctx).favorPending);
  if (!pending.to) {
    notice(ctx, '此刻无人可援');
    return;
  }
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[String(pending.to)]);
  npc.fav = clamp(n(npc.fav) + 4, 0, 120);
  npcs[String(pending.to)] = npc;
  set(ctx, 'npcs', npcs);
  set(ctx, 'favorPending', null);
  log(ctx, '人情已还。', 'good', 'npc');
}
function doHookPay(ctx: CmdCtx): void {
  const hook = rec(v(ctx).hookPending);
  if (!hook.from) {
    notice(ctx, '没有未了之事');
    return;
  }
  const cost = Math.max(1, Math.round(vn(ctx, 'stones') * 0.1));
  if (!spend(ctx, cost, '偿还人情')) return;
  set(ctx, 'hookPending', null);
  log(ctx, `你以 ${cost} 灵石了断这段人情。`, '', 'npc');
}
function doPayDebt(ctx: CmdCtx): void {
  const debt = vn(ctx, 'debt');
  const arrears = vn(ctx, 'arrears');
  if (debt <= 0 && arrears <= 0) {
    notice(ctx, '并无亏欠');
    return;
  }
  // 每单位欠账折 60 灵石，向上取整。
  const cost = Math.max(60, Math.round((debt + arrears) * 60));
  if (!spend(ctx, cost, '还清人情')) {
    notice(ctx, '灵石不足，还得再攒些');
    return;
  }
  set(ctx, 'arrears', 0);
  set(ctx, 'debt', 0);
  log(ctx, `你散去 ${cost} 灵石，把欠下的人情一一补上。行走时腰杆直了几分。`, 'good', 'npc');
}

function doEncounter(ctx: CmdCtx, args: unknown[]): void {
  const [id, opt] = args.map(String).join(':').split(':');
  const encounter = rows<Rows[number]>(ctx, 'ENCOUNTERS').find((row) => row.id === id);
  const options = [
    ...arr(encounter?.opts).map(rec),
    ...(encounter?.bookOpt ? [rec(encounter.bookOpt)] : []),
  ];
  const option = options.find((row) => String(row.act ?? '').split(':')[2] === opt);
  if (!option) {
    notice(ctx, '此缘已了，或并无此选项');
    return;
  }
  const res = rec(option.res);
  const stoneCost = (operations: unknown[]) =>
    operations.reduce<number>((sum, op) => {
      const row = Array.isArray(op) ? op : [];
      return sum + (row[0] === 'stones' && n(row[1]) < 0 ? -n(row[1]) : 0);
    }, 0);
  const need = Math.max(stoneCost(arr(res.ok)), stoneCost(arr(res.miss)));
  const directCost =
    id === 'beast' && opt === 'heal' ? 300 : id === 'oldman' && opt === 'share' ? 20 : 0;
  const cost = Math.max(need, directCost);
  if (cost > vn(ctx, 'stones')) {
    notice(ctx, cost === 300 ? '灵石不足 300' : '灵石不足');
    return;
  }
  set(ctx, 'pendingEnc', null);
  const roll = 1 + Math.floor(ctx.rng.next() * 100);
  if (id === 'beast' && opt !== 'book') {
    if (opt === 'heal') {
      if (!spend(ctx, 300, '医治妖物')) {
        notice(ctx, '灵石不足 300');
        return;
      }
      if (roll <= 55) {
        const list = arr(v(ctx).barn);
        const caps = rows<number>(ctx, 'BEAST_BARN');
        const cap = caps[clamp(integer([vn(ctx, 'lingqi')]), 0, caps.length - 1)] ?? 1;
        if (list.length < cap) {
          list.push({ id: 'huyao', name: '狐妖', el: 'wood', bond: 10, power: 1 });
          set(ctx, 'barn', list);
          set(ctx, 'yaoshou', true);
          bump(ctx, 'beastTame');
          log(ctx, '妖物伤愈后没走，蹲在你洞口。它认你了。', 'good', 'enc');
        } else {
          set(ctx, 'merit', vn(ctx, 'merit') + 20);
          log(ctx, `它伤好了，嗅了嗅槽边的空处，转身走了——兽栏满了。功德 +20。`, 'good', 'enc');
        }
      } else {
        set(ctx, 'merit', vn(ctx, 'merit') + 20);
        log(ctx, '它伤太重，还是死了。功德 +20。', 'good', 'enc');
      }
    } else if (opt === 'kill') {
      set(ctx, 'karma', vn(ctx, 'karma') + 12);
      addMat(ctx, 'mudanYao', 1);
      log(ctx, '取了一枚妖丹，业力 +12。', 'danger', 'enc');
    } else log(ctx, '你绕过它，什么也没发生。', '', 'enc');
    advance(ctx);
    return;
  }
  if (option.res) {
    const won = res.hit == null || roll <= n(res.hit);
    const ops = arr(won ? res.ok : res.miss) as unknown[][];
    const message = String((won ? res.m : res.nm) || res.m || '事已了结。');
    for (const op of ops) encOp(ctx, op);
    const cls = won ? (arr(res.miss).length ? 'good' : '') : arr(res.miss).length ? 'danger' : '';
    log(ctx, message, cls as '' | 'good' | 'danger', 'enc');
    advance(ctx);
    return;
  }
  if (id === 'oldman') {
    if (opt === 'ask') {
      if (roll <= 40 + stat(ctx, 'fate') * 2) {
        const stats = rec(v(ctx).stats);
        stats.insight = clamp(n(stats.insight) + 2, 1, 20);
        set(ctx, 'stats', stats);
        log(ctx, '老者随口提点了两句，悟性 +2。', 'good', 'enc');
      } else {
        set(ctx, 'xiuwei', Math.max(0, vn(ctx, 'xiuwei') - 20));
        log(ctx, '他说了一堆废话，你白耗半日。', 'danger', 'enc');
      }
    } else if (opt === 'pass') log(ctx, '你绕开了他。山道安静得像没人来过。', '', 'enc');
    else {
      if (!spend(ctx, 20, '买饼')) {
        notice(ctx, '灵石不足');
        return;
      }
      if (roll <= 70) {
        set(ctx, 'stones', vn(ctx, 'stones') + 400);
        log(ctx, '老者塞给你一块旧玉，转手能当 400 灵石。', 'good', 'enc');
      } else {
        set(ctx, 'merit', vn(ctx, 'merit') + 20);
        set(ctx, 'fame', vn(ctx, 'fame') + 10);
        log(ctx, '他吃完饼，朝你点了下头，走了。功德 +20。', 'good', 'enc');
      }
    }
  } else if (id === 'market' && opt === 'watch') {
    set(ctx, 'fame', vn(ctx, 'fame') + 8);
    const stats = rec(v(ctx).stats);
    stats.insight = clamp(n(stats.insight) + 1, 1, 20);
    set(ctx, 'stats', stats);
    log(ctx, '你看了一场好戏，声望 +8，悟性 +1。', 'good', 'enc');
  } else log(ctx, '事已了结。', '', 'enc');
  advance(ctx);
}
function doShinto(ctx: CmdCtx, args: unknown[], action: string): void {
  const id = arg(args);
  if (action === 'exchange') {
    const data = rec(table<Record<string, unknown>>(ctx, 'EXCHANGE'));
    const afford = Math.floor(vn(ctx, 'xianghuo') / n(data.outPerStone, 1));
    const box = n(rec(v(ctx).miaoUp).box);
    const cap =
      n(data.outCapBase) +
      Math.floor(vn(ctx, 'followers') / n(data.outCapPer, 1)) +
      n(data.outCapBox) * box;
    const want = Math.min(
      id === 'max' ? afford : integer(args, 0, afford),
      afford,
      Math.max(0, cap - vn(ctx, 'xiangExchangeMonth')),
    );
    if (want < 1) {
      notice(ctx, '化不出');
      return;
    }
    const cost = want * n(data.outPerStone, 1);
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - cost);
    set(ctx, 'stones', vn(ctx, 'stones') + want);
    set(ctx, 'xiangExchangeMonth', vn(ctx, 'xiangExchangeMonth') + want);
    ledger(ctx, 'in', '化香火钱', want);
    log(ctx, `化香火钱 ${want} 石，香火散 ${cost}。殿里的灯暗了一寸。`, 'good', 'trade');
  } else if (action === 'gate') {
    const gate = rows<Rows[number]>(ctx, 'GATE').find((row) => row.id === id);
    if (
      !gate ||
      !hasShen(ctx) ||
      vn(ctx, 'xianghuo') < n(gate.cost) ||
      (!v(ctx).inDongtian && !v(ctx).lu)
    ) {
      notice(ctx, '条件不足');
      return;
    }
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - n(gate.cost));
    set(ctx, 'inDongtian', !v(ctx).inDongtian);
    if (v(ctx).inDongtian) bump(ctx, 'gate');
    log(
      ctx,
      v(ctx).inDongtian ? `过${gate.name}，入洞天。` : `过${gate.name}，归阳世。`,
      '',
      'story',
    );
  } else if (action === 'lu') {
    const name = decodeURIComponent(id);
    const lu = rows<Rows[number]>(ctx, 'LU').find((row) => row.name === name);
    if (!lu) return;
    set(ctx, 'lu', { rank: lu.rank, name: lu.name, eff: lu.eff });
    const history = arr(v(ctx).luHistory);
    history.push({ name: lu.name, rank: lu.rank });
    set(ctx, 'luHistory', history);
    if (lu.name === '力贯千钧') {
      set(ctx, 'hpLuMul', 1.3);
      recalcCaps(ctx, true);
    }
    if (lu.name === '重海长鲸') {
      set(ctx, 'mpLuMul', 1.5);
      recalcCaps(ctx, true);
    }
    if (lu.name === '延年长命') set(ctx, 'lifeMax', vn(ctx, 'lifeMax') + 40);
    if (lu.name === '彩彻云衢') {
      const stats = rec(v(ctx).stats);
      for (const key of Object.keys(stats)) stats[key] = clamp(n(stats[key]) + 1, 1, 20);
      set(ctx, 'stats', stats);
    }
    if (lu.name === '明霜松岭') {
      const stats = rec(v(ctx).stats);
      stats.sense = clamp(n(stats.sense) + 3, 1, 20);
      set(ctx, 'stats', stats);
    }
    log(ctx, `受箓：${lu.rank}箓·${lu.name}。`, 'good', 'misc');
    advance(ctx);
  } else if (action === 'yin') {
    const kind = id;
    const idx = integer(args, 1);
    const name = String(
      arr(table<Record<string, unknown>>(ctx, kind === 'gan' ? 'TIANJIANG' : 'DIZHA'))[idx] ?? '',
    );
    const seals = arr(v(ctx).daoyin);
    seals.push({ kind, g: kind === 'gan' ? idx : null, z: kind === 'zhi' ? idx : null, name });
    set(ctx, 'daoyin', seals);
    log(ctx, `得${kind === 'gan' ? '干' : '支'}印：${name}`, '', 'misc');
    set(ctx, 'holdEvent', false);
    advance(ctx);
  } else if (action === 'shentong') {
    const name = decodeURIComponent(id);
    const list = arr(v(ctx).shenTong).map(String);
    if (list.includes(name)) return;
    list.push(name);
    set(ctx, 'shenTong', list);
    const marked = /（([命术身目]+)）/.exec(name)?.[1] ?? '';
    const parts = [...new Set([...marked])];
    const short = name.replace(/（[^）]*）/g, '');
    const kindName = parts.length > 1 ? `${parts.join('')}双属` : `${parts[0] ?? '术'}神通`;
    const kinds = rec(v(ctx).stKind);
    kinds[name] = parts.join('') || '术';
    set(ctx, 'stKind', kinds);
    log(ctx, `得神通：${short}（${kindName}）—— 战力上升，交手时「术」里可用。`, 'good', 'cult');
    advance(ctx);
  } else if (action === 'zhenjun') {
    const flags = rec(v(ctx).flags);
    const factionEnding =
      flags.zhengjue || flags.mojue
        ? alignmentEndingId(
            alignmentAxis(vn(ctx, 'merit'), vn(ctx, 'karma')),
            vn(ctx, 'merit'),
            vn(ctx, 'karma'),
          )
        : null;
    if (!factionEnding && vn(ctx, 'merit') < 300 && ctx.rng.next() < 0.35) {
      set(ctx, 'merit', vn(ctx, 'merit') + 50);
      log(ctx, '法相未认你——神位空了一夜。功德 +50。', 'danger', 'story');
      return;
    }
    const ending = factionEnding ?? (vn(ctx, 'merit') >= 300 ? 'shizun' : 'zhenjun');
    set(ctx, 'endingId', ending);
    ctx.s.meta.phase = 'over';
    const factionText =
      ending === 'zhengjue'
        ? '正气贯霄，你以凡心立下正道果位。'
        : ending === 'mojue'
          ? '魔业大成，你以自身为薪点燃魔道。'
          : '';
    set(
      ctx,
      'deathReason',
      factionText ||
        (ending === 'shizun'
          ? '万民愿力洗净神胎。你不受封，不列真君，自成世尊。'
          : '法相归位。十二真君之中，有了你一个。'),
    );
    set(ctx, 'combat', null);
    log(
      ctx,
      factionText ||
        (ending === 'shizun' ? '功德圆满，你成了世尊。' : '法相归位，你成了第十二真君之一。'),
      'good',
      'misc',
    );
  }
}
function doLife(ctx: CmdCtx, args: unknown[], action: string): void {
  if (action === 'die') {
    if (ctx.s.meta.phase !== 'dying') return;
    const choice = arg(args);
    set(ctx, 'dying', null);
    if (choice === 'stand' && ctx.rng.next() < 0.35) {
      ctx.s.meta.phase = 'play';
      set(ctx, 'hp', 1);
      const stats = rec(v(ctx).stats);
      stats.heart = Math.max(1, n(stats.heart) - 2);
      set(ctx, 'stats', stats);
      log(ctx, '强撑得返。', 'danger', 'story');
      return;
    }
    ctx.s.meta.phase = 'over';
    set(
      ctx,
      'deathReason',
      choice === 'stand' ? '强撑不得，道消身殒。' : '你闭上眼，风把道袍吹干。',
    );
    log(ctx, String(v(ctx).deathReason), '', 'story');
  } else if (action === 'burn') {
    if (vn(ctx, 'pages') < 1) {
      notice(ctx, '没有页可烧');
      return;
    }
    set(ctx, 'reincShown', true);
    ctx.emit({ type: 'prompt', promptId: 'burn', title: '百世书 · 烧页' });
  } else if (action === 'legacy') {
    const kind = arg(args);
    if (!['treasure', 'xiuwei', 'life'].includes(kind)) {
      notice(ctx, '须选一项传承');
      return;
    }
    if (vn(ctx, 'pages') <= 0) {
      notice(ctx, '没有页可烧');
      return;
    }
    set(ctx, 'daoFruit', captureFruit(ctx));
    set(ctx, 'pages', Math.max(0, vn(ctx, 'pages') - 1));
    set(ctx, 'bloodDebt', clamp(n(v(ctx).bloodDebt) + 0.1, 0, 1));
    set(ctx, 'legacy', { kind });
    if (kind === 'treasure') set(ctx, 'stones', 400);
    log(ctx, '焚其一页。来世或有记焉', '', 'story');
  } else if (action === 'rebor') {
    if (vn(ctx, 'pages') > 0) {
      notice(ctx, '还有页可烧，先烧一页');
      return;
    }
    set(ctx, 'daoFruit', captureFruit(ctx));
    set(ctx, 'pages', 0);
    set(ctx, 'legacy', null);
    set(ctx, 'bloodDebt', clamp(n(v(ctx).bloodDebt) + 0.1, 0, 1));
    ctx.s.meta.phase = 'create';
    set(ctx, 'started', false);
    log(ctx, '赤手投生。前尘尽忘，唯余此心', '', 'story');
  }
}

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
