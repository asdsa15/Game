import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { CONTENT, CONTENT_DIGEST, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { hashString } from '@wendao/core';
import {
  AdminAuditRowSchema,
  ContentReleaseCreateBodySchema,
  ContentReleaseDetailSchema,
  ContentReleaseSummarySchema,
  ContentSnapshotSchema,
  ContentVersionResponseSchema,
} from '@wendao/contracts';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { makeTokens } from '../src/lib/tokens.ts';
import { CONTENT_RELEASE_CREATE_ACTION } from '../src/repo/content.ts';
import {
  TEST_SECRET,
  auth,
  makeTestCtx,
  registerUser,
  testConfig,
  type TestCtx,
} from './helpers.ts';

const SCHEMA = readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8');
const tokens = makeTokens(TEST_SECRET, testConfig.accessTtl);
const firstPayload = { tables: { meta: { title: '初版' } }, flags: ['a', 1, true, null] };
const secondPayload = { tables: {}, enabled: true };

let ctx: TestCtx;
let admin: Awaited<ReturnType<typeof registerUser>>;
let player: Awaited<ReturnType<typeof registerUser>>;
let editor: Awaited<ReturnType<typeof registerUser>>;
let first: Awaited<ReturnType<typeof publish>>;
let second: Awaited<ReturnType<typeof publish>>;

async function publish(version: string, payload: Record<string, unknown>, note?: string) {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/admin/content/releases',
    headers: auth(admin.access),
    payload: { version, payload, ...(note === undefined ? {} : { note }) },
  });
  expect(res.statusCode).toBe(201);
  return res.json();
}

beforeAll(async () => {
  ctx = await makeTestCtx();
  admin = await registerUser(ctx, 'content-admin@example.com', '内容管理员');
  player = await registerUser(ctx, 'content-player@example.com', '玩家');
  editor = await registerUser(ctx, 'content-editor@example.com', '编辑');
  await ctx.db.query("update users set role = 'admin' where id = $1", [admin.userId]);
  await ctx.db.query("update users set role = 'editor' where id = $1", [editor.userId]);

  first = await publish('1.0.0', firstPayload, '首个内容包');
  second = await publish('1.1.0', secondPayload);
  // 直接控制时间，明确验证倒序，而不依赖同一毫秒内的插入顺序。
  await ctx.db.query('update content_releases set published_at = $1 where id = $2', [
    '2026-01-01T00:00:00Z',
    first.id,
  ]);
  await ctx.db.query('update content_releases set published_at = $1 where id = $2', [
    '2026-02-01T00:00:00Z',
    second.id,
  ]);
  await ctx.db.query('update admin_audit set created_at = $1 where target = $2', [
    '2026-01-01T00:00:00Z',
    '1.0.0',
  ]);
  await ctx.db.query('update admin_audit set created_at = $1 where target = $2', [
    '2026-02-01T00:00:00Z',
    '1.1.0',
  ]);
});

afterAll(async () => {
  await ctx.close();
});

describe('公开内容版本', () => {
  it('无需登录，返回 @wendao/content 的版本、表数与指纹', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/content/version' });
    expect(res.statusCode).toBe(200);
    const body = ContentVersionResponseSchema.parse(res.json());
    expect(body).toEqual({
      version: CONTENT_VERSION,
      tables: CONTENT_TABLE_NAMES.length,
      digest: CONTENT_DIGEST,
    });
    expect(body.digest).toHaveLength(16);
    expect(res.headers.etag).toBe(`"${CONTENT_DIGEST}"`);
    expect(res.headers['cache-control']).toBe('private, no-cache');
  });

  it('内容快照带 ETag 与私有校验缓存，命中 If-None-Match 返回 304 空体', async () => {
    const first = await ctx.app.inject({ method: 'GET', url: '/content/snapshot' });
    expect(first.statusCode).toBe(200);
    const etag = String(first.headers.etag);
    expect(etag).toBe(`"${CONTENT_DIGEST}"`);
    expect(first.headers['cache-control']).toBe('private, no-cache');
    const again = await ctx.app.inject({
      method: 'GET',
      url: '/content/snapshot',
      headers: { 'if-none-match': etag },
    });
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe('');
  });

  it('大 JSON 响应支持 gzip 压缩', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/content/snapshot',
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
  });
});

describe('内容发布', () => {
  it('admin 创建返回 201 和完整详情，并写入作者', async () => {
    const parsed = ContentReleaseDetailSchema.parse(first);
    expect(parsed).toMatchObject({
      version: '1.0.0',
      note: '首个内容包',
      payload: firstPayload,
      authorId: admin.userId,
      authorNickname: '内容管理员',
    });
    expect(ContentReleaseDetailSchema.parse(second).note).toBeNull();
  });

  it('列表按发布时间倒序，且不泄露 payload', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/admin/content/releases',
      headers: auth(admin.access),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { releases: unknown[] };
    const releases = ContentReleaseSummarySchema.array().parse(body.releases);
    expect(releases.map((r) => r.version)).toEqual(['1.1.0', '1.0.0']);
    expect(releases[0]).toMatchObject({ authorId: admin.userId, authorNickname: '内容管理员' });
    expect(releases.every((r) => !('payload' in r))).toBe(true);
  });

  it('详情返回原始 JSON 对象，未知 id 返回 404', async () => {
    const url = `/admin/content/releases/${first.id}`;
    const res = await ctx.app.inject({ method: 'GET', url, headers: auth(admin.access) });
    expect(res.statusCode).toBe(200);
    expect(ContentReleaseDetailSchema.parse(res.json())).toEqual({
      ...first,
      publishedAt: '2026-01-01T00:00:00.000Z',
    });

    const missing = await ctx.app.inject({
      method: 'GET',
      url: `/admin/content/releases/${randomUUID()}`,
      headers: auth(admin.access),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ error: { code: 'RELEASE_NOT_FOUND' } });
  });

  it('重复 version 返回 409，且不产生额外审计', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: { version: '1.0.0', payload: { changed: true } },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'RELEASE_EXISTS' } });
    const audit = await ctx.app.inject({
      method: 'GET',
      url: '/admin/audit',
      headers: auth(admin.access),
    });
    expect((audit.json() as { audit: unknown[] }).audit).toHaveLength(2);
  });

  it('校验 version、note 与 JSON 对象 payload', async () => {
    const invalid = [
      { version: '', payload: {} },
      { version: 'x'.repeat(65), payload: {} },
      { version: 'bad-note', note: 'x'.repeat(501), payload: {} },
      { version: 'bad-array', payload: [] },
      { version: 'bad-null', payload: null },
      { version: 'bad-scalar', payload: 'text' },
    ];
    expect(ContentReleaseCreateBodySchema.safeParse({ version: 'ok', payload: {} }).success).toBe(
      true,
    );
    for (const payload of invalid) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/admin/content/releases',
        headers: auth(admin.access),
        payload,
      });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } });
    }
  });

  it('超过 Fastify bodyLimit 的发布包返回 413', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: { version: 'too-large', payload: { text: 'x'.repeat(testConfig.bodyLimit) } },
    });
    expect(res.statusCode).toBe(413);
  });
});

describe('管理审计', () => {
  it('每次发布写一条审计，按时间倒序并带上操作者', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/admin/audit',
      headers: auth(admin.access),
    });
    expect(res.statusCode).toBe(200);
    const rows = AdminAuditRowSchema.array().parse((res.json() as { audit: unknown[] }).audit);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.target)).toEqual(['1.1.0', '1.0.0']);
    expect(rows[0]).toMatchObject({
      action: CONTENT_RELEASE_CREATE_ACTION,
      actorId: admin.userId,
      actorNickname: '内容管理员',
      detail: { releaseId: second.id, version: '1.1.0', note: null },
    });
  });
});

describe('P5b 内容编辑与灰度', () => {
  it('完整内容快照可全量发布、按客户端命中并在回滚后恢复构建内容', async () => {
    const tables = JSON.parse(JSON.stringify(CONTENT)) as Record<string, unknown>;
    const npcs = tables.NPC_POOL as Record<string, unknown>[];
    npcs[0].name = '灰度故人';
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: { version: '2.0.0', payload: { tables }, rolloutPercent: 100 },
    });
    expect(created.statusCode, created.body).toBe(201);
    const release = ContentReleaseDetailSchema.parse(created.json());
    expect(release.rolloutPercent).toBe(100);
    const snapshot = await ctx.app.inject({
      method: 'GET',
      url: '/content/snapshot',
      headers: auth(player.access),
    });
    expect(snapshot.statusCode).toBe(200);
    expect(
      (ContentSnapshotSchema.parse(snapshot.json()).tables.NPC_POOL as Record<string, unknown>[])[0]
        .name,
    ).toBe('灰度故人');
    const rolled = await ctx.app.inject({
      method: 'PATCH',
      url: `/admin/content/releases/${release.id}/rollout`,
      headers: auth(admin.access),
      payload: { rolloutPercent: 0 },
    });
    expect(rolled.statusCode).toBe(200);
    const fallback = await ctx.app.inject({
      method: 'GET',
      url: '/content/version',
      headers: auth(player.access),
    });
    expect(ContentVersionResponseSchema.parse(fallback.json()).version).toBe(CONTENT_VERSION);
  });

  it('50% 灰度按服务端身份稳定分桶，客户端头不能枚举或改桶', async () => {
    const tables = JSON.parse(JSON.stringify(CONTENT)) as Record<string, unknown>;
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: { version: '2.1.0', payload: { tables }, rolloutPercent: 50 },
    });
    expect(created.statusCode, created.body).toBe(201);
    const bucketOf = (id: string) => Number.parseInt(hashString(id).slice(0, 8), 16) % 100;
    const inside = Array.from({ length: 200 }, (_, i) => `bucket-${i}`).find(
      (id) => bucketOf(id) < 50,
    )!;
    const outside = Array.from({ length: 200 }, (_, i) => `bucket-${i}`).find(
      (id) => bucketOf(id) >= 50,
    )!;
    for (const [id, expected] of [
      [inside, '2.1.0'],
      [outside, CONTENT_VERSION],
    ] as const) {
      const access = await tokens.signAccess({ sub: id, role: 'player', nick: '灰度用户' });
      for (const spoofed of [inside, outside]) {
        const res = await ctx.app.inject({
          method: 'GET',
          url: '/content/version',
          headers: { ...auth(access), 'x-wendao-client': spoofed },
        });
        expect(ContentVersionResponseSchema.parse(res.json()).version).toBe(expected);
      }
    }

    const playerExpected = bucketOf(player.userId) < 50 ? '2.1.0' : CONTENT_VERSION;
    for (const spoofed of [inside, outside]) {
      const res = await ctx.app.inject({
        method: 'GET',
        url: '/content/version',
        remoteAddress: '198.51.100.20',
        headers: { ...auth(player.access), 'x-wendao-client': spoofed },
      });
      expect(ContentVersionResponseSchema.parse(res.json()).version).toBe(playerExpected);
    }

    const guestIp = '198.51.100.10';
    const guestExpected = bucketOf(guestIp) < 50 ? '2.1.0' : CONTENT_VERSION;
    for (const spoofed of [inside, outside]) {
      const res = await ctx.app.inject({
        method: 'GET',
        url: '/content/version',
        remoteAddress: guestIp,
        headers: { 'x-wendao-client': spoofed },
      });
      expect(ContentVersionResponseSchema.parse(res.json()).version).toBe(guestExpected);
    }
  });

  it('灰度发布拒绝不完整或语义无效的内容', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: {
        version: 'invalid-gray',
        payload: { tables: { NPC_POOL: [] } },
        rolloutPercent: 10,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'CONTENT_INVALID' } });
  });
});

describe('运营统计', () => {
  it('返回真实聚合值并明确未采集的漏斗', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/admin/stats',
      headers: auth(admin.access),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      users: 3,
      active30d: 0,
      runs: 0,
      verifiedRuns: 0,
      endings: [],
    });
    expect((res.json() as { note: string }).note).toContain('不记录命令文本');
  });
});

describe('管理路由权限', () => {
  const requests = [
    { method: 'GET' as const, url: '/admin/content/releases' },
    { method: 'GET' as const, url: `/admin/content/releases/${randomUUID()}` },
    {
      method: 'POST' as const,
      url: '/admin/content/releases',
      payload: { version: 'blocked', payload: {} },
    },
    { method: 'GET' as const, url: '/admin/audit' },
    { method: 'GET' as const, url: '/admin/stats' },
    { method: 'GET' as const, url: '/admin/backup' },
    {
      method: 'PATCH' as const,
      url: `/admin/content/releases/${randomUUID()}/rollout`,
      payload: { rolloutPercent: 0 },
    },
  ];

  it('未登录访问全部管理接口返回 401', async () => {
    for (const request of requests) {
      const res = await ctx.app.inject(request);
      expect(res.statusCode, request.url).toBe(401);
    }
  });

  it('player 与 editor 访问全部管理接口返回 403', async () => {
    for (const user of [player, editor]) {
      for (const request of requests) {
        const res = await ctx.app.inject({ ...request, headers: auth(user.access) });
        expect(res.statusCode, `${user.userId} ${request.url}`).toBe(403);
      }
    }
  });

  it('伪造 JWT role=admin 也不能越过数据库中的 player 角色', async () => {
    const forged = await tokens.signAccess({
      sub: player.userId,
      role: 'admin',
      nick: '冒牌管理员',
    });
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/admin/content/releases',
      headers: auth(forged),
    });
    expect(res.statusCode).toBe(403);
  });

  it('管理员被降级后，原 JWT 立即失去管理权限', async () => {
    await ctx.db.query("update users set role = 'player' where id = $1", [admin.userId]);
    try {
      const res = await ctx.app.inject({
        method: 'GET',
        url: '/admin/audit',
        headers: auth(admin.access),
      });
      expect(res.statusCode).toBe(403);
    } finally {
      await ctx.db.query("update users set role = 'admin' where id = $1", [admin.userId]);
    }
  });
});

describe('内容校验边界（P1-5）', () => {
  it('rollout=0 的未校验草稿不能被提升为可见版本', async () => {
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/admin/content/releases',
      headers: auth(admin.access),
      payload: {
        version: 'draft-invalid',
        payload: { tables: { NPC_POOL: [] } },
        rolloutPercent: 0,
      },
    });
    expect(created.statusCode, created.body).toBe(201);

    const res = await ctx.app.inject({
      method: 'PATCH',
      url: `/admin/content/releases/${created.json().id}/rollout`,
      headers: auth(admin.access),
      payload: { rolloutPercent: 100 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'CONTENT_INVALID' } });
  });

  it('重放不能引用未校验的 rollout=0 内容版本', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/runs',
      headers: auth(player.access),
      payload: {
        seed: 'invalid-content',
        ending: 'fall',
        realm: 0,
        age: 0,
        commands: [],
        contentVersion: '1.0.0',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'CONTENT_INVALID' } });
  });
});

describe('P5a 幂等升级', () => {
  it('真实 PGlite 上重复执行 schema，兼容旧发布表并补齐审计表', async () => {
    const pg = new PGlite();
    const oldId = randomUUID();
    try {
      await pg.exec(`
        create table users (
          id uuid primary key, email text not null, pass_hash text not null,
          nickname text not null, role text not null default 'player',
          created_at timestamptz not null default now(),
          constraint users_role_chk check (role in ('player', 'editor', 'admin'))
        );
        create table content_releases (
          id uuid primary key, version text not null, payload jsonb not null,
          note text, published_at timestamptz not null default now()
        );
        insert into content_releases (id, version, payload)
        values ('${oldId}', 'legacy', '{}'::jsonb);
      `);
      await pg.exec(SCHEMA);
      await pg.exec(SCHEMA);
      const old = await pg.query<{ author_id: string | null }>(
        'select author_id from content_releases where id = $1',
        [oldId],
      );
      expect(old.rows[0]?.author_id).toBeNull();
      const columns = await pg.query<{ column_name: string }>(
        `select column_name from information_schema.columns
          where table_schema = 'public' and table_name = 'admin_audit'
          order by column_name`,
      );
      expect(columns.rows.map((r) => r.column_name)).toEqual([
        'action',
        'actor_id',
        'created_at',
        'detail',
        'id',
        'target',
      ]);
    } finally {
      await pg.close();
    }
  });
});
