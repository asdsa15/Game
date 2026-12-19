import type { CmdCtx } from '../engine/ctx.ts';
import type { GameState } from '../state/types.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { caveOf, requireCave, type CaveState } from '../state/cave.ts';
import { daotraceOf, requireDaotrace } from '../state/daotrace.ts';
import { gameView } from '../state/view.ts';
import { gainDaotrace } from './daotrace.ts';
import { spend } from './world.ts';

export const CAVE_GRADE_NAMES = ['下', '上', '超', '特'] as const;
export const CAVE_PROMOTE_FOUNDATION = [50_000, 200_000, 1_000_000] as const;
export const CAVE_DISASTER_PERIODS = [10, 20, 40, 80] as const;
export const CAVE_FACILITY_MAX_LEVEL = 5;
export const CAVE_PLANT_MAX_COUNT = 9999;

const DEFAULT_FACILITY_YIELD = 10;
const DEFAULT_PLANT_YIELD = 2;
const MEDITATE_MULTIPLIER = 1.2;

export interface CaveYieldItem {
  id: string;
  name: string;
  level: number;
  output: number;
}

export interface CaveYieldDetail {
  facilities: CaveYieldItem[];
  plants: CaveYieldItem[];
  facilityTotal: number;
  plantTotal: number;
  subtotal: number;
  multiplier: number;
  total: number;
  foundationBefore: number;
  foundationAfter: number;
}

export interface CavePromotionResult {
  grade: number;
  previousGrade: number;
  required: number;
  foundationBefore: number;
  spent: number;
  foundationAfter: number;
}

export interface CaveFacilityUpgradeResult {
  id: string;
  name: string;
  levelBefore: number;
  levelAfter: number;
  maxLevel: number;
  spent: number;
}

export interface CaveDisaster {
  id: string;
  name: string;
  omen: string;
  kind: string;
  dao: string[];
  severity: number;
  test: number;
  line: string;
  foundationReward?: number;
  daotraceReward?: number;
  lossRate?: number;
  chance?: number;
}

export interface CaveDisasterInfo {
  dueYear: number;
  yearsRemaining: number;
  period: number;
  warned: boolean;
  activeId: string | null;
  active: CaveDisaster | null;
}

export interface CaveWarning {
  level: 'warning' | 'danger';
  text: string;
  omen: string;
  dueYear: number;
  yearsRemaining: number;
  activeId: string | null;
}

export interface CavePlantResult {
  plantId: string;
  seedId: string;
  seedSpent: number;
  planted: number;
  total: number;
}

export interface CaveHarvestItem {
  plantId: string;
  itemId: string;
  name: string;
  count: number;
}

export interface CaveHarvestResult {
  items: CaveHarvestItem[];
  harvested: number;
}

export interface CaveDisasterSettlement {
  disaster: CaveDisaster;
  success: boolean;
  foundationReward: number;
  daotraceId: string | null;
  daotraceGained: number;
  facilityLost: { id: string; name: string; levelBefore: number; levelAfter: number } | null;
  hpLost: number;
  disastersSurvived: number;
  dueYear: number;
}

type Row = Record<string, unknown>;

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstFinite(...values: unknown[]): number | undefined {
  return values.find(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
}

function record(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}

function rows(value: unknown): Row[] {
  if (Array.isArray(value)) return value.map(record);
  if (value && typeof value === 'object') {
    return Object.entries(value as Row).map(([id, row]) => ({ id, ...record(row) }));
  }
  return [];
}

function caveTable(ctx: CmdCtx, ...keys: string[]): Row[] {
  const cave = record(ctx.c.CAVE);
  for (const key of keys) {
    const value = rows(cave[key]);
    if (value.length) return value;
  }
  return [];
}

function save(ctx: CmdCtx, cave: CaveState): void {
  ctx.s.domains.cave = cave;
}

function levelOf(value: unknown): number {
  const raw = typeof value === 'number' ? value : record(value);
  return Math.max(
    0,
    Math.min(
      CAVE_FACILITY_MAX_LEVEL,
      Math.trunc(finite(typeof raw === 'number' ? raw : (raw.level ?? raw.lv))),
    ),
  );
}

function facilityMaxLevel(definition: Row | undefined): number {
  const configured = Math.trunc(finite(definition?.max_lv, CAVE_FACILITY_MAX_LEVEL));
  return Math.max(1, Math.min(CAVE_FACILITY_MAX_LEVEL, configured));
}

function nameOf(id: string, definitions: Row[], fallback = id): string {
  return String(definitions.find((row) => row.id === id)?.name ?? fallback);
}

function round(value: number): number {
  return Math.round(value);
}

function format(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function cavePeriod(grade: number): number {
  return CAVE_DISASTER_PERIODS[Math.max(0, Math.min(3, Math.trunc(grade)))] ?? 10;
}

export function caveFacilityDefinitions(ctx: CmdCtx): Row[] {
  const annual = caveTable(ctx, 'FOUNDATION_OUT').filter(
    (row) => firstFinite(row.per_year, row.yearlyYield, row.annualYield) !== undefined,
  );
  const legacy = caveTable(ctx, 'FACILITIES', 'FACILITY_OUT');
  if (!annual.length) return legacy;
  const annualIds = new Set(annual.map((row) => row.id));
  return [...annual, ...legacy.filter((row) => !annualIds.has(row.id))];
}

export function cavePlantDefinitions(ctx: CmdCtx): Row[] {
  return caveTable(ctx, 'PLANTS', 'PLANT_OUT');
}

function facilityOutput(definition: Row | undefined, level: number): number {
  const output = firstFinite(
    definition?.per_year,
    definition?.yearlyYield,
    definition?.annualYield,
    definition?.output,
    definition?.monthlyOutput,
    definition?.yield,
    definition?.foundationOut,
  );
  return Math.max(0, output ?? DEFAULT_FACILITY_YIELD) * level;
}

function plantOutput(definition: Row | undefined, count: number): number {
  const output = firstFinite(
    definition?.per_year,
    definition?.yearlyYield,
    definition?.annualYield,
    definition?.monthlyYield,
    definition?.output,
    definition?.yield,
    definition?.foundationOut,
  );
  return Math.max(0, output ?? DEFAULT_PLANT_YIELD) * count;
}

function caveYield(ctx: CmdCtx): CaveYieldDetail {
  const cave = requireCave(ctx.s);
  const facilityDefs = caveFacilityDefinitions(ctx);
  const plantDefs = cavePlantDefinitions(ctx);
  const facilities = Object.entries(cave.facilities)
    .map(([id, value]) => {
      const definition = facilityDefs.find((row) => row.id === id);
      const level = Math.min(levelOf(value), facilityMaxLevel(definition));
      return {
        id,
        name: nameOf(id, facilityDefs),
        level,
        output: facilityOutput(definition, level),
      };
    })
    .filter((item) => item.level > 0);
  const plants = Object.entries(cave.plants)
    .map(([id, count]) => {
      const level = Math.max(0, Math.min(CAVE_PLANT_MAX_COUNT, Math.trunc(finite(count))));
      const definition = plantDefs.find((row) => row.id === id);
      return {
        id,
        name: nameOf(id, plantDefs),
        level,
        output: plantOutput(definition, level),
      };
    })
    .filter((item) => item.level > 0);

  const foundationBefore = cave.foundation;
  const facilityTotal = facilities.reduce((sum, item) => sum + item.output, 0);
  const plantTotal = plants.reduce((sum, item) => sum + item.output, 0);
  const subtotal = facilityTotal + plantTotal;
  const multiplier = requireCultivate(ctx.s).meditate ? MEDITATE_MULTIPLIER : 1;
  const total = round(subtotal * multiplier);
  cave.foundation = foundationBefore + total;
  save(ctx, cave);

  if (total > 0) {
    ctx.emit({
      type: 'log',
      text: `仙窍年结：设施 ${format(facilityTotal)} + 灵植 ${format(plantTotal)}${multiplier > 1 ? '，闭关 ×1.2' : ''}，底蕴 +${total}（${foundationBefore}→${cave.foundation}）。`,
      cls: 'good',
      cat: 'cult',
    });
  }

  return {
    facilities,
    plants,
    facilityTotal,
    plantTotal,
    subtotal,
    multiplier,
    total,
    foundationBefore,
    foundationAfter: cave.foundation,
  };
}

/** FOUNDATION_OUT.per_year and planted yields settle once at the year boundary. */
export function settleCaveYear(ctx: CmdCtx): CaveYieldDetail {
  return caveYield(ctx);
}

/** Months only advance disaster warnings/countdowns; they never grant foundation. */
export function settleCaveMonth(ctx: CmdCtx): CaveYieldDetail {
  refreshCaveDisaster(ctx);
  triggerCaveDisaster(ctx);
  const foundation = requireCave(ctx.s).foundation;
  return {
    facilities: [],
    plants: [],
    facilityTotal: 0,
    plantTotal: 0,
    subtotal: 0,
    multiplier: 1,
    total: 0,
    foundationBefore: foundation,
    foundationAfter: foundation,
  };
}

function plantLimit(definition: Row | undefined): number {
  const configured = firstFinite(definition?.maxCount, definition?.capacity, definition?.max_lv);
  if (configured === undefined) return CAVE_PLANT_MAX_COUNT;
  return Math.max(1, Math.min(CAVE_PLANT_MAX_COUNT, Math.trunc(configured)));
}

export function upgradeCaveFacility(ctx: CmdCtx, id: string): CaveFacilityUpgradeResult {
  const definitions = caveFacilityDefinitions(ctx);
  const definition = definitions.find((row) => row.id === id);
  if (!definition) throw new CoreError('COMMAND_PRECONDITION', `未定义福地设施：${id}`);
  const cave = requireCave(ctx.s);
  const maxLevel = facilityMaxLevel(definition);
  const levelBefore = Math.min(levelOf(cave.facilities[id]), maxLevel);
  if (levelBefore >= maxLevel) {
    throw new CoreError('COMMAND_PRECONDITION', `设施等级上限为 ${maxLevel}`);
  }
  const spent = Math.max(0, round(finite(record(definition.need).stones)));
  if (!spend(ctx, spent, `福地设施升档·${nameOf(id, definitions)}`)) {
    throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  }
  const levelAfter = levelBefore + 1;
  const current = record(cave.facilities[id]);
  cave.facilities[id] = {
    ...current,
    ...('lv' in current && !('level' in current) ? { lv: levelAfter } : { level: levelAfter }),
  };
  save(ctx, cave);
  ctx.emit({
    type: 'log',
    text: `${nameOf(id, definitions)}升至 ${levelAfter} 级，消耗灵石 ${spent}。`,
    cls: 'good',
    cat: 'cult',
  });
  return { id, name: nameOf(id, definitions), levelBefore, levelAfter, maxLevel, spent };
}

export function promoteCave(ctx: CmdCtx): CavePromotionResult {
  const cave = requireCave(ctx.s);
  if (cave.grade >= 3) throw new CoreError('COMMAND_PRECONDITION', '仙窍已达特品，无需再升');
  const required = CAVE_PROMOTE_FOUNDATION[cave.grade]!;
  if (cave.foundation < required) {
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `仙窍底蕴不足（需 ${required}，尚差 ${required - cave.foundation}）`,
    );
  }
  const realm = requireCultivate(ctx.s).xRealm;
  if (realm < cave.grade + 1) {
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `升档需境界达到 ${CAVE_GRADE_NAMES[cave.grade + 1]}品要求`,
    );
  }
  if (cave.disastersSurvived < 1) {
    throw new CoreError('COMMAND_PRECONDITION', '升档需至少渡过一次地灾');
  }
  const previousGrade = cave.grade;
  const foundationBefore = cave.foundation;
  const spent = round(foundationBefore * 0.5);
  cave.foundation = foundationBefore - spent;
  cave.grade += 1;
  save(ctx, cave);
  ctx.emit({
    type: 'log',
    text: `仙窍由${CAVE_GRADE_NAMES[previousGrade]}品升至${CAVE_GRADE_NAMES[cave.grade]}品，底蕴消耗 ${spent}，剩余 ${cave.foundation}。`,
    cls: 'good',
    cat: 'cult',
  });
  return {
    grade: cave.grade,
    previousGrade,
    required,
    foundationBefore,
    spent,
    foundationAfter: cave.foundation,
  };
}

function disasterRows(ctx: CmdCtx): CaveDisaster[] {
  const source = rows(ctx.c.DISASTER);
  if (!source.length) throw new CoreError('COMMAND_PRECONDITION', '缺少内容表：DISASTER');
  return source
    .filter((row) => typeof row.id === 'string' && row.id)
    .map((row) => {
      const test = record(row.test);
      const reward = record(row.reward);
      const severity = Math.max(1, Math.trunc(finite(row.severity, 1)));
      const parsedTest = firstFinite(row.test, test.dc, test.value);
      return {
        id: String(row.id),
        name: String(row.name ?? row.id),
        omen: String(row.omen ?? ''),
        kind: String(row.kind ?? ''),
        dao: Array.isArray(row.dao)
          ? row.dao.filter((id): id is string => typeof id === 'string' && !!id)
          : [],
        severity,
        test: parsedTest ?? 10 + severity * 5,
        line: String(row.line ?? row.desc ?? '地灾逼近，仙窍地脉震荡。'),
        foundationReward: firstFinite(row.foundationReward, reward.foundation),
        daotraceReward: firstFinite(row.daotraceReward, row.traceReward, reward.daotrace),
        lossRate: firstFinite(row.lossRate),
        chance: firstFinite(row.chance, row.successRate),
      };
    });
}

export function getCaveDisasterInfo(ctx: CmdCtx): CaveDisasterInfo {
  const cave = caveOf(ctx.s);
  const active = cave.disaster.activeId
    ? (disasterRows(ctx).find((row) => row.id === cave.disaster.activeId) ?? null)
    : null;
  return {
    dueYear: cave.disaster.dueYear,
    yearsRemaining: Math.max(0, cave.disaster.dueYear - ctx.s.meta.year),
    period: cavePeriod(cave.grade),
    warned: cave.disaster.warned,
    activeId: cave.disaster.activeId,
    active,
  };
}

function caveOmen(ctx: CmdCtx): string {
  const active = getCaveDisasterInfo(ctx).active;
  if (active?.omen) return active.omen;
  const eligible = disasterRows(ctx).filter((row) => row.severity <= caveOf(ctx.s).grade + 1);
  return [...new Set(eligible.map((row) => row.omen).filter(Boolean))].join('；');
}

/** 到期前一年只提示一次；已激活的地灾不会被重复预警。 */
export function refreshCaveDisaster(ctx: CmdCtx): boolean {
  const cave = requireCave(ctx.s);
  if (cave.disaster.activeId || cave.disaster.warned) return false;
  if (ctx.s.meta.year < cave.disaster.dueYear - 1) return false;
  cave.disaster.warned = true;
  save(ctx, cave);
  const omen = caveOmen(ctx);
  const text = `地灾将至：${omen ? `${omen}；` : ''}${cave.disaster.dueYear}年将有天灾临境，请早作准备。`;
  ctx.emit({ type: 'notice', text, cls: 'danger' });
  ctx.emit({ type: 'log', text, cls: 'danger', cat: 'story' });
  return true;
}

export function caveWarning(ctx: CmdCtx): CaveWarning | null {
  const info = getCaveDisasterInfo(ctx);
  if (info.active) {
    return {
      level: 'danger',
      text: `${info.active.name}已爆发，请尽快渡灾`,
      omen: info.active.omen,
      dueYear: info.dueYear,
      yearsRemaining: 0,
      activeId: info.active.id,
    };
  }
  if (!info.warned) return null;
  const omen = caveOmen(ctx);
  return {
    level: 'warning',
    text: `下一次地灾到来：${info.yearsRemaining}年${omen ? `；${omen}` : ''}`,
    omen,
    dueYear: info.dueYear,
    yearsRemaining: info.yearsRemaining,
    activeId: null,
  };
}

/** 到期激活事件；未到期返回 null，重复调用返回同一条事件。 */
export function triggerCaveDisaster(ctx: CmdCtx): CaveDisaster | null {
  const cave = requireCave(ctx.s);
  if (cave.disaster.activeId) {
    return disasterRows(ctx).find((row) => row.id === cave.disaster.activeId) ?? null;
  }
  if (ctx.s.meta.year < cave.disaster.dueYear) return null;
  const eligible = disasterRows(ctx).filter((row) => row.severity <= cave.grade + 1);
  const pool = eligible.length ? eligible : disasterRows(ctx);
  const disaster = pool[Math.floor(ctx.rng.next() * pool.length)];
  if (!disaster) throw new CoreError('COMMAND_PRECONDITION', 'DISASTER 没有可用事件');
  cave.disaster.activeId = disaster.id;
  cave.disaster.warned = true;
  save(ctx, cave);
  ctx.emit({
    type: 'notice',
    text: `地灾爆发：${disaster.name}${disaster.omen ? `；${disaster.omen}` : ''}`,
    cls: 'danger',
  });
  ctx.emit({ type: 'log', text: disaster.line, cls: 'danger', cat: 'story' });
  return disaster;
}

export function caveDisasterChance(ctx: CmdCtx, disaster?: CaveDisaster): number {
  const active = disaster ?? getCaveDisasterInfo(ctx).active;
  if (!active) throw new CoreError('COMMAND_PRECONDITION', '当前没有待渡的地灾');
  const configured = active.chance;
  if (configured !== undefined) return Math.max(0, Math.min(1, configured));
  const cave = caveOf(ctx.s);
  const facilityLevels = Object.entries(cave.facilities).reduce<number>((sum, [id, value]) => {
    const definition = caveFacilityDefinitions(ctx).find((row) => row.id === id);
    return sum + Math.min(levelOf(value), facilityMaxLevel(definition));
  }, 0);
  const trace = daotraceOf(ctx.s);
  const traceBonus = trace.main ? Math.floor(finite(trace.traces[trace.main]) / 100) * 5 : 0;
  const power = requireCultivate(ctx.s).xRealm * 4 + facilityLevels * 2 + traceBonus;
  return Math.max(0.1, Math.min(0.95, 0.35 + (power - active.test * 2) / 100));
}

export interface CaveDisasterPreview {
  active: boolean;
  disaster: CaveDisaster | null;
  chancePct: number;
  affectedFacility: { id: string; name: string; level: number } | null;
  estimatedHpLoss: number;
  clanDispatch: {
    available: boolean;
    luckCost: number;
    currentLuck: number;
    hpReductionPct: number;
    estimatedHpLossAfter: number;
    disabledReason?: string;
  };
}

export const CAVE_CLAN_DISPATCH_LUCK_COST = 60;
export const CAVE_CLAN_DISPATCH_HP_REDUCTION = 0.5;

/** 福地灾前调度只读预览（不写存档、不消耗随机数）。 */
export function caveDisasterPreview(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): CaveDisasterPreview {
  const cave = requireCave(state);
  const ctxLike = { s: state, c: content } as unknown as CmdCtx;
  const info = getCaveDisasterInfo(ctxLike);
  const active = info.active;
  if (!active || !cave.disaster.activeId) {
    return {
      active: false,
      disaster: null,
      chancePct: 0,
      affectedFacility: null,
      estimatedHpLoss: 0,
      clanDispatch: {
        available: false,
        luckCost: CAVE_CLAN_DISPATCH_LUCK_COST,
        currentLuck: 0,
        hpReductionPct: Math.round(CAVE_CLAN_DISPATCH_HP_REDUCTION * 100),
        estimatedHpLossAfter: 0,
        disabledReason: '当前无待渡地灾',
      },
    };
  }
  const facilityDefs = caveFacilityDefinitions(ctxLike);
  const targetId = Object.keys(cave.facilities)
    .sort()
    .find((id) => levelOf(cave.facilities[id]) > 0);
  const affectedFacility = targetId
    ? {
        id: targetId,
        name: nameOf(targetId, facilityDefs),
        level: levelOf(cave.facilities[targetId]),
      }
    : null;
  const view = gameView(state);
  const hpMax = Math.max(1, finite(view.hpMax, 100));
  const lossRate = Math.max(0.25, Math.min(0.6, active.lossRate ?? 0.3));
  const estimatedHpLoss = Math.max(1, round(hpMax * lossRate));
  const estimatedHpLossAfter = Math.max(
    1,
    round(estimatedHpLoss * (1 - CAVE_CLAN_DISPATCH_HP_REDUCTION)),
  );
  const clanRaw = view.clan;
  const hasClan = !!clanRaw && typeof clanRaw === 'object' && !Array.isArray(clanRaw);
  const clan = record(clanRaw);
  const clanLv = Math.max(0, Math.trunc(finite(clan.lv)));
  const currentLuck = Math.max(0, finite(clan.luck));
  let disabledReason: string | undefined;
  if (!hasClan || clanLv < 1) disabledReason = '尚未立族';
  else if (currentLuck < CAVE_CLAN_DISPATCH_LUCK_COST)
    disabledReason = `族运不足 ${CAVE_CLAN_DISPATCH_LUCK_COST}`;

  return {
    active: true,
    disaster: active,
    chancePct: Math.round(caveDisasterChance(ctxLike, active) * 100),
    affectedFacility,
    estimatedHpLoss,
    clanDispatch: {
      available: !disabledReason,
      luckCost: CAVE_CLAN_DISPATCH_LUCK_COST,
      currentLuck,
      hpReductionPct: Math.round(CAVE_CLAN_DISPATCH_HP_REDUCTION * 100),
      estimatedHpLossAfter,
      ...(disabledReason ? { disabledReason } : {}),
    },
  };
}

/** 传入结果或调度选项可确定性结算；省略时按内容/实力概率掷骰。 */
export function settleCaveDisaster(
  ctx: CmdCtx,
  mode?: boolean | { succeeded?: boolean; dispatch?: 'normal' | 'clan' },
): CaveDisasterSettlement {
  const succeeded = typeof mode === 'boolean' ? mode : mode?.succeeded;
  const dispatch = typeof mode === 'object' && mode ? (mode.dispatch ?? 'normal') : 'normal';
  const cave = requireCave(ctx.s);
  const disaster = getCaveDisasterInfo(ctx).active;
  if (!disaster || !cave.disaster.activeId) {
    throw new CoreError('COMMAND_PRECONDITION', '当前没有待渡的地灾');
  }
  const view = gameView(ctx.s);
  if (dispatch === 'clan') {
    const clanRaw = view.clan;
    const hasClan = !!clanRaw && typeof clanRaw === 'object' && !Array.isArray(clanRaw);
    const clan = record(clanRaw);
    const clanLv = Math.max(0, Math.trunc(finite(clan.lv)));
    const currentLuck = Math.max(0, finite(clan.luck));
    if (!hasClan || clanLv < 1) {
      throw new CoreError('COMMAND_PRECONDITION', '尚未立族，无法请族人协防');
    }
    if (currentLuck < CAVE_CLAN_DISPATCH_LUCK_COST) {
      throw new CoreError(
        'COMMAND_PRECONDITION',
        `族运不足 ${CAVE_CLAN_DISPATCH_LUCK_COST}，无法请族人协防`,
      );
    }
  }
  const success = succeeded ?? ctx.rng.next() < caveDisasterChance(ctx, disaster);
  const facilityDefs = caveFacilityDefinitions(ctx);
  let facilityLost: CaveDisasterSettlement['facilityLost'] = null;
  let foundationReward = 0;
  let daotraceGained = 0;
  let daotraceId: string | null = null;
  let hpLost = 0;

  if (success) {
    foundationReward = Math.max(
      0,
      round(disaster.foundationReward ?? (cave.grade + 1) * 200 * Math.max(1, disaster.severity)),
    );
    cave.foundation += foundationReward;
    cave.disastersSurvived += 1;
    const trace = requireDaotrace(ctx.s);
    daotraceId =
      disaster.dao.find((id) => id === trace.main) ??
      disaster.dao.find((id) => id === trace.sub) ??
      trace.main;
    if (daotraceId) {
      const reward = Math.max(
        0,
        round(disaster.daotraceReward ?? (cave.grade + 1) * 10 + disaster.severity * 5),
      );
      daotraceGained = gainDaotrace(ctx, daotraceId, reward);
    }
  } else {
    const target = Object.keys(cave.facilities)
      .sort()
      .find((id) => levelOf(cave.facilities[id]) > 0);
    if (target) {
      const value = cave.facilities[target];
      const before = levelOf(value);
      const after = before - 1;
      if (typeof value === 'number') cave.facilities[target] = after;
      else {
        const facility = record(value);
        if ('level' in facility) facility.level = after;
        else facility.lv = after;
        cave.facilities[target] = facility;
      }
      facilityLost = {
        id: target,
        name: nameOf(target, facilityDefs),
        levelBefore: before,
        levelAfter: after,
      };
    }
    const viewRef = gameView(ctx.s);
    const hpMax = Math.max(1, finite(viewRef.hpMax, 100));
    const lossRate = Math.max(0.25, Math.min(0.6, disaster.lossRate ?? 0.3));
    const rawHpLost = Math.max(1, round(hpMax * lossRate));
    if (dispatch === 'clan' && rawHpLost > 0) {
      const clan = record(viewRef.clan);
      clan.luck = Math.max(0, finite(clan.luck) - CAVE_CLAN_DISPATCH_LUCK_COST);
      viewRef.clan = clan;
      hpLost = Math.max(1, round(rawHpLost * (1 - CAVE_CLAN_DISPATCH_HP_REDUCTION)));
    } else {
      hpLost = rawHpLost;
    }
    viewRef.hp = Math.max(1, finite(viewRef.hp, hpMax) - hpLost);
  }

  cave.disaster.dueYear = ctx.s.meta.year + cavePeriod(cave.grade);
  cave.disaster.warned = false;
  cave.disaster.activeId = null;
  save(ctx, cave);
  const clanNote = dispatch === 'clan' && !success ? '（族人协防减半气血损失）' : '';
  ctx.emit({
    type: 'log',
    text: success
      ? `渡过${disaster.name}：底蕴 +${foundationReward}${daotraceId ? `，道痕 +${daotraceGained}` : ''}。下次地灾为 ${cave.disaster.dueYear} 年。`
      : `未能渡过${disaster.name}：${facilityLost ? `${facilityLost.name}损 1 级，` : ''}气血 −${hpLost}${clanNote}。下次地灾为 ${cave.disaster.dueYear} 年。`,
    cls: success ? 'good' : 'danger',
    cat: success ? 'cult' : 'story',
  });
  return {
    disaster,
    success,
    foundationReward,
    daotraceId,
    daotraceGained,
    facilityLost,
    hpLost,
    disastersSurvived: cave.disastersSurvived,
    dueYear: cave.disaster.dueYear,
  };
}

export function plantCave(ctx: CmdCtx, plantId: string, count: number): CavePlantResult {
  const id = String(plantId ?? '').trim();
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '灵植编号不能为空');
  if (!Number.isSafeInteger(count) || count <= 0 || count > 9999) {
    throw new CoreError('COMMAND_PRECONDITION', '种植数量须为 1~9999 的整数');
  }
  const definitions = cavePlantDefinitions(ctx);
  const definition = definitions.find((row) => row.id === id);
  const material = rows(ctx.c.MATERIAL_EXT).some((row) => row.id === id);
  if (!definition && !material) {
    throw new CoreError('COMMAND_PRECONDITION', `内容表未定义灵植种源：${id}`);
  }
  const seed = record(definition?.seed);
  const seedId = String(definition?.seedId ?? definition?.seed ?? seed.id ?? id);
  const view = gameView(ctx.s);
  const bag = record(view.bagMat);
  const available = Math.max(0, Math.trunc(finite(bag[seedId])));
  if (available < count) {
    throw new CoreError(
      'COMMAND_PRECONDITION',
      `种源不足（${seedId}需 ${count}，现有 ${available}）`,
    );
  }
  const cave = requireCave(ctx.s);
  const before = Math.max(0, Math.trunc(finite(cave.plants[id])));
  const limit = plantLimit(definition);
  if (before + count > limit) {
    throw new CoreError('COMMAND_PRECONDITION', `灵植种植上限为 ${limit}`);
  }
  bag[seedId] = available - count;
  view.bagMat = bag;
  cave.plants[id] = before + count;
  save(ctx, cave);
  ctx.emit({
    type: 'log',
    text: `种下${nameOf(id, definitions)}×${count}，消耗种源 ${seedId}×${count}。`,
    cls: 'good',
    cat: 'cult',
  });
  return { plantId: id, seedId, seedSpent: count, planted: count, total: cave.plants[id]! };
}

export function harvestCave(ctx: CmdCtx): CaveHarvestResult {
  const cave = requireCave(ctx.s);
  const definitions = cavePlantDefinitions(ctx);
  const materials = rows(ctx.c.MATERIAL_EXT);
  const items: CaveHarvestItem[] = Object.entries(cave.plants)
    .map(([plantId, rawCount]) => {
      const count = Math.max(0, Math.trunc(finite(rawCount)));
      const definition = definitions.find((row) => row.id === plantId);
      const harvest = record(definition?.harvest);
      const itemId = String(definition?.itemId ?? definition?.produce ?? harvest.id ?? plantId);
      const perPlant = firstFinite(definition?.harvestYield, harvest.count, harvest.yield);
      const harvested = count * Math.max(1, perPlant ?? 2);
      return {
        plantId,
        itemId,
        name: nameOf(itemId, materials, nameOf(plantId, definitions)),
        count: harvested,
      };
    })
    .filter((item) => item.count > 0);
  if (!items.length) throw new CoreError('COMMAND_PRECONDITION', '没有可收获的灵植');
  const view = gameView(ctx.s);
  const bag = record(view.bagMat);
  for (const item of items)
    bag[item.itemId] = Math.max(0, Math.trunc(finite(bag[item.itemId]))) + item.count;
  view.bagMat = bag;
  cave.plants = {};
  save(ctx, cave);
  const text = items.map((item) => `${item.name}×${item.count}`).join('、');
  ctx.emit({ type: 'log', text: `收获灵植：${text}。`, cls: 'good', cat: 'cult' });
  return { items, harvested: items.reduce((sum, item) => sum + item.count, 0) };
}
