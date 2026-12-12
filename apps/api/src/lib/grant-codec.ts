import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CONTENT } from '@wendao/content';
import { GrantPayloadSchema, type GrantPayload, type GrantSpec } from '@wendao/contracts';
import { badRequest } from './errors.ts';

const TOKEN_PREFIX = 'WDRC1';

function asRows(key: string): Record<string, unknown>[] {
  const value = (CONTENT as Record<string, unknown>)[key];
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 校验授权字段合法性与权限分级：兑换码不可授予混沌体与天/地阶功法。 */
export function normalizeAndValidateGrant(
  spec: GrantSpec,
  origin: 'codec' | 'admin',
): { root: string | null; body: string | null; gongfa: string | null } {
  const root = typeof spec.root === 'string' && spec.root.trim() ? spec.root.trim() : null;
  const body = typeof spec.body === 'string' && spec.body.trim() ? spec.body.trim() : null;
  const gongfa = typeof spec.gongfa === 'string' && spec.gongfa.trim() ? spec.gongfa.trim() : null;

  if (!root && !body && !gongfa) {
    throw badRequest('GRANT_EMPTY', '授权未包含任何指定项（灵根 / 体质 / 功法）');
  }

  if (root !== null) {
    const roots = asRecord((CONTENT as Record<string, unknown>).ROOTS);
    if (!Object.prototype.hasOwnProperty.call(roots, root)) {
      throw badRequest('GRANT_INVALID_ITEM', `未知灵根：${root}`);
    }
  }

  if (body !== null) {
    const allBodies = [
      ...asRows('BODIES'),
      ...asRows('CREATION_EXTRA').filter((row) => row.kind === 'body'),
    ];
    const hit = allBodies.find((row) => row.id === body);
    if (!hit) {
      throw badRequest('GRANT_INVALID_ITEM', `未知体质：${body}`);
    }
    if (origin !== 'admin' && body === 'chaos') {
      throw badRequest('GRANT_FORBIDDEN_ITEM', '兑换码不可指定混沌体');
    }
  }

  if (gongfa !== null) {
    const allGongfa = [
      ...asRows('GONGFA'),
      ...asRows('CREATION_EXTRA').filter((row) => row.kind === 'gongfa'),
    ];
    const hit = allGongfa.find((row) => row.id === gongfa);
    if (!hit || hit.role !== 'dao') {
      throw badRequest('GRANT_INVALID_ITEM', `无效初始道基功法：${gongfa}`);
    }
    if (origin !== 'admin' && hit.tier !== 'huang' && hit.tier !== 'xuan') {
      throw badRequest('GRANT_FORBIDDEN_ITEM', '兑换码仅可指定黄/玄阶入门功法');
    }
  }

  return { root, body, gongfa };
}

export function grantTokenHash(code: string): string {
  return createHash('sha256').update(code).digest('hex').slice(0, 16);
}

export function signGrantToken(
  payload: GrantPayload,
  secret: string,
): { code: string; tokenHash: string } {
  const clean = GrantPayloadSchema.parse(payload);
  const bodyB64 = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', secret)
    .update(`${TOKEN_PREFIX}.${bodyB64}`)
    .digest('base64url');
  const code = `${TOKEN_PREFIX}.${bodyB64}.${sigB64}`;
  return { code, tokenHash: grantTokenHash(code) };
}

export function verifyGrantToken(
  rawCode: string,
  secret: string,
  nowMs = Date.now(),
): {
  payload: GrantPayload;
  cleanGrants: { root: string | null; body: string | null; gongfa: string | null };
  tokenHash: string;
} {
  const code = rawCode.trim();
  const parts = code.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX || !parts[1] || !parts[2]) {
    throw badRequest('GRANT_INVALID_FORMAT', '授权码格式错误');
  }
  const [, bodyB64, sigB64] = parts;
  const expectedSig = createHmac('sha256', secret).update(`${TOKEN_PREFIX}.${bodyB64}`).digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    throw badRequest('GRANT_INVALID_SIGNATURE', '授权码签名损坏');
  }
  if (providedSig.length !== expectedSig.length || !timingSafeEqual(providedSig, expectedSig)) {
    throw badRequest('GRANT_INVALID_SIGNATURE', '授权码签名无效');
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    throw badRequest('GRANT_INVALID_PAYLOAD', '授权码载荷无法解析');
  }
  const parsed = GrantPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw badRequest('GRANT_INVALID_PAYLOAD', '授权码载荷结构不合法');
  }
  const payload = parsed.data;
  if (payload.exp > 0 && nowMs > 0 && nowMs > payload.exp) {
    throw badRequest('GRANT_EXPIRED', '授权码已过期');
  }
  const cleanGrants = normalizeAndValidateGrant(payload.grants, payload.origin);
  return {
    payload,
    cleanGrants,
    tokenHash: grantTokenHash(code),
  };
}
