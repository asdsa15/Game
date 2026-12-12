import type { CmdCtx } from '../engine/ctx.ts';
import { table } from './base.ts';
import { shenxingMortal } from './shenxing.ts';
import { tianjiangDutyPerks } from './tianjiang.ts';
import { addMat, arr, ledger, log, n, rec, set, v, vn } from './world.ts';

export interface ClanIndustryPreview {
  id: string;
  assigned: number;
  stones: number;
  luckDelta: number;
  insightXp: number;
  herbId: string;
  herbCount: number;
  craftBonusPct: number;
  summary: string;
}

export interface ClanRuleEffect {
  id: string;
  name: string;
  compliant: boolean;
  luckDelta: number;
  meritDelta: number;
  insightXpDelta: number;
  summary: string;
}

export interface ClanElderEffect {
  id: string;
  name: string;
  summary: string;
  luckDelta: number;
  popDelta: number;
  fameDelta: number;
}

export interface ClanMonthlyPreview {
  baseStones: number;
  baseLuck: number;
  industryStones: number;
  facilityStones: number;
  totalStones: number;
  industryInsightXp: number;
  facilityInsightXp: number;
  totalInsightXp: number;
  netLuck: number;
  mortalStonePct: number;
  mortalLuck: number;
  fame: number;
  merit: number;
  popGain: number;
  popCap: number;
  craftBonusPct: number;
  materials: { id: string; count: number }[];
  industries: Record<string, ClanIndustryPreview>;
  elderEffect: ClanElderEffect;
  ruleEffects: ClanRuleEffect[];
  councilPending: boolean;
  nextCouncilMonths: number;
}

export function clanPopCap(
  clan: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): number {
  const clanData = rec(content.CLAN);
  const hallRanks = arr(clanData.hallRanks).map(rec);
  const lv = Math.max(0, Math.trunc(n(clan.lv)));
  const row = hallRanks.find((item) => Math.trunc(n(item.lv)) === lv) ?? hallRanks[lv] ?? {};
  const cap = Math.trunc(n(row.pop));
  return cap > 0 ? cap : 6000;
}

/**
 * 家族月度产出预览（单一真源：供 core 月结与前端实时预览共同消费）。
 * 纯函数，不写状态、不消耗随机数。
 */
export interface ClanMonthlyMods {
  /** 神性侵蚀 + 四司差事对家族月产的乘算系数（1 = 不变）。 */
  stonePct: number;
  /** 四司差事提供的固定族运/月。 */
  luck: number;
}

/**
 * 家族月度产出预览（单一真源：供 core 月结与前端实时预览共同消费）。
 * 纯函数，不写状态、不消耗随机数。
 */
export function clanMonthlyPreview(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  mods: ClanMonthlyMods = { stonePct: 0, luck: 0 },
): ClanMonthlyPreview | null {
  const clanRaw = view.clan;
  if (!clanRaw || typeof clanRaw !== 'object' || Array.isArray(clanRaw)) return null;
  const clan = rec(clanRaw);
  const clanData = rec(content.CLAN);
  const income = rec(clanData.income);
  const idents = arr(clanData.idents).map(rec);
  const elders = arr(clanData.elders).map(rec);
  const ruleDefs = arr(clanData.rules).map(rec);

  const pop = Math.max(0, Math.trunc(n(clan.pop)));
  const popCap = clanPopCap(clan, content);
  const identRow = idents.find((item) => item.id === clan.ident);
  const identMul = n(identRow?.mul, 1);

  const baseStones = Math.round(pop * n(income.stonePerPop, 0.35) * identMul);
  const baseLuck = Math.round(pop * n(income.luckPerPop, 0.02) * identMul);

  const elderId = String(clan.elder ?? 'shou');
  const elderRow = elders.find((item) => item.id === elderId);
  const elderName = String(elderRow?.name ?? '守旧族老');

  const ind = rec(clan.ind);
  const farmAssigned = Math.max(0, Math.trunc(n(ind.farm)));
  const workAssigned = Math.max(0, Math.trunc(n(ind.work)));
  const tradeAssigned = Math.max(0, Math.trunc(n(ind.trade)));
  const studyAssigned = Math.max(0, Math.trunc(n(ind.study)));

  const herbCount = Math.floor((farmAssigned * (elderId === 'shou' ? 1.2 : 1)) / 40);
  const workStones = workAssigned;
  const craftBonusPct = Math.min(15, Math.floor(workAssigned / 20));
  const tradeStones = Math.round(tradeAssigned * 2 * (elderId === 'li' ? 1.5 : 1));
  const tradeLuckPenalty =
    (tradeAssigned >= 40 ? -Math.floor(tradeAssigned / 40) : 0) +
    (elderId === 'li' && tradeAssigned > 0 ? -1 : 0);
  const studyInsight = Math.floor(studyAssigned / 20);

  const industries: Record<string, ClanIndustryPreview> = {
    farm: {
      id: 'farm',
      assigned: farmAssigned,
      stones: 0,
      luckDelta: 0,
      insightXp: 0,
      herbId: 'lanyouCao',
      herbCount,
      craftBonusPct: 0,
      summary: herbCount > 0 ? `蓝幽草 +${herbCount}/月` : '每 40 人月产蓝幽草 1',
    },
    work: {
      id: 'work',
      assigned: workAssigned,
      stones: workStones,
      luckDelta: 0,
      insightXp: 0,
      herbId: '',
      herbCount: 0,
      craftBonusPct,
      summary:
        workStones > 0
          ? `灵石 +${workStones}/月${craftBonusPct > 0 ? ` · 四艺助力 +${craftBonusPct}%` : ''}`
          : '每人月产灵石 1',
    },
    trade: {
      id: 'trade',
      assigned: tradeAssigned,
      stones: tradeStones,
      luckDelta: tradeLuckPenalty,
      insightXp: 0,
      herbId: '',
      herbCount: 0,
      craftBonusPct: 0,
      summary:
        tradeStones > 0
          ? `灵石 +${tradeStones}/月${tradeLuckPenalty < 0 ? ` · 族运 ${tradeLuckPenalty}/月` : ''}`
          : '每人月产灵石 2',
    },
    study: {
      id: 'study',
      assigned: studyAssigned,
      stones: 0,
      luckDelta: 0,
      insightXp: studyInsight,
      herbId: '',
      herbCount: 0,
      craftBonusPct: 0,
      summary: studyInsight > 0 ? `悟道 +${studyInsight}/月` : '每 20 人月产悟道 1',
    },
  };

  // 族老月度增益
  const elderLuck = elderId === 'shou' ? 3 : 0;
  const elderPop = elderId === 'jin' && pop < popCap ? Math.min(2, popCap - pop) : 0;
  const elderFame = elderId === 'jin' ? 1 : 0;
  const elderSummary =
    elderId === 'shou'
      ? '药圃产出 +20%，月族运 +3，破规族运惩罚减半'
      : elderId === 'jin'
        ? `月自然吸纳族人 +${elderPop}（上限 ${popCap}），月族望 +1`
        : '跑商灵石 +50%，跑商时额外族运 −1/月';
  const elderEffect: ClanElderEffect = {
    id: elderId,
    name: elderName,
    summary: elderSummary,
    luckDelta: elderLuck,
    popDelta: elderPop,
    fameDelta: elderFame,
  };

  // 族规实质博弈
  const karma = n(view.karma);
  const merit = n(view.merit);
  const arrears = n(view.arrears);
  const lv = Math.max(0, Math.trunc(n(clan.lv)));
  const activeRuleIds = Array.isArray(clan.rules) ? clan.rules.map(String) : [];

  const halvePenalty = (val: number): number =>
    val < 0 && elderId === 'shou' ? -Math.ceil(Math.abs(val) / 2) : val;

  let ruleLuck = 0;
  let ruleMerit = 0;
  let ruleInsight = 0;
  const ruleEffects: ClanRuleEffect[] = [];

  for (const id of activeRuleIds) {
    const def = ruleDefs.find((item) => item.id === id);
    const name = String(def?.name ?? id);
    let compliant = true;
    let luckDelta = 0;
    let meritDelta = 0;
    let insightXpDelta = 0;
    let summary = '';

    if (id === 'noKill') {
      if (karma >= 80) {
        compliant = false;
        luckDelta = halvePenalty(-5);
        summary = `破规（业力 ${Math.round(karma)} ≥ 80）：族运 ${luckDelta}/月`;
      } else if (karma <= 20) {
        luckDelta = 2;
        meritDelta = 1;
        summary = '守规：族运 +2/月 · 功德 +1/月';
      } else {
        summary = '尚可安稳：无奖惩';
      }
    } else if (id === 'guard') {
      if (arrears > 0) {
        compliant = false;
        luckDelta = halvePenalty(-3);
        summary = `破规（欠缴 ${arrears}）：族运 ${luckDelta}/月`;
      } else {
        luckDelta = 2;
        summary = '守规：族运 +2/月';
      }
    } else if (id === 'noDemon') {
      if (karma > merit + 50) {
        compliant = false;
        luckDelta = halvePenalty(-6);
        summary = `破规（业力高出功德 ${Math.round(karma - merit)}）：族运 ${luckDelta}/月`;
      } else if (merit >= karma) {
        luckDelta = 2;
        summary = '守规：族运 +2/月';
      } else {
        summary = '道心尚稳：无奖惩';
      }
    } else if (id === 'noTrade') {
      if (tradeAssigned > 0) {
        compliant = false;
        luckDelta = halvePenalty(-3);
        summary = `破规（跑商 ${tradeAssigned} 人）：族运 ${luckDelta}/月`;
      } else {
        luckDelta = 2;
        summary = '守规：族运 +2/月';
      }
    } else if (id === 'keepRec') {
      if (lv >= 1) {
        luckDelta = 1;
        insightXpDelta = 1;
        summary = '守规：族运 +1/月 · 悟道 +1/月';
      } else {
        compliant = false;
        summary = '未建祠堂：暂无增益';
      }
    }

    ruleLuck += luckDelta;
    ruleMerit += meritDelta;
    ruleInsight += insightXpDelta;
    ruleEffects.push({
      id,
      name,
      compliant,
      luckDelta,
      meritDelta,
      insightXpDelta,
      summary,
    });
  }

  // 已建成家族设施（kind='facility'）的月产出：用于前端总览，月结由 settleClanProjectsMonth 单独发放
  const projects = rec(clan.projects);
  const clanGrowth = arr(content.CLAN_GROWTH).map(rec);
  let facilityStones = 0;
  let facilityInsightXp = 0;
  let facilityFame = 0;
  for (const row of clanGrowth) {
    if (row.kind !== 'facility') continue;
    if (!rec(projects[String(row.id ?? '')]).done) continue;
    const monthly = rec(row.monthly);
    facilityStones += n(monthly.stones);
    facilityInsightXp += n(monthly.insightXp);
    facilityFame += n(monthly.fame);
  }

  const industryStones = baseStones + workStones + tradeStones;
  const industryInsightXp = studyInsight + ruleInsight;
  const stonePct = Math.max(-0.5, n(mods.stonePct));
  const mortalLuck = Math.trunc(n(mods.luck));
  const mortalIndustryStones = Math.max(0, Math.round(industryStones * (1 + stonePct)));
  const totalStones = mortalIndustryStones + facilityStones;
  const totalInsightXp = industryInsightXp + facilityInsightXp;
  const netLuck = baseLuck + tradeLuckPenalty + elderLuck + ruleLuck + mortalLuck;

  const currentTurn = Math.max(0, Math.trunc(n(view.turn)));
  const founded = Math.max(0, Math.trunc(n(clan.founded)));
  const elapsed = Math.max(0, currentTurn - founded);
  const rem = elapsed % 60;
  const nextCouncilMonths = rem === 0 && elapsed > 0 ? 0 : 60 - rem;

  return {
    baseStones,
    baseLuck,
    industryStones,
    facilityStones,
    totalStones,
    industryInsightXp,
    facilityInsightXp,
    totalInsightXp,
    netLuck,
    mortalStonePct: stonePct,
    mortalLuck,
    fame: elderFame + facilityFame,
    merit: ruleMerit,
    popGain: elderPop,
    popCap,
    craftBonusPct,
    materials: herbCount > 0 ? [{ id: 'lanyouCao', count: herbCount }] : [],
    industries,
    elderEffect,
    ruleEffects,
    councilPending: Boolean(clan.councilPending),
    nextCouncilMonths,
  };
}

/**
 * 家族产业/族老/族规月结与五年族议触发。
 * 设施（kind='facility'）月产已在 settleClanProjectsMonth 结算，此处不重复发放。
 */
export function settleClanMonth(ctx: CmdCtx): void {
  const view = v(ctx);
  const mortal = shenxingMortal(ctx);
  const duty = tianjiangDutyPerks(ctx);
  const preview = clanMonthlyPreview({ ...view, turn: ctx.s.meta.turn }, ctx.c, {
    stonePct: mortal.clan - 1 + duty.clanStonePct,
    luck: duty.clanLuck,
  });
  if (!preview) return;

  const clan = rec(view.clan);
  const industryStones = Math.max(
    0,
    Math.round(preview.industryStones * (1 + preview.mortalStonePct)),
  );
  if (industryStones > 0) {
    set(ctx, 'stones', vn(ctx, 'stones') + industryStones);
    ledger(ctx, 'in', '家族产业', industryStones);
  }
  if (preview.netLuck !== 0) {
    clan.luck = Math.max(0, n(clan.luck) + preview.netLuck);
  }
  if (preview.popGain > 0) {
    clan.pop = Math.min(preview.popCap, Math.max(0, Math.trunc(n(clan.pop)) + preview.popGain));
  }
  if (preview.industryInsightXp > 0) {
    set(ctx, 'insightXp', vn(ctx, 'insightXp') + preview.industryInsightXp);
  }
  if (preview.merit > 0) {
    set(ctx, 'merit', vn(ctx, 'merit') + preview.merit);
  }
  if (preview.elderEffect.fameDelta > 0) {
    set(ctx, 'fame', vn(ctx, 'fame') + preview.elderEffect.fameDelta);
  }
  for (const mat of preview.materials) {
    if (mat.count > 0) addMat(ctx, mat.id, mat.count);
  }

  const founded = Math.max(0, Math.trunc(n(clan.founded)));
  const elapsed = ctx.s.meta.turn - founded;
  if (elapsed > 0 && elapsed % 60 === 0 && !clan.councilPending) {
    clan.councilPending = true;
    log(ctx, '五年族议启幕：祠堂钟响，三脉族老各陈策论，请往家族页裁决。', 'good', 'npc');
  }
  set(ctx, 'clan', clan);
}

/** 计算当前家族工坊对四艺的助力比例（%）。 */
export function clanCraftBonus(ctx: CmdCtx): number {
  const clan = rec(v(ctx).clan);
  if (!clan.lv && !clan.name) return 0;
  const work = Math.max(0, Math.trunc(n(rec(clan.ind).work)));
  return Math.min(15, Math.floor(work / 20));
}

export function clanElderRow(ctx: CmdCtx, id: string): Record<string, unknown> | undefined {
  return arr(rec(table<Record<string, unknown>>(ctx, 'CLAN')).elders)
    .map(rec)
    .find((item) => item.id === id);
}
