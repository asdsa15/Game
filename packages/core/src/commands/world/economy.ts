// 世界经济域：买卖/读书/采集/炼制。
import type { BatchResult } from '../../rules/batch.ts';
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp } from '../../rules/cultivate.ts';
import { fateAdd } from '../../rules/fate.ts';
import { revealRuin } from '../../rules/ruin.ts';
import {
  addBag,
  addMat,
  addTalisman,
  advance,
  arr,
  bump,
  hasShen,
  ledger,
  log,
  n,
  notice,
  rec,
  set,
  spend,
  stat,
  v,
  vn,
} from '../../rules/world.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { seasonFactors } from '../../rules/season.ts';
import { craftSpeedBonus, craftSpeedMultiplier } from '../../rules/bonus.ts';
import { batchNoticeText, batchResult } from '../../rules/batch.ts';
import { daotraceMultiplier, gainCraftDaotrace } from '../../rules/daotrace.ts';
import { recordCodexSeen, resonanceBonus } from '../../rules/codex.ts';
import {
  rows,
  optionalRows,
  arg,
  integer,
  maybeAcquireSpirit,
  craftDaotong,
  itemName,
  buyPrice,
  salePriceRow,
  sellUnitPriceOf,
  marketSellFull,
  itemUnit,
  itemBundle,
  unitText,
} from './shared.ts';
import type { Rows } from './shared.ts';

export function doBuy(ctx: CmdCtx, args: unknown[]): void {
  const id = arg(args);
  const rawQty = args.length > 1 ? Number(args[1]) : 1;
  const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.min(99, Math.trunc(rawQty)) : 1;
  const land = rows<Rows[number]>(ctx, 'SHOP').find((row) => row.id === id && row.type === 'land');
  if (land) {
    if (qty > 1) {
      notice(ctx, '此物仅可单件购入');
      return;
    }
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
  if (row.cat === 'art' && qty > 1) {
    notice(ctx, '法宝仅可单件购入');
    return;
  }
  const unitPrice = buyPrice(ctx, row);
  const totalPrice = unitPrice * qty;
  if (!spend(ctx, totalPrice, '购 ' + String(row.name))) {
    notice(ctx, qty > 1 ? `灵石不足（整单需 ${totalPrice}）` : '灵石不足');
    return;
  }
  const bundle = ctx.isolateWorld ? 1 : itemBundle(row);
  const totalCount = bundle * qty;
  if (row.cat === 'art') {
    const arts = arr(v(ctx).arts);
    arts.push(id);
    set(ctx, 'arts', arts);
  } else if (rows<Rows[number]>(ctx, 'TALISMANS').some((item) => item.id === id))
    addTalisman(ctx, id, totalCount);
  else if (row.cat === 'mat' || row.type === 'mat') addMat(ctx, id, totalCount);
  else addBag(ctx, id, totalCount);
  const metadata = totalCount > 1 || itemUnit(row) ? ` ×${totalCount}${unitText(row)}` : '';
  log(ctx, `购得「${row.name}」${metadata}。`, 'good', 'trade');
  maybeAcquireSpirit(ctx, 'shop', 0.08);
}
export function doSell(ctx: CmdCtx, args: unknown[], kind: string): void {
  const id = arg(args);
  let name = id;
  let bagKey = 'bag';
  let source: Rows[number] | undefined;
  if (kind === 'pill') {
    const row = rows<Rows[number]>(ctx, 'PILL_EXT').find((item) => item.id === id);
    if (!row) return;
    source = row;
    name = String(row.name);
  } else if (kind === 'tal') {
    const row = rows<Rows[number]>(ctx, 'TALISMANS').find((item) => item.id === id);
    if (!row) return;
    source = row;
    name = String(row.name);
    bagKey = 'talismans';
  } else if (kind === 'mat') {
    const row = rows<Rows[number]>(ctx, 'MATERIAL_EXT').find((item) => item.id === id);
    if (!row) return;
    source = row;
    name = String(row.name);
    bagKey = 'bagMat';
  } else {
    const row = rows<Rows[number]>(ctx, 'SHOP').find((item) => item.id === id);
    if (!row) return;
    source = row;
    name = String(row.name);
  }
  const bag = rec(v(ctx)[bagKey]);
  if (n(bag[id]) < 1) {
    notice(ctx, '没有');
    return;
  }
  if (marketSellFull(ctx)) {
    notice(ctx, '坊市摊位本月已满');
    return;
  }
  let quote = salePriceRow(
    source,
    optionalRows<Rows[number]>(ctx, 'SHOP').find((item) => item.id === id),
  );
  if (!quote) return;
  if (kind === 'tal' && !ctx.isolateWorld && ctx.contentDraw !== false) {
    const capped = rec(rec(ctx.c.COMBAT_BALANCE).talismanBuyback)[id];
    const current = sellUnitPriceOf(quote, { isolateWorld: ctx.isolateWorld });
    if (typeof capped === 'number' && Number.isFinite(capped) && capped > 0 && capped < current) {
      quote = { ...quote, buyback: capped };
    }
  }
  bag[id] = n(bag[id]) - 1;
  set(ctx, bagKey, bag);
  const price = sellUnitPriceOf(quote, { isolateWorld: ctx.isolateWorld });
  const unit = unitText(quote);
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
export function doBook(ctx: CmdCtx, args: unknown[], read: boolean): void {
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
export function doGather(ctx: CmdCtx, args: unknown[]): void {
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
export function craftMaterialFailure(
  recipe: Rows[number],
  bag: Record<string, unknown>,
): string | null {
  for (const [key, count] of Object.entries(rec(recipe.mats)))
    if (n(bag[key]) < n(count)) return '材料不足';
  return null;
}

export function recordCraftQuality(ctx: CmdCtx, out: string, count: number, chance: number): void {
  if (chance <= 0) return;
  const quality = ctx.rng.next() < chance ? 'shang' : 'zhong';
  const crafted = rec(v(ctx).craftedQ);
  const list = arr(crafted[out]).map(rec);
  const row = list.find((item) => item.q === quality);
  if (row) row.n = n(row.n) + count;
  else list.push({ q: quality, n: count });
  crafted[out] = list;
  set(ctx, 'craftedQ', crafted);
  bump(ctx, quality === 'shang' ? 'qShang' : 'qZhong');
}

/** 单次炼制只做一次完整预校验；批量与单条共用同一执行口。 */
export function craftOnce(ctx: CmdCtx, id: string): string | null {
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
    // 功过格“初次开炉 / 百炼”等只认成功制成；火候失常不计数。
    bump(ctx, 'craft');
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

export function doCraft(ctx: CmdCtx, args: unknown[]): void {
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

export function emitBatchNotice(ctx: CmdCtx, label: string, result: BatchResult): void {
  ctx.emit({
    type: 'notice',
    text: batchNoticeText(label, result),
    cls: result.fail.length ? 'danger' : 'good',
  });
}
