// 因果钩抽取：把内容表里已写好的 HOOKS 接进触发管道。
//
// B0 之前：HOOKS 12 条只有 `hookPending` / `hookSeen` / `hooksGiven` / `hooks`
// 初始化为空（create.ts），内核没有写入端 —— 玩家永远遇不到。
// 这里补"按 fromRank 门槛 → 按 due.kind 到期判定 → 授予一条"，
// 写入既有字段（`hookPending` 弹出待了断、`hooks` 进列表、`hooksGiven` 记账），
// 零存档契约改动。
//
// 注意：`claim` 的"接受/拒绝"结算是另一套独立系统（需新增 core 命令与
// HOOK_DEBUFF 写入逻辑），不在本文件内实现；本文件只负责把因果钩送到玩家面前。
import type { CmdCtx } from '../engine/ctx.ts';
import { arr, clamp, n, rec, set, v, vn } from './base.ts';
import { log } from './world.ts';
import { hpRatio } from './cultivate.ts';

interface HookRow {
  id: string;
  from?: string;
  fromRank?: number;
  given?: string;
  hint?: string;
  due?: { kind?: string; at?: number };
  claim?: {
    text?: string;
    want?: string;
    effect?: Record<string, unknown>;
    refuse?: { debuff?: string };
  };
}

/** hooks 列表里的运行时记录：在内容表字段之上多记授予年份/挂起/已了结标记。 */
interface HookRecord extends HookRow {
  grantedYear?: number;
  pending?: boolean;
  settled?: boolean;
}

/** 因果钩去重窗口（`hooksGiven` 已记 id，这里再兜一层滚动上限）。 */
const HOOK_SEEN_CAP = 24;

/** 当前境界序号（仙道 xRealm / 神道 pillar）。 */
function realmRank(ctx: CmdCtx): number {
  const cultivate = rec(ctx.s.domains.cultivate);
  return Math.max(n(cultivate.xRealm, 0), n(cultivate.pillar, 0));
}

/** 玩家是否虚弱（气血低于三成）—— 对应 `due.kind === 'weak'`。 */
function isWeak(ctx: CmdCtx): boolean {
  return hpRatio(ctx) < 0.3;
}

/** 是否已立果位（国危 `guowei` 只在有果位者身上到期）。 */
function hasGuowei(ctx: CmdCtx): boolean {
  const guowei = v(ctx).guowei;
  return !!guowei && !!rec(guowei).rank;
}

/** 因果钩是否到期：按 `due.kind` 五种判定。 */
function hookDue(ctx: CmdCtx, hook: HookRecord): boolean {
  const due = hook.due ?? {};
  switch (due.kind) {
    case 'realm':
      return realmRank(ctx) >= n(due.at, 0);
    case 'kill':
      return n(rec(v(ctx).tally).kill) >= n(due.at, 0);
    case 'year':
      // `at` = 授予后经过的年数：在 hooks 列表里记下授予年份，按差值判定。
      return (
        n(ctx.s.meta.year) - n(rec(hookRecord(ctx, hook.id)).grantedYear, n(ctx.s.meta.year)) >=
        n(due.at, 0)
      );
    case 'weak':
      return isWeak(ctx);
    case 'guowei':
      return hasGuowei(ctx);
    default:
      return false;
  }
}

/** 读某条因果钩在 hooks 列表里的运行时记录（含授予年份）。 */
function hookRecord(ctx: CmdCtx, id: string): HookRecord {
  return rec(
    arr(v(ctx).hooks).find((entry) => rec(entry).id === id) ?? {},
  ) as unknown as HookRecord;
}

/** 读当前 hooks 列表为强类型运行时记录。 */
function hookList(ctx: CmdCtx): HookRecord[] {
  return arr(v(ctx).hooks).map((entry) => rec(entry)) as unknown as HookRecord[];
}

/**
 * 因果钩的生命周期分两段，避免"刚授予就到期"的死循环：
 *   1) 授予（grant）：境界达 `fromRank` 门槛 → 进 `hooks` 列表（记授予年份）；
 *   2) 到期（due）：按 `due.kind` 在授予之后才可能成立 → 写 `hookPending` 弹给玩家。
 * 已授予未到期的进列表但不弹；已到期写 `hookPending`，消费端（`do_hookpay` / 前端）清空。
 */
export function drawHook(ctx: CmdCtx): string | null {
  if (ctx.contentDraw === false) return null;
  const realm = realmRank(ctx);
  const year = n(ctx.s.meta.year);
  const all = arr(ctx.c.HOOKS).map((row) => rec(row) as unknown as HookRow);
  const hooks = hookList(ctx);
  const granted = new Set(hooks.map((record) => String(record.id)));
  let grantedAny = false;

  // 1) 授予：门槛已达且尚未进列表的，记一年授予年份。（hooks 本地累积，避免重复授予）
  for (const hook of all) {
    if (!hook.id || granted.has(hook.id)) continue;
    if (realm < n(hook.fromRank, 0)) continue;
    const row = all.find((value) => value.id === hook.id);
    hooks.push({
      id: hook.id,
      from: hook.from,
      given: row?.given,
      hint: row?.hint,
      due: row?.due,
      grantedYear: year,
    } as HookRecord);
    granted.add(hook.id);
    const hooksGiven = arr(v(ctx).hooksGiven).map(rec);
    hooksGiven.push({ id: hook.id });
    set(ctx, 'hooksGiven', hooksGiven.slice(-HOOK_SEEN_CAP));
    set(ctx, 'hookSeen', clamp(vn(ctx, 'hookSeen') + 1, 0, 1e9));
    grantedAny = true;
  }
  if (grantedAny) set(ctx, 'hooks', hooks);

  // 2) 到期：已授予、未挂起、且 due 条件已成立的，取一条写入 hookPending。
  if (hooks.some((record) => record.pending === true)) {
    const pending = hooks.find((record) => record.pending === true)!;
    return String(pending.id); // 已有待处理，不覆盖
  }
  const dueNow = hooks.filter(
    (record) => record.pending !== true && !record.settled && hookDue(ctx, record),
  );
  if (!dueNow.length) return null;
  const pick = dueNow[Math.floor(ctx.rng.next() * dueNow.length)]!;
  const id = String(pick.id);
  set(ctx, 'hookPending', { id, from: pick.from, due: pick.due });
  // 到期未了即带一条因果负担：写 `dueDebuff`（= 拒绝时的 debuff），供既有 `hasDebuff`
  // 读侧在"due 但未了结"状态下生效（如 karma_tangle 拉低破境率）。
  const dueDebuff = String(all.find((value) => value.id === id)?.claim?.refuse?.debuff ?? '');
  set(
    ctx,
    'hooks',
    hooks.map((record) =>
      String(record.id) === id
        ? { ...record, pending: true, ...(dueDebuff ? { dueDebuff } : {}) }
        : record,
    ),
  );
  log(ctx, `一段未了之事找上了你——${String(pick.from ?? '故人')}。`, 'danger', 'npc');
  return id;
}
