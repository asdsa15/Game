import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { gameView } from '../state/view.ts';
import { recalcCaps } from './cultivate.ts';
import { revealRuin } from './ruin.ts';

const LOTS = [
  {
    id: 'lot_jade',
    name: '残玉一匣',
    base: 600,
    eff: '资质 +1',
    desc: '匣中二十一枚碎玉，边缘皆有云纹，像从同一件器物上崩下来的。',
  },
  {
    id: 'lot_bone',
    name: '无名兽骨',
    base: 900,
    eff: '气血上限 +20',
    desc: '三尺长，骨上有旧伤，摸上去还是温的。',
  },
  {
    id: 'lot_map',
    name: '半卷残图',
    base: 1400,
    eff: '机缘 +1',
    desc: '只剩半幅，画的是水，水里有山。',
  },
  {
    id: 'lot_bell',
    name: '旧铜小钟',
    base: 2000,
    eff: '道心 +1',
    desc: '钟身没有铭文，摇之无声，贴上耳朵才听见一点。',
  },
  {
    id: 'lot_niming',
    name: '逆命符',
    base: 1200,
    eff: '逆命符 +1（可于创角焚符再掷）',
    desc: '方寸玉符上浮着一层逆流命纹，可在生死轮转时再换一局命途。',
  },
];
const FLOORS: Record<string, { name: string; mul: number }> = {
  low: { name: '保守', mul: 0.9 },
  mid: { name: '常价', mul: 1.2 },
  high: { name: '高价', mul: 1.6 },
};
function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
function rows(ctx: CmdCtx, key: string): Record<string, unknown>[] {
  return Array.isArray(ctx.c[key]) ? (ctx.c[key] as Record<string, unknown>[]) : [];
}
function qualityMul(ctx: CmdCtx, id: string): number {
  return num(rows(ctx, 'QUALITY').find((row) => row.id === id)?.mul, 1);
}
function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'trade' });
}
function requireOpen(ctx: CmdCtx): Record<string, unknown> {
  const view = gameView(ctx.s);
  if (ctx.s.meta.year % 3 !== 0)
    throw new CoreError('COMMAND_PRECONDITION', '拍卖会三年一开，尚未到场');
  if (num(view.aucYear) === ctx.s.meta.year)
    throw new CoreError('COMMAND_PRECONDITION', '本场已经散场');
  return view;
}
export interface AuctionCandidate {
  kind: string;
  id: string;
  q: string;
  n: number;
  name: string;
  base: number;
}
export function auctionCandidatesFrom(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): AuctionCandidate[] {
  const ctx = { c: content } as CmdCtx;
  const out: AuctionCandidate[] = [];
  const seen = new Set<string>();
  const push = (kind: string, id: string, base: number, name: string, count: number): void => {
    if (!id || base < 100 || count < 1 || seen.has(kind + id)) return;
    seen.add(kind + id);
    const crafted = arr(rec(view.craftedQ)[id])
      .map(rec)
      .filter((row) => num(row.n) > 0);
    const qualities = crafted.length ? crafted : [{ q: 'zhong', n: count }];
    for (const row of qualities)
      out.push({ kind, id, q: String(row.q), n: num(row.n), name, base });
  };
  for (const [id, count] of Object.entries(rec(view.bag))) {
    const row = rows(ctx, 'PILL_EXT').find((item) => item.id === id);
    if (row) push('dan', id, num(row.price), String(row.name ?? id), num(count));
  }
  for (const [id, count] of Object.entries(rec(view.talismans))) {
    const row = rows(ctx, 'TALISMANS').find((item) => item.id === id);
    if (row) push('tal', id, num(row.price), String(row.name ?? id), num(count));
  }
  for (const id of arr(view.arts).map(String)) {
    const row = rows(ctx, 'ARTIFACT_EXT').find((item) => item.id === id);
    if (row)
      push(
        'art',
        id,
        num(row.price),
        String(row.name ?? id),
        arr(view.arts).filter((item) => item === id).length,
      );
  }
  return out.sort((a, b) => b.base - a.base).slice(0, 8);
}
export function auctionCandidates(ctx: CmdCtx): AuctionCandidate[] {
  return auctionCandidatesFrom(gameView(ctx.s), ctx.c);
}
export function auctionInfoView(
  view: Record<string, unknown>,
  year: number,
  content: Readonly<Record<string, unknown>>,
) {
  const open = year % 3 === 0;
  const used = num(view.aucYear) === year;
  const lot = LOTS.find((item) => item.id === view.aucLot) ?? LOTS[0]!;
  return {
    open,
    used,
    nextYear: year + (3 - (year % 3)),
    floor: FLOORS[String(view.aucFloor ?? 'mid')] ?? FLOORS.mid!,
    consigned: arr(view.aucSell).map(rec),
    candidates: auctionCandidatesFrom(view, content),
    lot,
    won: view.aucLotWon ?? null,
  };
}
export function auctionInfo(ctx: CmdCtx) {
  return auctionInfoView(gameView(ctx.s), ctx.s.meta.year, ctx.c);
}
export function openAuction(ctx: CmdCtx): void {
  const view = requireOpen(ctx);
  if (!view.aucLot) view.aucLot = LOTS[Math.floor(ctx.rng.next() * LOTS.length)]!.id;
}
export function setAuctionFloor(ctx: CmdCtx, key: string): void {
  requireOpen(ctx);
  if (!FLOORS[key]) throw new CoreError('COMMAND_PRECONDITION', '无此底价档');
  gameView(ctx.s).aucFloor = key;
}
export function addAuctionItem(ctx: CmdCtx, kind: string, id: string, q: string): void {
  const view = requireOpen(ctx);
  const list = arr(view.aucSell).map(rec);
  if (list.length >= 3) throw new CoreError('COMMAND_PRECONDITION', '最多寄存三件');
  const candidate = auctionCandidates(ctx).find(
    (item) => item.kind === kind && item.id === id && item.q === q,
  );
  if (!candidate) throw new CoreError('COMMAND_PRECONDITION', '这件东西已全部寄存或不可上拍');
  const left = list
    .filter((item) => item.kind === kind && item.id === id && item.q === q)
    .reduce((sum, item) => sum + num(item.n), 0);
  if (left >= candidate.n) throw new CoreError('COMMAND_PRECONDITION', '这个品相已全部寄存');
  list.push({ ...candidate, n: 1, qMul: qualityMul(ctx, q) });
  view.aucSell = list;
}
export function removeAuctionItem(ctx: CmdCtx, index: number): void {
  const view = requireOpen(ctx),
    list = arr(view.aucSell).map(rec);
  if (!Number.isInteger(index) || index < 0 || index >= list.length)
    throw new CoreError('COMMAND_PRECONDITION', '寄存项不存在');
  list.splice(index, 1);
  view.aucSell = list;
}
function consumeItem(ctx: CmdCtx, item: Record<string, unknown>): void {
  const view = gameView(ctx.s),
    kind = String(item.kind),
    id = String(item.id);
  if (kind === 'dan') {
    const bag = rec(view.bag);
    bag[id] = Math.max(0, num(bag[id]) - 1);
    view.bag = bag;
  } else if (kind === 'tal') {
    const bag = rec(view.talismans);
    bag[id] = Math.max(0, num(bag[id]) - 1);
    view.talismans = bag;
  } else {
    const arts = arr(view.arts);
    const at = arts.indexOf(id);
    if (at >= 0) arts.splice(at, 1);
    view.arts = arts;
    const equipped = rec(view.equipped);
    for (const key of Object.keys(equipped)) if (equipped[key] === id) delete equipped[key];
    view.equipped = equipped;
  }
  const crafted = arr(rec(view.craftedQ)[id]).map(rec);
  const quality = crafted.find((row) => row.q === item.q && num(row.n) > 0);
  if (quality) quality.n = num(quality.n) - 1;
  view.craftedQ = { ...rec(view.craftedQ), [id]: crafted };
}
export function startAuction(ctx: CmdCtx): void {
  const view = requireOpen(ctx),
    list = arr(view.aucSell).map(rec),
    floorMul = num(view.aucFloor === 'low' ? 0.9 : view.aucFloor === 'high' ? 1.6 : 1.2);
  const heat = clamp(1.6 - (0.35 * (floorMul - 0.9)) / 0.7, 0.45, 1.6);
  for (const item of list) {
    let best = 0,
      bidders = 0;
    for (let i = 0; i < 3; i += 1)
      if (ctx.rng.next() < 0.62 * heat) {
        bidders += 1;
        best = Math.max(best, num(item.base) * num(item.qMul, 1) * (0.95 + ctx.rng.next() * 0.95));
      }
    const floor = num(item.base) * num(item.qMul, 1) * floorMul;
    if (!bidders || best < floor) {
      log(ctx, `「${String(item.name)}」${bidders ? '未到底价' : '无人举牌'}，原物退回。`);
      continue;
    }
    consumeItem(ctx, item);
    const price = Math.max(1, Math.round(best * 0.9));
    view.stones = num(view.stones) + price;
    const ledger = rec(view.ledger),
      income = arr(ledger.income);
    income.push({ label: `拍卖·${String(item.name)}`, amount: price });
    ledger.income = income;
    view.ledger = ledger;
    const tally = rec(view.tally);
    tally.auctionWin = num(tally.auctionWin) + 1;
    view.tally = tally;
    log(ctx, `「${String(item.name)}」成交，得灵石 ${price}。`, 'good');
  }
  view.aucSell = [];
  view.aucYear = ctx.s.meta.year;
}
export function bidAuction(ctx: CmdCtx, bid: number): void {
  const view = requireOpen(ctx);
  const lot = LOTS.find((item) => item.id === view.aucLot);
  if (!lot) throw new CoreError('COMMAND_PRECONDITION', '本场拍品已结算');
  if (!Number.isFinite(bid) || bid <= 0 || num(view.stones) < bid)
    throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  const rival = lot.base * (1 + ctx.rng.next() * 0.6);
  if (bid >= rival) {
    view.stones = num(view.stones) - bid;
    const ledger = rec(view.ledger),
      expense = arr(ledger.expense);
    expense.push({ label: `拍得${lot.name}`, amount: bid });
    ledger.expense = expense;
    view.ledger = ledger;
    const stats = rec(view.stats);
    if (lot.id === 'lot_jade') stats.qualify = Math.min(20, num(stats.qualify, 8) + 1);
    if (lot.id === 'lot_bone') {
      view.hpFlatBonus = num(view.hpFlatBonus) + 20;
      recalcCaps(ctx, true);
      view.hp = Math.min(num(view.hpMax), num(view.hp) + 20);
    }
    if (lot.id === 'lot_map') {
      stats.fate = Math.min(20, num(stats.fate, 8) + 1);
      revealRuin(view);
    }
    if (lot.id === 'lot_bell') stats.heart = Math.min(20, num(stats.heart, 8) + 1);
    if (lot.id === 'lot_niming') {
      const bagMat = rec(view.bagMat);
      bagMat.nimingFu = num(bagMat.nimingFu) + 1;
      view.bagMat = bagMat;
    }
    view.stats = stats;
    view.aucLotWon = lot.name;
    log(ctx, `拍得「${lot.name}」，${lot.eff}。`, 'good');
  } else log(ctx, `「${lot.name}」被旁人叫走，你的号牌没再举。`);
  view.aucLot = null;
  view.aucYear = ctx.s.meta.year;
}
