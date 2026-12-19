// 事件抽取：把内容表里已写好的 EVENTS 接进月末触发管道。
//
// B0 之前：EVENTS 60 条（good 30 / risk 30，含 39 条无 `when` 的通用事件）
// 只有 `lastEventId` 等字段初始化为 null，内核没有写入端 —— 玩家永远遇不到。
// 这里只补"按 `when` 过滤 → 抽一条 → 结算 `eff` → 写既有字段"，零存档契约改动。
// v1.2 C3：增加定长 10 条 `recentEventIds` 环形队列、同主题连二换题、连续无新内容
// 优先未见过条目与无候选原因统计（全部走既有字段 + 只加键，不消耗额外 RNG）。
import type { CmdCtx } from '../engine/ctx.ts';
import { arr, n, rec, set, v, vn } from './base.ts';
import { applyEffect, hasShen, log } from './world.ts';
import { seasonFactors } from './season.ts';

export const RECENT_EVENT_WINDOW = 10;
export const SEEN_EVENT_CAP = 80;
export const NO_NEW_PREFER_AFTER = 3;

interface EventRow {
  id: string;
  name?: string;
  kind?: string;
  path?: string;
  followers?: number;
  text?: string;
  after?: string;
  log?: string;
  eff?: Record<string, unknown>;
  when?: {
    minRealm?: number;
    maxRealm?: number;
    place?: string;
    needSect?: boolean;
    needTemple?: boolean;
    flag?: string;
  };
}

export interface EventDrawStats {
  draws: number;
  chanceMiss: number;
  noPool: number;
  repeatBlocked: number;
  unseenPicks: number;
  noNewStreak: number;
  seen: string[];
}

function emptyStats(): EventDrawStats {
  return {
    draws: 0,
    chanceMiss: 0,
    noPool: 0,
    repeatBlocked: 0,
    unseenPicks: 0,
    noNewStreak: 0,
    seen: [],
  };
}

function readStats(view: Record<string, unknown>): EventDrawStats {
  const raw = rec(view.eventDrawStats);
  const base = emptyStats();
  return {
    draws: n(raw.draws, base.draws),
    chanceMiss: n(raw.chanceMiss, base.chanceMiss),
    noPool: n(raw.noPool, base.noPool),
    repeatBlocked: n(raw.repeatBlocked, base.repeatBlocked),
    unseenPicks: n(raw.unseenPicks, base.unseenPicks),
    noNewStreak: n(raw.noNewStreak, base.noNewStreak),
    seen: arr(raw.seen)
      .filter((id): id is string => typeof id === 'string')
      .slice(-SEEN_EVENT_CAP),
  };
}

/** 当前境界序号（仙道 xRealm / 神道 pillar），与 `when.minRealm/maxRealm` 同一口径。 */
function realmRank(ctx: CmdCtx): number {
  const cultivate = rec(ctx.s.domains.cultivate);
  return Math.max(n(cultivate.xRealm, 0), n(cultivate.pillar, 0));
}

/** 玩家是否已入宗门（`sect` 域非空且有职级）。 */
function inSect(ctx: CmdCtx): boolean {
  const sect = v(ctx).sect;
  return !!sect && n(rec(sect).rank) > 0;
}

/** 玩家是否已立庙（`miaoSites` 为已立庙计数）。 */
function hasTemple(ctx: CmdCtx): boolean {
  return n(v(ctx).miaoSites) > 0;
}

/** 按 `when` 过滤出当前可遇的事件池。 */
function eventPool(ctx: CmdCtx, rows: readonly unknown[]): EventRow[] {
  const realm = realmRank(ctx);
  const place = String(v(ctx).place ?? '');
  const out: EventRow[] = [];
  for (const row of rows) {
    const event = rec(row) as unknown as EventRow;
    if (!event.id) continue;
    const when = event.when ?? {};
    if (when.minRealm !== undefined && realm < when.minRealm) continue;
    if (when.maxRealm !== undefined && realm > when.maxRealm) continue;
    if (when.place && when.place !== place) continue;
    if (when.needSect !== undefined && when.needSect !== inSect(ctx)) continue;
    if (when.needTemple !== undefined && when.needTemple !== hasTemple(ctx)) continue;
    if (when.flag && !n(rec(v(ctx).flags)[when.flag])) continue;
    // path：xian 事件只在仙道出现，shen 事件只在神道出现，未标则通用。
    if (event.path === 'xian' && hasShen(ctx)) continue;
    if (event.path === 'shen' && !hasShen(ctx)) continue;
    out.push(event);
  }
  return out;
}

/** 事件主题（来自 EVENT_THEMES 表；缺表/未登记返回空串）。 */
function themeOf(ctx: CmdCtx, eventId: string): string {
  const themes = arr(ctx.c.EVENT_THEMES).map(rec);
  const hit = themes.find((row) => row.table === 'EVENTS' && row.sourceId === eventId);
  return String(hit?.theme ?? '');
}

function recentIdsOf(view: Record<string, unknown>): string[] {
  return arr(view.recentEventIds)
    .filter((id): id is string => typeof id === 'string')
    .slice(-RECENT_EVENT_WINDOW);
}

/**
 * 抽一条事件并结算。
 * 写 `lastEventId` / `lastEventText` / `lastEventAfter`，`eventStreak` 记连续同类次数，
 * `eff` 走既有 `applyEffect` 结算（含 fame / stones / hp / ruinClue / flag / followers…）。
 * 候选为空返回 null（并记 `noPool` 统计，安静结束）。
 */
export function drawEvent(ctx: CmdCtx): string | null {
  // 内容抽取开关（方案 B §3.6）：黄金样本对照时关闭，避免有意的抽取行为改变旧引擎基线。
  if (ctx.contentDraw === false) return null;
  const view = v(ctx);
  const stats = readStats(view);
  const fullPool = eventPool(ctx, arr(ctx.c.EVENTS));
  if (!fullPool.length) {
    set(ctx, 'eventDrawStats', { ...stats, noPool: stats.noPool + 1 });
    return null;
  }
  // 季节系数调制遇到事件的概率：候选非空也只按 encounter 系数概率真正触发。
  const chance = Math.min(1, seasonFactors(ctx.s.meta).encounter * 0.6);
  if (ctx.rng.next() > chance) {
    set(ctx, 'eventDrawStats', { ...stats, chanceMiss: stats.chanceMiss + 1 });
    return null;
  }

  const recent = recentIdsOf(view);
  const recentSet = new Set(recent);
  // 同主题连续两次后换题：最近两条主题相同且池里有别的主题时，本轮避开该主题。
  const recentThemes = recent.slice(-2).map((id) => themeOf(ctx, id));
  const repeatedTheme =
    recentThemes.length === 2 && recentThemes[0] && recentThemes[0] === recentThemes[1]
      ? recentThemes[0]!
      : '';
  let pool = fullPool;
  let repeatBlocked = 0;
  if (repeatedTheme) {
    const otherTheme = pool.filter((event) => themeOf(ctx, event.id) !== repeatedTheme);
    if (otherTheme.length) {
      repeatBlocked = pool.length - otherTheme.length;
      pool = otherTheme;
    }
  }
  // 连续多次没抽到新内容时，优先未见过条目。
  const unseen = pool.filter((event) => !stats.seen.includes(event.id));
  let preferredUnseen = false;
  if (stats.noNewStreak >= NO_NEW_PREFER_AFTER && unseen.length) {
    pool = unseen;
    preferredUnseen = true;
  }
  // 最近 10 条不重复：仍有可选时剔除已出现过的 id。
  const fresh = pool.filter((event) => !recentSet.has(event.id));
  if (fresh.length) pool = fresh;
  else if (pool.length > 1) repeatBlocked = pool.length - 1; // 全是旧条目：只记统计，不空转

  const pick = pool[Math.floor(ctx.rng.next() * pool.length)]!;
  const streak = vn(ctx, 'eventStreak');
  set(ctx, 'lastEventId', pick.id);
  set(ctx, 'lastEventText', pick.text ?? '');
  set(ctx, 'lastEventAfter', pick.after ?? '');
  set(ctx, 'eventStreak', streak + 1);
  // 前端 `buildEncounterModel` 的事件块读 `legacy.event`（已解析对象），
  // 这里按其期望形状写入（id/name/text/after），使抽到的事件真正出现在面板上。
  set(ctx, 'event', { id: pick.id, name: pick.name, text: pick.text, after: pick.after });
  if (pick.eff) applyEffect(ctx, pick.eff);
  log(ctx, pick.log || pick.after || pick.name || '途中遇事。', '', 'story');

  const isNew = !stats.seen.includes(pick.id);
  const seen = isNew ? [...stats.seen, pick.id].slice(-SEEN_EVENT_CAP) : stats.seen;
  set(ctx, 'recentEventIds', [...recent, pick.id].slice(-RECENT_EVENT_WINDOW));
  set(ctx, 'eventDrawStats', {
    draws: stats.draws + 1,
    chanceMiss: stats.chanceMiss,
    noPool: stats.noPool,
    repeatBlocked: stats.repeatBlocked + repeatBlocked,
    unseenPicks: stats.unseenPicks + (isNew || preferredUnseen ? 1 : 0),
    noNewStreak: isNew ? 0 : stats.noNewStreak + 1,
    seen,
  });
  return pick.id;
}

/** 只读：当前去重环与无候选原因统计（巡检/测试用）。 */
export function eventDrawStatsView(view: Record<string, unknown>): {
  recentEventIds: string[];
  stats: EventDrawStats;
} {
  return { recentEventIds: recentIdsOf(view), stats: readStats(view) };
}
