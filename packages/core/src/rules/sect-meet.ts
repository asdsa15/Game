import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, n, num, rec } from './base.ts';
import { computePower, positionRank } from './combat-model.ts';
import { readFocus } from './world-focus.ts';
import { writeStoryOutcome } from './timed.ts';

/**
 * 宗门大比 · 玩家手动参赛（v1.2 D2）。
 *
 * 快玩路线仍走 `timed.ts` 的 `go`（声望 +8 / 贡献 +10）；这里只接手「亲自上场」：
 *   · 对手与数值确定性固化进 `sectMeet`（只加键，不升 STATE_VERSION），跨场中断续战不刷新对手；
 *   · 全程走 `combat-practice.ts` 演武隔离，绝不触发普通败北死亡；
 *   · 首战胜利贡献 +15；可押 10 石再战一次（胜 +25 / 败 +5），严防重领、重押；
 *   · 结算写入 `lastStoryOutcome`、因果簿与 `sect.meetRecords`，供恩怨簿 / 年谱 / 赛后回访回看。
 */

export const SECT_MEET_FIRST_WIN_CONTRIB = 15;
export const SECT_MEET_RETRY_COST = 10;
export const SECT_MEET_RETRY_WIN_CONTRIB = 25;
export const SECT_MEET_RETRY_LOSE_CONTRIB = 5;
export const SECT_MEET_FOE_FAVOR = 2;
export const SECT_MEET_RECORD_CAP = 12;

export type SectMeetResult = 'win' | 'lose';

export interface SectMeetRun {
  year: number;
  month: number;
  opponentId: string;
  opponentName: string;
  /** 固化对手数值：中断续战、押注再战都复用它，绝不刷新。 */
  foe: Record<string, unknown>;
  results: SectMeetResult[];
  paidRetry: boolean;
  ended: boolean;
  startedTurn: number;
}

export interface SectMeetView {
  active: boolean;
  opponentId: string;
  opponentName: string;
  results: SectMeetResult[];
  paidRetry: boolean;
  ended: boolean;
  /** 尚未打完的第一战（曾退出演武，可免费续战）。 */
  resumableFirst: boolean;
  /** 已押注但未打完的再战（可免费续战）。 */
  resumableRetry: boolean;
  /** 首战已了，尚未押注，可押 10 石再战一次（同月有效）。 */
  canRetry: boolean;
  retryCost: number;
}

function hash32(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function npcRows(content: Readonly<Record<string, unknown>>): Record<string, unknown>[] {
  return [...arr(content.NPC_POOL), ...arr(content.NPC_EXT)].map(rec);
}

function npcNameOf(content: Readonly<Record<string, unknown>>, id: string): string {
  const row = npcRows(content).find((item) => item.id === id);
  return String(row?.name ?? id);
}

export function readSectMeetRun(view: Record<string, unknown>): SectMeetRun | null {
  const raw = rec(view.sectMeet);
  if (typeof raw.opponentId !== 'string' || !raw.opponentId) return null;
  const foe = rec(raw.foe);
  if (!Object.keys(foe).length) return null;
  const results = arr(raw.results)
    .map(String)
    .filter((item): item is SectMeetResult => item === 'win' || item === 'lose');
  return {
    year: num(raw.year),
    month: num(raw.month),
    opponentId: raw.opponentId,
    opponentName: String(raw.opponentName ?? raw.opponentId),
    foe,
    results: results.slice(0, 2),
    paidRetry: raw.paidRetry === true,
    ended: raw.ended === true,
    startedTurn: num(raw.startedTurn),
  };
}

function writeSectMeetRun(ctx: CmdCtx, run: SectMeetRun | null): void {
  const event = rec(ctx.s.domains.event);
  if (run) {
    ctx.s.domains.event = { ...event, sectMeet: run };
    return;
  }
  if (!('sectMeet' in event)) return;
  const next = { ...event };
  delete next.sectMeet;
  ctx.s.domains.event = next;
}

export function clearSectMeetRun(ctx: CmdCtx): void {
  writeSectMeetRun(ctx, null);
}

/** 确定性挑对手：优先从当年大比备战名单里取在世人物，否则回落青岳本地人物。 */
export function sectMeetOpponent(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): { id: string; name: string } | null {
  const year = n(view.year);
  const npcs = rec(view.npcs);
  const alive = (id: string) => {
    const saved = rec(npcs[id]);
    return saved.alive !== false && rec(saved.life).state !== 'fallen';
  };
  const slot = readFocus(view).slots.find(
    (item) =>
      item.kind === 'sect_meet' && item.deadlineYear === year && (item.roster?.length ?? 0) > 0,
  );
  const pool = (slot?.roster ?? [])
    .filter((id) => id.length > 0 && alive(id))
    .sort((a, b) => hash32(`meet:${year}:${a}`) - hash32(`meet:${year}:${b}`) || (a < b ? -1 : 1));
  const fallback = npcRows(content)
    .map((row) => String(row.id ?? ''))
    .filter((id) => id && alive(id))
    .sort((a, b) => hash32(`meet:${year}:${a}`) - hash32(`meet:${year}:${b}`) || (a < b ? -1 : 1));
  const id = pool[0] ?? fallback[0];
  if (!id) return null;
  return { id, name: npcNameOf(content, id) };
}

function foeOf(ctx: CmdCtx, opponentId: string, opponentName: string): Record<string, unknown> {
  const seed = hash32(`meet-foe:${ctx.s.meta.year}:${opponentId}`);
  const powerBase = Math.max(1, Math.round(computePower(ctx) * 0.9));
  const power = Math.max(1, powerBase + (seed % 7) - 3);
  const hp = Math.max(80, Math.round(60 + power * 0.8));
  const styles = ['sword', 'body', 'five'];
  const elements = ['metal', 'wood', 'water', 'fire', 'earth'];
  return {
    name: opponentName,
    rank: Math.max(0, positionRank(ctx) + (seed % 3 === 0 ? 1 : 0)),
    power,
    hp,
    hpMax: hp,
    trait: seed % 2 === 0 ? 'veteran' : 'normal',
    style: styles[seed % styles.length],
    el: elements[(seed >>> 3) % elements.length],
  };
}

export interface SectMeetFight {
  foe: Record<string, unknown>;
  retry: boolean;
}

/** 亲自上场：首次建立固化对手；曾中途退出则原对手原数值续战。 */
export function prepareSectMeetEnter(ctx: CmdCtx): SectMeetFight | null {
  const view = gameView(ctx.s);
  const run = readSectMeetRun(view);
  if (run && !run.ended) {
    if (run.results.length === 0) return { foe: run.foe, retry: false };
    return null;
  }
  const opponent = sectMeetOpponent(view, ctx.c);
  if (!opponent) return null;
  const next: SectMeetRun = {
    year: ctx.s.meta.year,
    month: ctx.s.meta.month,
    opponentId: opponent.id,
    opponentName: opponent.name,
    foe: foeOf(ctx, opponent.id, opponent.name),
    results: [],
    paidRetry: false,
    ended: false,
    startedTurn: ctx.s.meta.turn,
  };
  writeSectMeetRun(ctx, next);
  return { foe: next.foe, retry: false };
}

/** 押 10 石再战：已押注但中途退出则免费续战，绝不重复扣费。 */
export function prepareSectMeetRetry(
  ctx: CmdCtx,
): { ok: true; fight: SectMeetFight } | { ok: false; reason: string } {
  const view = gameView(ctx.s);
  const run = readSectMeetRun(view);
  if (!run || run.ended || run.results.length !== 1) {
    return { ok: false, reason: '眼下没有可再战的大比' };
  }
  if (run.paidRetry) return { ok: true, fight: { foe: run.foe, retry: true } };
  if (n(view.stones) < SECT_MEET_RETRY_COST) {
    return { ok: false, reason: `灵石不足（押 ${SECT_MEET_RETRY_COST} 石）` };
  }
  view.stones = n(view.stones) - SECT_MEET_RETRY_COST;
  const book = rec(view.ledger);
  const expense = arr(book.expense);
  expense.push({ label: '大比再战押注', amount: SECT_MEET_RETRY_COST });
  book.expense = expense;
  view.ledger = book;
  run.paidRetry = true;
  writeSectMeetRun(ctx, run);
  return { ok: true, fight: { foe: run.foe, retry: true } };
}

function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'story' });
}

function pushMeetRecord(ctx: CmdCtx, record: Record<string, unknown>): void {
  const view = gameView(ctx.s);
  const sect = rec(view.sect);
  const rows = arr(sect.meetRecords).map(rec);
  rows.push(record);
  sect.meetRecords = rows.slice(-SECT_MEET_RECORD_CAP);
  view.sect = sect;
}

/** 演武结算回钩：胜/负落结果；exit 已由快照还原，这里不做事。 */
export function settleSectMeetCombat(ctx: CmdCtx, outcome: 'win' | 'lose' | 'exit'): boolean {
  if (outcome === 'exit') return false;
  const view = gameView(ctx.s);
  const run = readSectMeetRun(view);
  if (!run || run.ended) return false;
  const retry = run.paidRetry && run.results.length === 1;
  if (!retry && run.results.length >= 1) return false;
  if (run.results.length >= 2) return false;
  run.results.push(outcome);
  if (retry) run.ended = true;

  const contrib = retry
    ? outcome === 'win'
      ? SECT_MEET_RETRY_WIN_CONTRIB
      : SECT_MEET_RETRY_LOSE_CONTRIB
    : outcome === 'win'
      ? SECT_MEET_FIRST_WIN_CONTRIB
      : 0;
  const branchId = retry
    ? outcome === 'win'
      ? 'meet_retry_win'
      : 'meet_retry_lose'
    : outcome === 'win'
      ? 'meet_win'
      : 'meet_lose';
  const text = retry
    ? outcome === 'win'
      ? `再战一局，你压住了${run.opponentName}的起手。围观的人换了脸色。宗门贡献 +${contrib}。`
      : `押石再战，你仍旧没能在${run.opponentName}手下讨到便宜，但这一局没白打。宗门贡献 +${contrib}。`
    : outcome === 'win'
      ? `你在擂台上胜了${run.opponentName}。长老席上有人点了点头。宗门贡献 +${contrib}。`
      : `${run.opponentName}的招式比传闻里更稳。你走下擂台时，衣角还带着风。`;

  const deltas: Record<string, number> = {};
  if (contrib > 0) {
    const sect = rec(view.sect);
    sect.contrib = n(sect.contrib) + contrib;
    view.sect = sect;
    deltas.contrib = contrib;
  }
  const npcs = rec(view.npcs);
  const npc = rec(npcs[run.opponentId]);
  if (npcs[run.opponentId]) {
    const before = num(npc.fav);
    npc.fav = Math.max(0, Math.min(120, before + SECT_MEET_FOE_FAVOR));
    npcs[run.opponentId] = npc;
    view.npcs = npcs;
    if (npc.fav !== before) deltas.fav = num(npc.fav) - before;
  }
  pushMeetRecord(ctx, {
    year: run.year,
    month: run.month,
    mode: 'manual',
    opponentId: run.opponentId,
    opponentName: run.opponentName,
    result: outcome,
    branchId,
    retry,
    contrib,
    turn: ctx.s.meta.turn,
  });
  if (rec(view.timed).id === 'sect_meet') view.timed = null;
  writeSectMeetRun(ctx, run);
  writeStoryOutcome(ctx, {
    id: 'sect_meet',
    branchId,
    actorId: run.opponentId,
    text,
    deltas,
  });
  log(ctx, text, outcome === 'win' ? 'good' : '');
  return true;
}

/** 弃权/收手：只处理「已押注再战却中途退出」的收尾（按败计，贡献 +5），避免悬空扣费。 */
export function forfeitPaidRetry(ctx: CmdCtx): boolean {
  const run = readSectMeetRun(gameView(ctx.s));
  if (!run || run.ended || run.paidRetry === false || run.results.length !== 1) return false;
  return settleSectMeetCombat(ctx, 'lose');
}

export function sectMeetView(view: Record<string, unknown>): SectMeetView {
  const run = readSectMeetRun(view);
  if (!run) {
    return {
      active: false,
      opponentId: '',
      opponentName: '',
      results: [],
      paidRetry: false,
      ended: false,
      resumableFirst: false,
      resumableRetry: false,
      canRetry: false,
      retryCost: SECT_MEET_RETRY_COST,
    };
  }
  const sameMonth = run.year === n(view.year) && run.month === n(view.month);
  const resumableFirst = !run.ended && run.results.length === 0;
  const resumableRetry = !run.ended && run.paidRetry && run.results.length === 1;
  const canRetry =
    !run.ended &&
    sameMonth &&
    run.results.length === 1 &&
    !run.paidRetry &&
    n(view.stones) >= SECT_MEET_RETRY_COST;
  return {
    active: !run.ended,
    opponentId: run.opponentId,
    opponentName: run.opponentName,
    results: [...run.results],
    paidRetry: run.paidRetry,
    ended: run.ended,
    resumableFirst,
    resumableRetry,
    canRetry,
    retryCost: SECT_MEET_RETRY_COST,
  };
}

/** 快玩路线（赴会 / 连夜赶回）也留一条可追溯记录，供赛后回访与年谱。 */
export function recordSectMeetQuick(ctx: CmdCtx, branch: string): void {
  if (ctx.contentDraw === false) return;
  const contrib = branch === 'go' || branch === 'rush' ? 10 : 0;
  pushMeetRecord(ctx, {
    year: ctx.s.meta.year,
    month: ctx.s.meta.month,
    mode: 'quick',
    opponentId: '',
    opponentName: '',
    result: branch,
    branchId: branch,
    retry: false,
    contrib,
    turn: ctx.s.meta.turn,
  });
}

/** 年度大比历史（只读给纪事/测试对账）。 */
export function sectMeetRecords(view: Record<string, unknown>): Record<string, unknown>[] {
  return arr(rec(view.sect).meetRecords).map(rec);
}
