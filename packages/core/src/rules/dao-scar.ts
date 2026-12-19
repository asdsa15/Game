import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { DESTINY_SCAR_CAP, DESTINY_SCAR_RATE_COST, removeDestinyScars } from './destiny.ts';
import { advance, arr, ledger, log, n, notice, rec, set, spend, v } from './world.ts';

export type DaoScarClearPathId = 'pill' | 'clan' | 'natal';

export interface DaoScarClearPathView {
  id: DaoScarClearPathId;
  label: string;
  desc: string;
  costText: string;
  balanceText: string;
  afterText: string;
  missingText?: string;
  targetTab: 'craft' | 'expansion' | 'companion';
  targetFocus: 'clear_scar' | 'shrine' | 'natal';
  available: boolean;
  disabledReason?: string;
}

export interface DaoScarView {
  count: number;
  cap: number;
  penaltyPct: number;
  paths: DaoScarClearPathView[];
}

function hasAlchemyDiscount(view: Record<string, unknown>): boolean {
  const sect = rec(view.sect);
  const sectBuildings = rec(sect.buildings);
  const clan = rec(view.clan);
  const clanProjects = rec(clan.projects);
  return n(sectBuildings.dan) >= 1 || rec(clanProjects.danfang).done === true;
}

function hasShrineDiscount(view: Record<string, unknown>): boolean {
  const clan = rec(view.clan);
  const clanProjects = rec(clan.projects);
  return rec(clanProjects.shrine).done === true;
}

/**
 * 道伤状态与三条清除路径视图（单一真源：丹房炼清道丹 / 家族宗祠温养 / 本命器域洗练）。
 * 纯函数，不写状态、不消耗随机数。
 */
export function daoScarView(
  view: Record<string, unknown>,
  _content?: Readonly<Record<string, unknown>>,
): DaoScarView {
  const scars = arr(view.breakScars);
  const count = scars.length;
  const effective = Math.min(count, DESTINY_SCAR_CAP);
  const penaltyPct = Math.round(effective * DESTINY_SCAR_RATE_COST * 100);

  const stones = Math.max(0, n(view.stones));
  const bagMat = rec(view.bagMat);
  const heshen = Math.max(0, Math.trunc(n(bagMat.heshenHua)));
  const lanyou = Math.max(0, Math.trunc(n(bagMat.lanyouCao)));
  const pillStoneCost = hasAlchemyDiscount(view) ? 120 : 200;

  let pillReason: string | undefined;
  if (count <= 0) pillReason = '当前无道伤';
  else if (heshen < 2 || lanyou < 2) pillReason = `需合神花 2（${heshen}）、蓝幽草 2（${lanyou}）`;
  else if (stones < pillStoneCost) pillReason = `灵石不足 ${pillStoneCost}`;

  const clanRaw = view.clan;
  const hasClan = !!clanRaw && typeof clanRaw === 'object' && !Array.isArray(clanRaw);
  const clan = rec(clanRaw);
  const clanLv = Math.max(0, Math.trunc(n(clan.lv)));
  const clanLuck = Math.max(0, n(clan.luck));
  const luckCost = hasShrineDiscount(view) ? 80 : 120;
  const clanStoneCost = 150;

  const pillMissing: string[] = [];
  if (count > 0) {
    if (heshen < 2) pillMissing.push(`缺合神花 ${2 - heshen} 株`);
    if (lanyou < 2) pillMissing.push(`缺蓝幽草 ${2 - lanyou} 株`);
    if (stones < pillStoneCost) pillMissing.push(`缺灵石 ${pillStoneCost - stones}`);
  }
  const pillBalanceText = `合神花 ${heshen}/2 · 蓝幽草 ${lanyou}/2 · 灵石 ${Math.floor(stones)}/${pillStoneCost}`;
  const pillAfterText = `灵石余 ${Math.max(0, Math.floor(stones - pillStoneCost))}`;

  let clanReason: string | undefined;
  if (count <= 0) clanReason = '当前无道伤';
  else if (!hasClan || clanLv < 1) clanReason = '尚未立族建祠';
  else if (clanLuck < luckCost) clanReason = `族运不足 ${luckCost}`;
  else if (stones < clanStoneCost) clanReason = `灵石不足 ${clanStoneCost}`;

  const clanMissing: string[] = [];
  if (count > 0) {
    if (!hasClan || clanLv < 1) clanMissing.push('需先立族建祠');
    else {
      if (clanLuck < luckCost) clanMissing.push(`缺族运 ${Math.ceil(luckCost - clanLuck)}`);
      if (stones < clanStoneCost) clanMissing.push(`缺灵石 ${clanStoneCost - Math.floor(stones)}`);
    }
  }
  const clanBalanceText =
    !hasClan || clanLv < 1
      ? '尚未立族'
      : `族运 ${Math.floor(clanLuck)}/${luckCost} · 灵石 ${Math.floor(stones)}/${clanStoneCost}`;
  const clanAfterText = `族运余 ${Math.max(0, Math.floor(clanLuck - luckCost))} · 灵石余 ${Math.max(0, Math.floor(stones - clanStoneCost))}`;

  const benming = rec(view.benming);
  const domain = Math.max(0, Math.trunc(n(benming.domain)));
  const domainXp = Math.max(0, n(benming.domainXp));
  const dmg = Math.max(0, n(benming.dmg));

  let natalReason: string | undefined;
  if (count <= 0) natalReason = '当前无道伤';
  else if (!benming.form) natalReason = '尚未铸就本命法宝';
  else if (domain < 1) natalReason = '需先开启一重本命器域';
  else if (dmg >= 80) natalReason = '本命器损过重（≥80），需先修复';
  else if (domainXp < 20) natalReason = `器域感悟不足 20（现 ${Math.round(domainXp)}）`;

  const natalMissing: string[] = [];
  if (count > 0) {
    if (!benming.form) natalMissing.push('需铸就本命法宝');
    else if (domain < 1) natalMissing.push('需先开启一重器域');
    else {
      if (dmg >= 80) natalMissing.push('器损已达 80 禁用');
      if (domainXp < 20) natalMissing.push(`缺感悟 ${Math.ceil(20 - domainXp)}`);
    }
  }
  const natalBalanceText = !benming.form
    ? '未铸本命器'
    : `感悟 ${Math.round(domainXp)}/20 · 器损 ${Math.round(dmg)}/80`;
  const nextDmg = Math.round(dmg + 10);
  const natalAfterText =
    nextDmg >= 80
      ? `感悟余 ${Math.max(0, Math.round(domainXp - 20))} · 器损升至 ${nextDmg}（下次受限）`
      : `感悟余 ${Math.max(0, Math.round(domainXp - 20))} · 器损升至 ${nextDmg}`;

  const paths: DaoScarClearPathView[] = [
    {
      id: 'pill',
      label: '丹房炼清道丹',
      desc: '取合神花、蓝幽草合炼清道丹，祛骨脉沉疴。',
      costText: `合神花 ×2 · 蓝幽草 ×2 · 灵石 ${pillStoneCost}`,
      balanceText: pillBalanceText,
      afterText: pillAfterText,
      ...(pillMissing.length ? { missingText: pillMissing.join(' · ') } : {}),
      targetTab: 'craft',
      targetFocus: 'clear_scar',
      available: !pillReason,
      ...(pillReason ? { disabledReason: pillReason } : {}),
    },
    {
      id: 'clan',
      label: '家族宗祠温养',
      desc: '借祖祠香火与族运温养经脉，抚平道伤。',
      costText: `族运 ${luckCost} · 灵石 ${clanStoneCost}`,
      balanceText: clanBalanceText,
      afterText: clanAfterText,
      ...(clanMissing.length ? { missingText: clanMissing.join(' · ') } : {}),
      targetTab: 'expansion',
      targetFocus: 'shrine',
      available: !clanReason,
      ...(clanReason ? { disabledReason: clanReason } : {}),
    },
    {
      id: 'natal',
      label: '本命器域洗练',
      desc: '以合道器域灵性反哺自身，洗去破境暗伤。',
      costText: '器域感悟 20 · 本命器损 +10',
      balanceText: natalBalanceText,
      afterText: natalAfterText,
      ...(natalMissing.length ? { missingText: natalMissing.join(' · ') } : {}),
      targetTab: 'companion',
      targetFocus: 'natal',
      available: !natalReason,
      ...(natalReason ? { disabledReason: natalReason } : {}),
    },
  ];

  return {
    count,
    cap: DESTINY_SCAR_CAP,
    penaltyPct,
    paths,
  };
}

/** 按是否可行与偏好排序三条祛伤路径（纯函数）。 */
export function sortDaoScarPaths(
  paths: readonly DaoScarClearPathView[],
  preferredId?: DaoScarClearPathId,
): DaoScarClearPathView[] {
  return [...paths].sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (preferredId && a.id !== b.id) {
      if (a.id === preferredId) return -1;
      if (b.id === preferredId) return 1;
    }
    return 0;
  });
}

/** 清除一道伤（三种路径共用入口，校验与扣费均走单一真源）。 */
export function clearDaoScar(ctx: CmdCtx, path: DaoScarClearPathId): boolean {
  const c = requireCultivate(ctx.s);
  const view = v(ctx);
  const info = daoScarView(view, ctx.c);
  const row = info.paths.find((item) => item.id === path);
  if (!row) {
    notice(ctx, '未知祛伤之法');
    return false;
  }
  if (!row.available) {
    notice(ctx, row.disabledReason ?? '条件未足');
    return false;
  }

  if (path === 'pill') {
    const cost = hasAlchemyDiscount(view) ? 120 : 200;
    if (!spend(ctx, cost, '炼制清道丹')) {
      notice(ctx, `灵石不足 ${cost}`);
      return false;
    }
    const bagMat = rec(view.bagMat);
    bagMat.heshenHua = Math.max(0, n(bagMat.heshenHua) - 2);
    bagMat.lanyouCao = Math.max(0, n(bagMat.lanyouCao) - 2);
    set(ctx, 'bagMat', bagMat);
    removeDestinyScars(c, 1);
    log(ctx, '丹房开炉炼成清道丹，服下后骨脉一松，消去一道道伤。', 'good', 'cult');
  } else if (path === 'clan') {
    const luckCost = hasShrineDiscount(view) ? 80 : 120;
    if (!spend(ctx, 150, '宗祠温养道伤')) {
      notice(ctx, '灵石不足 150');
      return false;
    }
    const clan = rec(view.clan);
    clan.luck = Math.max(0, n(clan.luck) - luckCost);
    set(ctx, 'clan', clan);
    ledger(ctx, 'out', '宗祠温养', 0);
    removeDestinyScars(c, 1);
    log(ctx, `于家族宗祠静养一旬，耗族运 ${luckCost}，消去一道道伤。`, 'good', 'cult');
  } else {
    const benming = rec(view.benming);
    benming.domainXp = Math.max(0, n(benming.domainXp) - 20);
    benming.dmg = Math.min(100, n(benming.dmg) + 10);
    set(ctx, 'benming', benming);
    removeDestinyScars(c, 1);
    log(ctx, '引本命器域灵光洗练经脉，消去一道道伤（器域感悟 −20，器损 +10）。', 'good', 'cult');
  }

  advance(ctx, 1);
  return true;
}
