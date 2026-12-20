import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { makeTestCtx, cookieOf, registerUser, auth, testConfig, type TestCtx } from './helpers.ts';
import { buildApp } from '../src/app.ts';
import type { Db } from '../src/db.ts';
import { makeTokens } from '../src/lib/tokens.ts';

let ctx: TestCtx;

beforeAll(async () => {
  ctx = await makeTestCtx();
});
afterAll(async () => {
  await ctx.close();
});

describe('账号与令牌', () => {
  it('健康检查走通数据库', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
  });

  it('注册成功：201 + access + httpOnly refresh cookie', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'Reg@Example.com', nickname: '清玄', password: 'password123' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { user: { email: string }; accessToken: string };
    expect(body.user.email).toBe('reg@example.com'); // 统一小写
    expect(body.accessToken.split('.')).toHaveLength(3);
    const setCookie = String(res.headers['set-cookie']);
    expect(setCookie).toContain('wd_rt=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Path=/auth');
  });

  it('邮箱重复：409 EMAIL_TAKEN', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'reg@example.com', nickname: '另一个', password: 'password123' },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'EMAIL_TAKEN' } });
  });

  it('弱口令被挡：400 VALIDATION', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'weak@example.com', nickname: '弱', password: '123' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } });
  });

  it('登录：密码错与账号不存在返回同一句，不做用户枚举', async () => {
    await ctx.app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'login@example.com', nickname: '登录', password: 'password123' },
    });
    const wrong = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'login@example.com', password: 'wrong-password' },
    });
    const missing = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'nobody@example.com', password: 'password123' },
    });
    expect(wrong.statusCode).toBe(401);
    expect(missing.statusCode).toBe(401);
    expect(wrong.json()).toEqual(missing.json());
  });

  it('默认不信任 XFF：伪造来源不能绕过登录限流', async () => {
    const local = await makeTestCtx();
    try {
      for (let i = 0; i < 10; i += 1) {
        const res = await local.app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-forwarded-for': `198.51.100.${i + 1}` },
          payload: { email: 'nobody@example.com', password: 'password123' },
        });
        expect(res.statusCode).toBe(401);
      }
      const limited = await local.app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-forwarded-for': '198.51.100.99' },
        payload: { email: 'nobody@example.com', password: 'password123' },
      });
      expect(limited.statusCode).toBe(429);
    } finally {
      await local.close();
    }
  }, 20_000);

  it('Fastify 4xx 只回通用文案，原始解析错误仅进服务端日志', async () => {
    const local = await makeTestCtx();
    try {
      const res = await local.app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'content-type': 'application/json' },
        payload: '{"password":"never-echo-this-secret",',
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { message: '请求不合法' } });
      expect(res.body).not.toContain('never-echo-this-secret');
      expect(res.body).not.toContain('Unexpected');
    } finally {
      await local.close();
    }
  }, 20_000);

  it('健康检查不向客户端泄露数据库错误详情', async () => {
    const brokenDb: Db = {
      query: async () => {
        throw new Error('secret database connection detail');
      },
      tx: async () => {
        throw new Error('secret database transaction detail');
      },
    };
    const app = await buildApp({
      config: testConfig,
      db: brokenDb,
      tokens: makeTokens(testConfig.jwtSecret, testConfig.accessTtl),
    });
    try {
      await app.ready();
      const res = await app.inject({ method: 'GET', url: '/healthz' });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({ ok: false, reason: 'db_unreachable' });
      expect(res.body).not.toContain('secret database');
    } finally {
      await app.close();
    }
  });

  it('刷新轮换：重放旧 refresh 会递归撤销整个后裔家族', async () => {
    const u = await registerUser(ctx, 'rotate@example.com', '轮换');

    const first = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: u.refresh },
    });
    expect(first.statusCode).toBe(200);
    const next = cookieOf(first, 'wd_rt');
    expect(next).toBeTruthy();
    expect(next).not.toBe(u.refresh);

    const second = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: next! },
    });
    expect(second.statusCode).toBe(200);
    const descendant = cookieOf(second, 'wd_rt')!;

    const reuse = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: u.refresh },
    });
    expect(reuse.statusCode).toBe(401);
    expect(reuse.json()).toMatchObject({ error: { code: 'REFRESH_INVALID' } });

    for (const token of [next!, descendant]) {
      const revoked = await ctx.app.inject({
        method: 'POST',
        url: '/auth/refresh',
        cookies: { wd_rt: token },
      });
      expect(revoked.statusCode).toBe(401);
    }
  });

  it('并发刷新同一 refresh：只有一路成功，重放方撤销胜者已签发的后裔', async () => {
    const u = await registerUser(ctx, 'rotate-race@example.com', '并发轮换');
    const responses = await Promise.all([
      ctx.app.inject({ method: 'POST', url: '/auth/refresh', cookies: { wd_rt: u.refresh } }),
      ctx.app.inject({ method: 'POST', url: '/auth/refresh', cookies: { wd_rt: u.refresh } }),
    ]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([200, 401]);

    const winner = responses.find((res) => res.statusCode === 200)!;
    const loser = responses.find((res) => res.statusCode === 401)!;
    expect(loser.json()).toMatchObject({ error: { code: 'REFRESH_INVALID' } });
    const next = cookieOf(winner, 'wd_rt');
    expect(next).toBeTruthy();

    const reused = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: u.refresh },
    });
    expect(reused.statusCode).toBe(401);
    const continued = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: next! },
    });
    expect(continued.statusCode).toBe(401);
  });

  it('登出后 refresh 失效', async () => {
    const u = await registerUser(ctx, 'logout@example.com', '登出');
    const out = await ctx.app.inject({
      method: 'POST',
      url: '/auth/logout',
      cookies: { wd_rt: u.refresh },
    });
    expect(out.statusCode).toBe(204);
    const after = await ctx.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { wd_rt: u.refresh },
    });
    expect(after.statusCode).toBe(401);
  });

  it('/me 需要令牌，令牌有效返回本人', async () => {
    const u = await registerUser(ctx, 'me@example.com', '本人');
    const no = await ctx.app.inject({ method: 'GET', url: '/me' });
    expect(no.statusCode).toBe(401);

    const bad = await ctx.app.inject({
      method: 'GET',
      url: '/me',
      headers: auth('garbage.token.here'),
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toMatchObject({ error: { code: 'TOKEN_INVALID' } });

    const ok = await ctx.app.inject({ method: 'GET', url: '/me', headers: auth(u.access) });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ user: { email: 'me@example.com' } });
  });
});

describe('注册开关', () => {
  it('REGISTRATION_ENABLED=false 时注册返回 403 REGISTRATION_DISABLED', async () => {
    const closed = await makeTestCtx({ registrationEnabled: false });
    try {
      const res = await closed.app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'closed@example.com', nickname: '闭关', password: 'password123' },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: { code: 'REGISTRATION_DISABLED' } });
    } finally {
      await closed.close();
    }
  });
});
