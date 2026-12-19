import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, n, num, rec } from './base.ts';

/**
 * 世界因果簿（`worldLedger`，v1.2 A2 / C1 / M2）。
 *
 * 记录试点地区与核心熟人的结构化因果：时间、地点、参与者/灵兽、事件类型、实际结果。
 * 允许大体量，但必须有界：
 *   · 明细窗口只留最近 `DETAIL_WINDOW_YEARS` 年（与 `timedDone` 的 3 年清理窗口同口径）；
 *   · 超窗明细在月结时按年折叠为摘要行，摘要永久保留；
 *   · 折叠幂等、确定性，不依赖前端触发；不消耗 RNG。
 *
 * 只加键不升 `STATE_VERSION`：旧档没有 `worldLedger` 键时读空默认。
 */

export const LEDGER_VERSION = 1;
export const DETAIL_WINDOW_YEARS = 3;
export const MAX_DETAIL_ENTRIES = 400;
export const MAX_SUMMARY_LINES_PER_YEAR = 80;

export interface LedgerEntry {
  id: string;
  year: number;
  month: number;
  turn: number;
  kind: string;
  region?: string;
  place?: string;
  actorIds?: string[];
  beastId?: string;
  summary: string;
  data?: Record<string, unknown>;
}

export interface LedgerYearSummary {
  year: number;
  lines: string[];
}

export interface WorldLedger {
  version: number;
  detail: LedgerEntry[];
  summaries: Record<string, LedgerYearSummary>;
}

export interface LedgerEntryInput {
  id?: string;
  kind: string;
  region?: string;
  place?: string;
  actorIds?: string[];
  beastId?: string;
  summary: string;
  data?: Record<string, unknown>;
}

export interface WorldLedgerView {
  version: number;
  detail: LedgerEntry[];
  summaries: LedgerYearSummary[];
  years: number[];
  /** 按地区汇总的最近状态（给舆图印标与悬停提示用）。 */
  regions: Record<string, { lastYear: number; lastMonth: number; lines: string[] }>;
  windowYears: number;
}

function emptyLedger(): WorldLedger {
  return { version: LEDGER_VERSION, detail: [], summaries: {} };
}

function cleanEntry(raw: unknown): LedgerEntry | null {
  const row = rec(raw);
  if (typeof row.id !== 'string' || !row.id || typeof row.summary !== 'string') return null;
  const entry: LedgerEntry = {
    id: row.id,
    year: num(row.year),
    month: num(row.month),
    turn: num(row.turn),
    kind: String(row.kind ?? 'note'),
    summary: row.summary,
  };
  if (typeof row.region === 'string' && row.region) entry.region = row.region;
  if (typeof row.place === 'string' && row.place) entry.place = row.place;
  if (Array.isArray(row.actorIds)) entry.actorIds = row.actorIds.map(String);
  if (typeof row.beastId === 'string' && row.beastId) entry.beastId = row.beastId;
  if (row.data && typeof row.data === 'object' && !Array.isArray(row.data)) {
    entry.data = rec(row.data);
  }
  return entry;
}

/** 读档容错：缺键 / 坏形状一律补空默认（旧档兼容，不改写状态）。 */
export function readLedger(view: Record<string, unknown>): WorldLedger {
  const raw = rec(view.worldLedger);
  if (!raw || num(raw.version) < 1) return emptyLedger();
  const detail = arr(raw.detail)
    .map(cleanEntry)
    .filter((entry): entry is LedgerEntry => !!entry);
  const summaries: Record<string, LedgerYearSummary> = {};
  for (const [year, value] of Object.entries(rec(raw.summaries))) {
    const row = rec(value);
    const lines = arr(row.lines)
      .filter((line): line is string => typeof line === 'string' && !!line)
      .slice(0, MAX_SUMMARY_LINES_PER_YEAR);
    summaries[year] = { year: num(row.year, Number(year)), lines };
  }
  return { version: LEDGER_VERSION, detail, summaries };
}

function writeLedger(ctx: CmdCtx, ledger: WorldLedger): void {
  gameView(ctx.s).worldLedger = ledger;
}

function sortEntries(entries: LedgerEntry[]): LedgerEntry[] {
  return [...entries].sort(
    (a, b) =>
      a.year - b.year ||
      a.month - b.month ||
      a.turn - b.turn ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

function entryId(ctx: CmdCtx, input: LedgerEntryInput): string {
  if (input.id) return input.id;
  const meta = ctx.s.meta;
  const actor = input.actorIds?.length
    ? input.actorIds.join('+')
    : (input.place ?? input.region ?? '');
  return `${meta.year}:${meta.month}:${input.kind}:${actor}:${input.summary.slice(0, 12)}`;
}

/**
 * 追加一条因果明细。幂等（同 id 不重复写）；黄金对照（contentDraw:false）不写。
 * 写入后不在此处折叠——折叠统一由 `foldLedger` 在月结执行。
 */
export function appendLedger(ctx: CmdCtx, input: LedgerEntryInput): boolean {
  if (ctx.contentDraw === false) return false;
  const ledger = readLedger(gameView(ctx.s));
  const id = entryId(ctx, input);
  if (ledger.detail.some((entry) => entry.id === id)) return false;
  const summaryAlready = Object.values(ledger.summaries).some((row) =>
    row.lines.includes(input.summary),
  );
  if (summaryAlready && !input.id) return false;
  const meta = ctx.s.meta;
  const entry: LedgerEntry = {
    id,
    year: meta.year,
    month: meta.month,
    turn: meta.turn,
    kind: input.kind,
    summary: input.summary,
  };
  if (input.region) entry.region = input.region;
  if (input.place) entry.place = input.place;
  if (input.actorIds?.length) entry.actorIds = [...input.actorIds];
  if (input.beastId) entry.beastId = input.beastId;
  if (input.data) entry.data = input.data;
  ledger.detail = sortEntries([...ledger.detail, entry]);
  // 硬上限兜底：即便折叠尚未触发，明细也不会无界增长（丢最旧）。
  if (ledger.detail.length > MAX_DETAIL_ENTRIES) {
    ledger.detail = ledger.detail.slice(ledger.detail.length - MAX_DETAIL_ENTRIES);
  }
  writeLedger(ctx, ledger);
  return true;
}

function summaryLineOf(entry: LedgerEntry): string {
  return entry.summary;
}

/**
 * 按年折叠：把 `year < currentYear - windowYears` 的明细折成摘要行并移出明细窗口。
 * 幂等：已折叠过的年份再跑一次结果不变；确定性：只按年份/月/ID 排序，不掷骰。
 */
export function foldLedger(
  ledger: WorldLedger,
  currentYear: number,
): { ledger: WorldLedger; folded: number } {
  const floor = currentYear - DETAIL_WINDOW_YEARS;
  const expired = ledger.detail.filter((entry) => entry.year < floor);
  if (!expired.length) return { ledger, folded: 0 };
  const summaries: Record<string, LedgerYearSummary> = { ...ledger.summaries };
  for (const entry of sortEntries(expired)) {
    const key = String(entry.year);
    const current = summaries[key] ?? { year: entry.year, lines: [] };
    const line = summaryLineOf(entry);
    if (!current.lines.includes(line) && current.lines.length < MAX_SUMMARY_LINES_PER_YEAR) {
      current.lines = [...current.lines, line];
    }
    summaries[key] = current;
  }
  const detail = ledger.detail.filter((entry) => entry.year >= floor);
  return { ledger: { version: LEDGER_VERSION, detail, summaries }, folded: expired.length };
}

export function foldWorldLedger(ctx: CmdCtx): number {
  if (ctx.contentDraw === false) return 0;
  const ledger = readLedger(gameView(ctx.s));
  const { ledger: next, folded } = foldLedger(ledger, ctx.s.meta.year);
  if (folded > 0) writeLedger(ctx, next);
  return folded;
}

/** 只读视图：供恩怨簿 / 年谱 / 舆图印标使用（纯展示，零 RNG）。 */
export function worldLedgerView(view: Record<string, unknown>): WorldLedgerView {
  const ledger = readLedger(view);
  const detail = sortEntries(ledger.detail);
  const summaries = Object.values(ledger.summaries).sort((a, b) => a.year - b.year);
  const years = [
    ...new Set([...summaries.map((row) => row.year), ...detail.map((row) => row.year)]),
  ].sort((a, b) => a - b);
  const regions: Record<string, { lastYear: number; lastMonth: number; lines: string[] }> = {};
  for (const entry of detail) {
    const region = entry.region ?? '';
    if (!region) continue;
    const current = regions[region] ?? { lastYear: 0, lastMonth: 0, lines: [] };
    if (
      entry.year > current.lastYear ||
      (entry.year === current.lastYear && entry.month >= current.lastMonth)
    ) {
      current.lastYear = entry.year;
      current.lastMonth = entry.month;
    }
    if (!current.lines.includes(entry.summary)) current.lines.push(entry.summary);
    regions[region] = current;
  }
  return {
    version: ledger.version,
    detail,
    summaries,
    years,
    regions,
    windowYears: DETAIL_WINDOW_YEARS,
  };
}

/** 某一年（含折叠摘要 + 明细窗口内事实）的只读年谱条目。 */
export function ledgerYearLines(view: Record<string, unknown>, year: number): string[] {
  const ledger = readLedger(view);
  const lines: string[] = [];
  const summary = ledger.summaries[String(year)];
  if (summary) lines.push(...summary.lines);
  for (const entry of sortEntries(ledger.detail)) {
    if (entry.year === year && !lines.includes(entry.summary)) lines.push(entry.summary);
  }
  return lines;
}

export function ledgerOf(view: Record<string, unknown>): LedgerEntry[] {
  return sortEntries(readLedger(view).detail);
}

/** 当前活跃人口：已结识且未坐化（或未确认坐化）的人物计数，用于性能采样与空城守护。 */
export function activePopulation(view: Record<string, unknown>): number {
  return Object.values(rec(view.npcs)).filter((npc) => rec(npc).met && rec(npc).alive !== false)
    .length;
}

/** 存档体积诊断（性能采样用）：因果簿序列化后的字节数。 */
export function ledgerBytes(view: Record<string, unknown>): number {
  return JSON.stringify(readLedger(view)).length;
}

export function ledgerSize(view: Record<string, unknown>): {
  detail: number;
  summaryLines: number;
} {
  const ledger = readLedger(view);
  const summaryLines = Object.values(ledger.summaries).reduce(
    (sum, row) => sum + n(row.lines.length),
    0,
  );
  return { detail: ledger.detail.length, summaryLines };
}
