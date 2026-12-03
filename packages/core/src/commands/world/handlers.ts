// 世界动作实现（从 index.ts 拆出）：处理器与纯函数，注册表在 dispatch.ts。
import type { BatchResult } from '../../rules/batch.ts';
import type { CmdCtx } from '../../engine/ctx.ts';
import { requireCultivate } from '../../state/cultivate.ts';
import { clamp, recalcCaps, table } from '../../rules/cultivate.ts';
import { fateAdd, fateMul } from '../../rules/fate.ts';
import { captureFruit } from '../../rules/fruit.ts';
import { revealRuin } from '../../rules/ruin.ts';
import { addBag, addMat, addTalisman, advance, arr, bump, encOp, hasShen, hasXian, ledger, log, n, notice, pick, rec, set, spend, stat, v, vn } from '../../rules/world.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { seasonFactors } from '../../rules/season.ts';
import { craftSpeedBonus, craftSpeedMultiplier } from '../../rules/bonus.ts';
import { batchNoticeText, batchResult } from '../../rules/batch.ts';
import { daotraceMultiplier, gainCraftDaotrace } from '../../rules/daotrace.ts';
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

export type Rows = Record<string, unknown>[];
export const rows = <T>(ctx: CmdCtx, key: string): T[] => table<T[]>(ctx, key);
export const arg = (args: unknown[], index = 0): string => String(args[index] ?? '');
export const integer = (args: unknown[], index = 0, fallback = 0): number =>
  Math.trunc(n(args[index], fallback));
export function maybeAcquireSpirit(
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

export function craftDaotong(ctx: CmdCtx, recipe: Rows[number], out: string): string | null {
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

export function itemName(ctx: CmdCtx, id: string): string {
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
export function buyPrice(ctx: CmdCtx, row: Rows[number]): number {
  let price = n(row.price);
  const fate = rec(v(ctx).fate);
  if (fate.id === 'fuxin') price += 15;
  const material = row.cat === 'mat' || row.type === 'mat';
  const season = !ctx.isolateWorld && material ? seasonFactors(ctx.s.meta).materialPrice : 1;
  const alignment = alignmentShopMultiplier(alignmentAxis(vn(ctx, 'merit'), vn(ctx, 'karma')));
  return Math.round(price * (vn(ctx, 'fame') >= 1000 ? 0.95 : 1) * season * alignment);
}
export function sellPrice(ctx: CmdCtx, base: number): number {
  return Math.max(1, Math.round(base * 0.6));
}
export function itemUnit(row: Rows[number] | undefined): string {
  return String(row?.unit ?? '').trim();
}
export function itemBundle(row: Rows[number]): number {
  return Math.max(1, Math.trunc(n(row.bundle, 1)));
}
export function unitText(row: Rows[number] | undefined): string {
  const unit = itemUnit(row);
  return unit ? `（${unit}）` : '';
}
export function learnGongfa(ctx: CmdCtx, id: string): void {
  const owned = arr(v(ctx).ownedGongfa);
  if (!owned.includes(id)) owned.push(id);
  set(ctx, 'ownedGongfa', owned);
}
export function learnSkill(ctx: CmdCtx, id: string): void {
  const known = arr(v(ctx).skillsKnown);
  if (!known.includes(id)) known.push(id);
  set(ctx, 'skillsKnown', known);
}
export function usePill(ctx: CmdCtx, row: Rows[number]): string {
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

export function doBuy(ctx: CmdCtx, args: unknown[]): void {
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
export function doSell(ctx: CmdCtx, args: unknown[], kind: string): void {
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
export function craftMaterialFailure(recipe: Rows[number], bag: Record<string, unknown>): string | null {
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
export function doSect(ctx: CmdCtx, args: unknown[], action: string): void {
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
export function doClan(ctx: CmdCtx, args: unknown[], action: string): void {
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
export function doNpc(ctx: CmdCtx, args: unknown[], action: string): void {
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
export function doTransmission(ctx: CmdCtx, args: unknown[]): void {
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
export function doVengeance(ctx: CmdCtx, args: unknown[]): void {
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
export function doNpcCall(ctx: CmdCtx, args: unknown[]): void {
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
export function doFavor(ctx: CmdCtx): void {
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
export function doHookPay(ctx: CmdCtx): void {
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
export function doPayDebt(ctx: CmdCtx): void {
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

export function doEncounter(ctx: CmdCtx, args: unknown[]): void {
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
export function doShinto(ctx: CmdCtx, args: unknown[], action: string): void {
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
export function doLife(ctx: CmdCtx, args: unknown[], action: string): void {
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

