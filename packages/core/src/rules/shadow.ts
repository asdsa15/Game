import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { arr, log, n, rec, set, v, vn } from './base.ts';

/**
 * 前世留影（Feat-5C · 方向六）。
 *
 * WDS2 存档码在 web 端验签并解出摘要，core 只接收姓名/境界/战力三个数字，
 * 存在 `meta.flags.pastShadow`；不把整份旧档塞进新档，也不新增域键。
 * 切磋走真实斗法，来源标记为 `shadow`，胜利只留下道痕，不复制旧档资源。
 */

export interface PastShadow {
  name: string;
  realmName: string;
  power: number;
  at: number;
}

export interface ShadowDraft {
  name: string;
  realmName: string;
  power: number;
}

/**
 * 从旧档视图提炼留影摘要：境界名与战力都取自内容表，
 * 视图层只负责验签解码，不重算任何公式。
 */
export function shadowDraftOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): ShadowDraft {
  const xianRow = rec(arr(content.XIAN_REALMS)[Math.max(0, n(view.xRealm))]);
  const shenRow = rec(arr(content.PILLARS)[Math.max(0, n(view.pillar))]);
  const mode = String(view.cultivation ?? 'xian');
  const shenFirst = mode === 'shen' || (mode === 'both' && n(shenRow.power) > n(xianRow.power));
  const row = shenFirst ? shenRow : xianRow;
  return {
    name: String(view.name ?? '').trim() || '无名',
    realmName: String(row.name ?? (shenFirst ? '旁门' : '凡尘')),
    power: Math.max(1, n(row.power, 10)),
  };
}

export function pastShadowOf(view: Record<string, unknown>): PastShadow | null {
  const raw = rec(rec(view.flags).pastShadow);
  const name = String(raw.name ?? '').trim();
  if (!name) return null;
  return {
    name,
    realmName: String(raw.realmName ?? '无名'),
    power: Math.max(1, Math.round(n(raw.power, 10))),
    at: Math.max(0, n(raw.at)),
  };
}

export function recordPastShadow(
  ctx: CmdCtx,
  name: string,
  realmName: string,
  power: number,
): void {
  const clean = name.trim().slice(0, 24);
  if (!clean) throw new CoreError('COMMAND_PRECONDITION', '留影须有姓名');
  const flags = rec(v(ctx).flags);
  flags.pastShadow = {
    name: clean,
    realmName: realmName.trim().slice(0, 24) || '无名',
    power: Math.max(1, Math.min(9999, Math.round(power || 10))),
    at: ctx.s.meta.turn,
  };
  delete flags.shadowWon;
  set(ctx, 'flags', flags);
  log(
    ctx,
    `前世留影已成：${clean}（${String(rec(flags.pastShadow).realmName)}）。`,
    'good',
    'story',
  );
}

export function clearPastShadow(ctx: CmdCtx): void {
  const flags = rec(v(ctx).flags);
  if (!flags.pastShadow) throw new CoreError('COMMAND_PRECONDITION', '尚无前世留影');
  delete flags.pastShadow;
  delete flags.shadowWon;
  set(ctx, 'flags', flags);
  log(ctx, '前世留影散去，旧路重归寂静。', '', 'story');
}

/** 留影战力按本世境界轻微抬升，既保留旧档强度，也不至于后期无意义。 */
export function shadowFoe(
  ctx: CmdCtx,
  shadow: PastShadow,
): { name: string; power: number; hp: number; hpMax: number; rank: number } {
  const realm = Math.max(0, n(rec(ctx.s.domains.cultivate).xRealm));
  const power = Math.max(1, Math.round(shadow.power * (1 + realm * 0.12)));
  const hp = Math.max(1, Math.round(120 + power * 4));
  return {
    name: `${shadow.name}·前世留影`,
    power,
    hp,
    hpMax: hp,
    rank: Math.max(1, Math.round(shadow.power / 10) + realm),
  };
}

/** 切磋胜利：只给道痕（悟性/声望），不搬旧档资源。 */
export function resolveShadowVictory(ctx: CmdCtx, combat: Record<string, unknown>): boolean {
  if (rec(combat.origin).kind !== 'shadow') return false;
  const flags = rec(v(ctx).flags);
  flags.shadowWon = true;
  set(ctx, 'flags', flags);
  set(ctx, 'insightXp', vn(ctx, 'insightXp') + 10);
  set(ctx, 'fame', vn(ctx, 'fame') + 5);
  log(ctx, '你胜了前世留影。旧路的手感回到指尖：悟性 +10，声望 +5。', 'good', 'story');
  return true;
}
