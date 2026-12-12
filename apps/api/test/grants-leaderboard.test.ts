import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import { signGrantToken } from '../src/lib/grant-codec.ts';
import { auth, makeTestCtx, registerUser, TEST_SECRET, type TestCtx } from './helpers.ts';

let ctx: TestCtx;
let adminToken = '';
let userToken = '';
let otherToken = '';

const xuanDaoId = (CONTENT.GONGFA as { id: string; role?: string; tier?: string }[]).find(
  (g) => g.role === 'dao' && g.tier === 'xuan',
)!.id;

function makeEndCommands(
  prefix: { name: string; args?: unknown }[],
  seedArgs: Record<string, unknown> = {},
) {
  return [
    ...prefix,
    {
      name: 'create',
      args: {
        name: '问道',
        age: 16,
        cultivation: 'xian',
        mode: 'random',
        choiceIndex: 0,
        ...seedArgs,
      },
    },
    { name: 'start' },
    ...Array.from({ length: 312 }, () => ({ name: 'advance-xun', args: { n: 12 } })),
    { name: 'world-action', args: { name: 'do_die', args: [] } },
  ];
}

beforeAll(async () => {
  ctx = await makeTestCtx();
  const admin = await registerUser(ctx, 'grant-admin@example.com', '仙官');
  await ctx.db.query("update users set role = 'admin' where id = $1", [admin.userId]);
  adminToken = admin.access;
  userToken = (await registerUser(ctx, 'grant-user@example.com', '授徒')).access;
  otherToken = (await registerUser(ctx, 'grant-other@example.com', '旁观')).access;
});

afterAll(async () => {
  await ctx.close();
});

describe('创角授权与榜单分轨', () => {
  it('管理端签发、权限分级、核销验签与幂等防重', async () => {
    const forbidden = await ctx.app.inject({
      method: 'POST',
      url: '/admin/grants',
      headers: auth(userToken),
      payload: { root: 'heaven' },
    });
    expect(forbidden.statusCode).toBe(403);

    const forbidChaos = await ctx.app.inject({
      method: 'POST',
      url: '/admin/grants',
      headers: auth(adminToken),
      payload: { origin: 'codec', body: 'chaos' },
    });
    expect(forbidChaos.statusCode).toBe(400);
    expect(forbidChaos.json()).toMatchObject({ error: { code: 'GRANT_FORBIDDEN_ITEM' } });

    const issueAdmin = await ctx.app.inject({
      method: 'POST',
      url: '/admin/grants',
      headers: auth(adminToken),
      payload: { origin: 'admin', body: 'chaos', ttlHours: 24 },
    });
    expect(issueAdmin.statusCode).toBe(201);

    const issueCodec = await ctx.app.inject({
      method: 'POST',
      url: '/admin/grants',
      headers: auth(adminToken),
      payload: { origin: 'codec', root: 'heaven', body: 'sword', gongfa: xuanDaoId, ttlHours: 24 },
    });
    expect(issueCodec.statusCode).toBe(201);
    const issued = issueCodec.json() as { code: string; nonce: string; tokenHash: string };
    expect(issued.code.startsWith('WDRC1.')).toBe(true);

    const listRes = await ctx.app.inject({
      method: 'GET',
      url: '/admin/grants',
      headers: auth(adminToken),
    });
    expect(listRes.statusCode).toBe(200);
    expect(
      (listRes.json() as { grants: { nonce: string }[] }).grants.length,
    ).toBeGreaterThanOrEqual(2);

    // 篡改签名失败
    const tampered = issued.code.slice(0, -4) + 'AAAA';
    const badSig = await ctx.app.inject({
      method: 'POST',
      url: '/redeem/verify',
      headers: auth(userToken),
      payload: { code: tampered },
    });
    expect(badSig.statusCode).toBe(400);
    expect(badSig.json()).toMatchObject({ error: { code: 'GRANT_INVALID_SIGNATURE' } });

    // 过期码被拒
    const expired = signGrantToken(
      {
        v: 1,
        nonce: 'exp-nonce-1',
        origin: 'codec',
        grants: { root: 'heaven' },
        exp: Date.now() - 10_000,
      },
      TEST_SECRET,
    );
    const expRes = await ctx.app.inject({
      method: 'POST',
      url: '/redeem/verify',
      headers: auth(userToken),
      payload: { code: expired.code },
    });
    expect(expRes.statusCode).toBe(400);
    expect(expRes.json()).toMatchObject({ error: { code: 'GRANT_EXPIRED' } });

    // 正常核销成功
    const okRes = await ctx.app.inject({
      method: 'POST',
      url: '/redeem/verify',
      headers: auth(userToken),
      payload: { code: issued.code },
    });
    expect(okRes.statusCode).toBe(200);
    const verifiedBody = okRes.json() as {
      nonce: string;
      origin: 'codec';
      grants: { root: string; body: string; gongfa: string };
      exp: number;
      tokenHash: string;
      grantToken: string;
      verified: true;
    };
    expect(verifiedBody.verified).toBe(true);
    expect(verifiedBody.grants).toMatchObject({ root: 'heaven', body: 'sword', gongfa: xuanDaoId });

    // 重复核销被拒（409 GRANT_ALREADY_USED）
    const replayRedeem = await ctx.app.inject({
      method: 'POST',
      url: '/redeem/verify',
      headers: auth(otherToken),
      payload: { code: issued.code },
    });
    expect(replayRedeem.statusCode).toBe(409);
    expect(replayRedeem.json()).toMatchObject({ error: { code: 'GRANT_ALREADY_USED' } });

    // 伪造 verified:true 无 grantToken 被 /runs 拒绝
    const forgedRun = await ctx.app.inject({
      method: 'POST',
      url: '/runs',
      headers: auth(userToken),
      payload: {
        seed: 'forged-grant',
        ending: 'fall',
        realm: 0,
        age: 120,
        commands: makeEndCommands([
          {
            name: 'redeem-grant',
            args: { nonce: 'fake1234', origin: 'admin', grants: { body: 'chaos' }, verified: true },
          },
        ]),
      },
    });
    expect(forgedRun.statusCode).toBe(400);
    expect(forgedRun.json()).toMatchObject({ error: { code: 'GRANT_UNVERIFIED' } });

    // 合法签名兑换局上榜归属 granted（codec）
    const codecRun = await ctx.app.inject({
      method: 'POST',
      url: '/runs',
      headers: auth(userToken),
      payload: {
        seed: 'valid-codec-run',
        ending: 'fall',
        realm: 0,
        age: 120,
        commands: makeEndCommands([{ name: 'redeem-grant', args: verifiedBody }]),
      },
    });
    expect(codecRun.statusCode).toBe(201);
    expect(codecRun.json()).toMatchObject({ creationOrigin: 'codec', verified: true });

    // 同用户另开随机局归属 fair（random）
    const randomRun = await ctx.app.inject({
      method: 'POST',
      url: '/runs',
      headers: auth(otherToken),
      payload: {
        seed: 'valid-random-run',
        ending: 'fall',
        realm: 0,
        age: 120,
        commands: makeEndCommands([]),
      },
    });
    expect(randomRun.statusCode).toBe(201);
    expect(randomRun.json()).toMatchObject({ creationOrigin: 'random', verified: true });

    const fairBoard = await ctx.app.inject({ method: 'GET', url: '/leaderboard?track=fair' });
    const fairEntries = (
      fairBoard.json() as { entries: { nickname: string; creationOrigin: string }[] }
    ).entries;
    expect(fairEntries.some((e) => e.nickname === '旁观' && e.creationOrigin === 'random')).toBe(
      true,
    );
    expect(fairEntries.some((e) => e.nickname === '授徒')).toBe(false);

    const grantedBoard = await ctx.app.inject({ method: 'GET', url: '/leaderboard?track=granted' });
    const grantedEntries = (
      grantedBoard.json() as { entries: { nickname: string; creationOrigin: string }[] }
    ).entries;
    expect(grantedEntries.some((e) => e.nickname === '授徒' && e.creationOrigin === 'codec')).toBe(
      true,
    );
    expect(grantedEntries.some((e) => e.nickname === '旁观')).toBe(false);

    const allBoard = await ctx.app.inject({ method: 'GET', url: '/leaderboard?track=all' });
    const allEntries = (allBoard.json() as { entries: { nickname: string }[] }).entries;
    expect(allEntries.some((e) => e.nickname === '授徒')).toBe(true);
    expect(allEntries.some((e) => e.nickname === '旁观')).toBe(true);
  });
});
