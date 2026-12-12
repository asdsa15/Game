import type { CmdCtx } from '../engine/ctx.ts';
import { arr, clamp, log, n, rec, set, table, v, vn } from './base.ts';
import { shenxingMortal } from './shenxing.ts';

/** SECT_GROWTH 按 kind 取行（faction/hall/building/tier/tournament）。 */
export function sectGrowth(ctx: CmdCtx, kind: string): Record<string, unknown>[] {
  const rows = table<Record<string, unknown>[]>(ctx, 'SECT_GROWTH');
  return Array.isArray(rows) ? rows.filter((row) => row.kind === kind) : [];
}

export function sectRankRows(ctx: CmdCtx): Record<string, unknown>[] {
  const sect = rec(table<Record<string, unknown>>(ctx, 'SECT'));
  return arr(sect.ranks).map(rec);
}

export interface SectPerks {
  temperDiscount: number;
  feedDiscount: number;
  pillMonth: number;
  prestigeMonth: number;
  favorBonus: number;
}

const NO_PERKS: SectPerks = {
  temperDiscount: 0,
  feedDiscount: 0,
  pillMonth: 0,
  prestigeMonth: 0,
  favorBonus: 0,
};

/** 殿堂 perk + 建筑等级加成；未入宗返回零值。 */
export function sectPerks(ctx: CmdCtx): SectPerks {
  if (!v(ctx).sect || typeof v(ctx).sect !== 'object') return { ...NO_PERKS };
  const sect = rec(v(ctx).sect);
  if (!n(sect.sworn) && n(sect.rank) <= 0) return { ...NO_PERKS };
  const halls = sectGrowth(ctx, 'hall');
  const hall = halls[clamp(Math.trunc(n(sect.hall)), 0, Math.max(0, halls.length - 1))] ?? {};
  const buildings = rec(sect.buildings);
  const levelOf = (id: string): number => clamp(Math.trunc(n(buildings[id])), 0, 3);
  const buildingDiscount = (id: string): number => {
    const level = levelOf(id);
    return level ? 0.2 + 0.1 * (level - 1) : 0;
  };
  return {
    temperDiscount: Math.max(n(hall.temperDiscount), buildingDiscount('forge')),
    feedDiscount: Math.max(n(hall.feedDiscount), buildingDiscount('beast')),
    pillMonth: n(hall.pillMonth) + levelOf('alchemy'),
    prestigeMonth: levelOf('arena'),
    favorBonus: n(hall.favorBonus),
  };
}

/** 上供/月俸/派系月事/殿堂建筑月产出，全部入账不静默加数。 */
export function settleSectMonth(ctx: CmdCtx): void {
  if (!v(ctx).sect || typeof v(ctx).sect !== 'object') return;
  const sect = rec(v(ctx).sect);
  const rank = sectRankRows(ctx)[clamp(Math.trunc(n(sect.rank)), 0, 99)] ?? {};
  const factionRow =
    sectGrowth(ctx, 'faction').find((row) => row.id === String(sect.faction ?? '')) ?? {};
  const perks = sectPerks(ctx);
  const mortal = shenxingMortal(ctx);
  const pay = Math.round((n(rank.pay) + n(factionRow.pay)) * mortal.sect);
  const due = n(rank.due);
  if (pay > 0) {
    set(ctx, 'stones', vn(ctx, 'stones') + pay);
    ledger(ctx, 'in', '宗门月俸', pay);
  }
  if (due > 0) {
    if (vn(ctx, 'stones') >= due) {
      set(ctx, 'stones', vn(ctx, 'stones') - due);
      ledger(ctx, 'out', '宗门上供', due);
    } else {
      set(ctx, 'sectArrears', vn(ctx, 'sectArrears') + 1);
      log(ctx, `上供 ${due} 石凑不齐，记了一笔欠。`, 'danger', 'npc');
    }
  }
  if (factionRow.id) {
    const prestige = n(sect.prestige) + n(factionRow.prestige);
    const contrib = n(sect.contrib) + n(factionRow.contrib);
    set(ctx, 'sect', { ...sect, prestige, contrib });
    if (String(factionRow.monthlyEvent ?? '').trim())
      log(ctx, String(factionRow.monthlyEvent), '', 'npc');
  }
  if (perks.pillMonth > 0) {
    const bag = rec(v(ctx).bag);
    bag.pillHp = n(bag.pillHp) + perks.pillMonth;
    set(ctx, 'bag', bag);
    log(ctx, `丹房出炉，丹药 +${perks.pillMonth}。`, 'good', 'npc');
  }
  if (perks.prestigeMonth > 0) {
    const current = rec(v(ctx).sect);
    set(ctx, 'sect', { ...current, prestige: n(current.prestige) + perks.prestigeMonth });
    log(ctx, `演武场开擂，声望 +${perks.prestigeMonth}。`, 'good', 'npc');
  }
  const latest = rec(v(ctx).sect);
  if (latest.duty !== undefined) {
    delete latest.duty;
    set(ctx, 'sect', latest);
  }
}

function ledger(ctx: CmdCtx, kind: 'in' | 'out', label: string, amount: number): void {
  const book = rec(v(ctx).ledger);
  const key = kind === 'in' ? 'income' : 'expense';
  const rows = arr(book[key]);
  rows.push({ label, amount });
  book[key] = rows;
  set(ctx, 'ledger', book);
}

/** 晋升缺项清单（供 doSect up 与面板复用）。 */
export function sectPromotionGaps(ctx: CmdCtx): string[] {
  const sect = rec(v(ctx).sect);
  const nextRank = Math.trunc(n(sect.rank)) + 1;
  const tier = sectGrowth(ctx, 'tier').find((row) => n(row.rank) === nextRank);
  if (!tier) return ['已至最高职位'];
  const gaps: string[] = [];
  const contrib = Math.trunc(n(sect.contrib));
  if (contrib < n(tier.contrib)) gaps.push(`贡献 ${n(tier.contrib) - contrib}`);
  const prestige = Math.trunc(n(sect.prestige));
  if (prestige < n(tier.prestige)) gaps.push(`声望 ${n(tier.prestige) - prestige}`);
  const tasks = Math.trunc(n(sect.tasksDone));
  if (tasks < n(tier.tasks)) gaps.push(`任务 ${n(tier.tasks) - tasks} 次`);
  if (n(tier.duty) > 0 && Math.trunc(n(sect.dutyDone)) < n(tier.duty))
    gaps.push(`差事 ${n(tier.duty) - Math.trunc(n(sect.dutyDone))} 次`);
  if (n(tier.tournament) > 0) {
    const best = arr(sect.tournaments)
      .map((item) => Math.trunc(n(rec(item).rank)))
      .filter((rank) => rank > 0)
      .reduce((min, rank) => Math.min(min, rank), 999);
    if (best > n(tier.tournament))
      gaps.push(`大比前 ${n(tier.tournament)}（现 ${best === 999 ? '未参赛' : `第 ${best}`}）`);
  }
  if (tier.faction && !String(sect.faction ?? '')) gaps.push('择一派系');
  if (n(tier.building) > 0) {
    const buildings = rec(sect.buildings);
    const highest = Object.values(buildings).reduce<number>(
      (max, level) => Math.max(max, Math.trunc(n(level))),
      0,
    );
    if (highest < n(tier.building)) gaps.push(`任一建筑 ${n(tier.building)} 级（现 ${highest}）`);
  }
  return gaps;
}
