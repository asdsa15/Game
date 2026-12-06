// 奇遇抽取：把内容表里已写好的 ENCOUNTERS 接进触发管道。
//
// B0 之前：ENCOUNTERS 75 条只有初始化为 null（`pendingEnc`）与消费端清空，
// 内核没有任何一处写入 id —— 玩家永远遇不到它们（"内容没接水"）。
// 这里只补"按 `when` 过滤 → 加权抽一条 → 写既有字段"，零存档契约改动。
import type { CmdCtx } from '../engine/ctx.ts';
import { arr, n, rec, set, v } from './base.ts';
import { log } from './world.ts';

/** 奇遇 `kind` 的抽取权重：common 常见，xian 稀有，shen 极稀有。 */
const KIND_WEIGHT: Record<string, number> = { common: 10, xian: 2, shen: 1 };
/** 去重窗口：`encSeen` 只保留最近这么多次抽过的 id，避免数组无界增长。 */
const ENC_SEEN_CAP = 20;

interface EncounterRow {
  id: string;
  kind?: string;
  when?: { minRealm?: number; maxRealm?: number; place?: string };
}

/** 当前境界序号（仙道 xRealm / 神道 pillar），与 `when.minRealm/maxRealm` 同一口径。 */
function realmRank(ctx: CmdCtx): number {
  const cultivate = rec(ctx.s.domains.cultivate);
  const realm = n(cultivate.xRealm, 0);
  const pillar = n(cultivate.pillar, 0);
  return Math.max(realm, pillar);
}

/**
 * 按 `when` 过滤出当前可遇的奇遇池。
 * - `minRealm` / `maxRealm`：境界门槛（区间含端点）；
 * - `place`：州绑定，未给则全州可抽；
 * - `encSeen`：近若干次抽过的 id 不重复（去重靠既有 `encSeen`，不新增字段）。
 */
function encounterPool(ctx: CmdCtx, rows: readonly unknown[]): EncounterRow[] {
  const realm = realmRank(ctx);
  const place = String(v(ctx).place ?? '');
  const seen = new Set(arr(v(ctx).encSeen).map(String));
  const out: EncounterRow[] = [];
  for (const row of rows) {
    const enc = rec(row) as unknown as EncounterRow;
    if (!enc.id) continue;
    const when = enc.when ?? {};
    if (when.minRealm !== undefined && realm < when.minRealm) continue;
    if (when.maxRealm !== undefined && realm > when.maxRealm) continue;
    if (when.place && when.place !== place) continue;
    if (seen.has(enc.id)) continue;
    out.push(enc);
  }
  return out;
}

/**
 * 抽一条奇遇并写入 `pendingEnc`，前端随即弹出 EncounterPanel（`do_enc` 消费）。
 * 候选为空时返回 null、不写 `pendingEnc`，由调用方走原有兜底分支。
 */
export function drawEncounter(ctx: CmdCtx): string | null {
  // 内容抽取开关（方案 B §3.6）：黄金样本对照时关闭，保证旧引擎基线不漂移；
  // 正式对局与生产重放才启用。isolateWorld 兼管旧引擎世界域月结，不能借用。
  if (ctx.contentDraw === false) return null;
  const pool = encounterPool(ctx, arr(ctx.c.ENCOUNTERS));
  if (!pool.length) return null;
  const weighted = pool.flatMap((enc) => {
    const weight = KIND_WEIGHT[enc.kind ?? 'common'] ?? 1;
    return Array.from({ length: weight }, () => enc);
  });
  const pick = weighted[Math.floor(ctx.rng.next() * weighted.length)]!;
  set(ctx, 'pendingEnc', { id: pick.id });
  const seen = arr(v(ctx).encSeen).map(String);
  seen.push(pick.id);
  set(ctx, 'encSeen', seen.slice(-ENC_SEEN_CAP));
  log(ctx, '一场机缘拦在了你面前。', '', 'enc');
  return pick.id;
}
