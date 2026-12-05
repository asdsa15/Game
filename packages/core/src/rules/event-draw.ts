// 事件抽取：把内容表里已写好的 EVENTS 接进月末触发管道。
//
// B0 之前：EVENTS 60 条（good 30 / risk 30，含 39 条无 `when` 的通用事件）
// 只有 `lastEventId` 等字段初始化为 null，内核没有写入端 —— 玩家永远遇不到。
// 这里只补"按 `when` 过滤 → 抽一条 → 结算 `eff` → 写既有字段"，零存档契约改动。
import type { CmdCtx } from '../engine/ctx.ts';
import { arr, n, rec, set, v, vn } from './base.ts';
import { applyEffect, hasShen, log } from './world.ts';
import { seasonFactors } from './season.ts';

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

/**
 * 抽一条事件并结算。
 * 写 `lastEventId` / `lastEventText` / `lastEventAfter`，`eventStreak` 记连续同类次数，
 * `eff` 走既有 `applyEffect` 结算（含 fame / stones / hp / ruinClue / flag / followers…）。
 * 候选为空返回 null。
 */
export function drawEvent(ctx: CmdCtx): string | null {
  // 内容抽取开关（方案 B §3.6）：黄金样本对照时关闭，避免有意的抽取行为改变旧引擎基线。
  if (ctx.contentDraw === false) return null;
  const pool = eventPool(ctx, arr(ctx.c.EVENTS));
  if (!pool.length) return null;
  // 季节系数调制遇到事件的概率：候选非空也只按 encounter 系数概率真正触发。
  const chance = Math.min(1, seasonFactors(ctx.s.meta).encounter * 0.6);
  if (ctx.rng.next() > chance) return null;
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
  return pick.id;
}
