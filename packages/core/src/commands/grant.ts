import type { Command, CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { isDomainRecord } from '../state/domains.ts';

export interface GrantSpec {
  root?: string | null;
  body?: string | null;
  gongfa?: string | null;
}

export interface RedeemGrantArgs {
  nonce: string;
  origin?: 'codec' | 'admin';
  grants?: GrantSpec;
  exp?: number;
  verified?: boolean;
  tokenHash?: string;
  grantToken?: string;
}

export interface MetaGrantState {
  v: 1;
  nonce: string;
  origin: 'codec' | 'admin';
  grants: {
    root: string | null;
    body: string | null;
    gongfa: string | null;
  };
  exp: number;
  verified: boolean;
  tokenHash: string | null;
  grantToken: string | null;
  redeemedAt: number;
}

function rows(ctx: CmdCtx, key: string): Record<string, unknown>[] {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function validateGrantSpec(
  ctx: CmdCtx,
  spec: GrantSpec,
  origin: 'codec' | 'admin',
): {
  ok: boolean;
  reason?: string;
  clean: { root: string | null; body: string | null; gongfa: string | null };
} {
  const root = typeof spec.root === 'string' && spec.root.trim() ? spec.root.trim() : null;
  const body = typeof spec.body === 'string' && spec.body.trim() ? spec.body.trim() : null;
  const gongfa = typeof spec.gongfa === 'string' && spec.gongfa.trim() ? spec.gongfa.trim() : null;

  if (!root && !body && !gongfa) {
    return { ok: false, reason: '授权未包含任何指定项', clean: { root, body, gongfa } };
  }

  if (root !== null) {
    const roots = record(ctx.c.ROOTS);
    if (!Object.prototype.hasOwnProperty.call(roots, root)) {
      return { ok: false, reason: `未知灵根：${root}`, clean: { root, body, gongfa } };
    }
  }

  if (body !== null) {
    const allBodies = [
      ...rows(ctx, 'BODIES'),
      ...rows(ctx, 'CREATION_EXTRA').filter((row) => row.kind === 'body'),
    ];
    const hit = allBodies.find((row) => row.id === body);
    if (!hit) {
      return { ok: false, reason: `未知体质：${body}`, clean: { root, body, gongfa } };
    }
    if (origin !== 'admin' && body === 'chaos') {
      return { ok: false, reason: '兑换码不可指定混沌体', clean: { root, body, gongfa } };
    }
  }

  if (gongfa !== null) {
    const allGongfa = [
      ...rows(ctx, 'GONGFA'),
      ...rows(ctx, 'CREATION_EXTRA').filter((row) => row.kind === 'gongfa'),
    ];
    const hit = allGongfa.find((row) => row.id === gongfa);
    if (!hit || hit.role !== 'dao') {
      return { ok: false, reason: `无效初始道基功法：${gongfa}`, clean: { root, body, gongfa } };
    }
    if (origin !== 'admin' && hit.tier !== 'huang' && hit.tier !== 'xuan') {
      return { ok: false, reason: '兑换码仅可指定黄/玄阶入门功法', clean: { root, body, gongfa } };
    }
  }

  return { ok: true, clean: { root, body, gongfa } };
}

/**
 * 核销创角授权凭证（R3 · 创角方案 §四·三）：
 * - 真 HMAC 验签由宿主（API `/redeem/verify` 或前端离线验签）完成；
 * - 内核只做纯同步结构/有效期/池成员校验，写入 `domains.meta.grants` 供 `create` 消费；
 * - 非法或未验签票据标记 `verified: false`，开局降格为 `codec-unverified`（榜单拒收）。
 */
export const cmdRedeemGrant: Command<RedeemGrantArgs> = (ctx, args) => {
  if (ctx.s.meta.phase !== 'create' || ctx.s.meta.started) {
    throw new CoreError('COMMAND_PRECONDITION', '授权码仅可在创角前核销');
  }
  const nonce = String(args?.nonce ?? '').trim();
  if (nonce.length < 4 || nonce.length > 64) {
    throw new CoreError('COMMAND_PRECONDITION', '授权凭证缺少合法 nonce');
  }
  const meta = isDomainRecord(ctx.s.domains.meta) ? ctx.s.domains.meta : (ctx.s.domains.meta = {});
  const current = meta.grants;
  if (isDomainRecord(current) && current.nonce === nonce) {
    ctx.emit({ type: 'notice', text: '此授权凭证已在当前局核销' });
    return;
  }

  const origin: 'codec' | 'admin' = args?.origin === 'admin' ? 'admin' : 'codec';
  const exp = Math.max(0, Math.trunc(Number(args?.exp ?? 0)));
  const now = ctx.now();
  if (exp > 0 && now > 0 && now > exp) {
    throw new CoreError('COMMAND_PRECONDITION', '授权码已过期');
  }

  const verifiedInput = args?.verified === true;
  const check = validateGrantSpec(ctx, args?.grants ?? {}, origin);
  if (!check.ok && verifiedInput) {
    throw new CoreError('COMMAND_PRECONDITION', check.reason ?? '授权项不合规');
  }

  const nextGrant: MetaGrantState = {
    v: 1,
    nonce,
    origin,
    grants: check.clean,
    exp,
    verified: verifiedInput && check.ok,
    tokenHash: typeof args?.tokenHash === 'string' && args.tokenHash ? args.tokenHash : null,
    grantToken: typeof args?.grantToken === 'string' && args.grantToken ? args.grantToken : null,
    redeemedAt: now,
  };
  meta.grants = nextGrant;
  ctx.emit({
    type: 'log',
    cat: 'story',
    text: nextGrant.verified
      ? `核销创角授权凭证（${origin} · ${nextGrant.tokenHash ?? nonce}）。`
      : `登记未验签授权凭证（${nonce}），开局将标记未校验来源。`,
    cls: nextGrant.verified ? 'good' : 'danger',
  });
  ctx.emit({
    type: 'notice',
    text: nextGrant.verified
      ? '授权已核销，创角时将按授权设定落盘'
      : '未验签凭证，将以未校验来源开局',
  });
};
