import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createGame, isGameState } from '@wendao/core';
import { CONTENT_VERSION } from '@wendao/content';
import { makeTestCtx, registerUser, auth, makeSave, type TestCtx } from './helpers.ts';
import { saves } from '../src/repo/saves.ts';
import type { SaveV2 } from '../src/lib/save.ts';

let ctx: TestCtx;
let token = '';
let userId = '';

beforeAll(async () => {
  ctx = await makeTestCtx();
  const registered = await registerUser(ctx, 'save@example.com', '存档');
  token = registered.access;
  userId = registered.userId;
});
afterAll(async () => {
  await ctx.close();
});

const put = (slot: number, body: unknown, headers: Record<string, string> = {}, t = token) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/saves/${slot}`,
    payload: body as object,
    headers: { ...auth(t), ...headers },
  });

describe('云存档', () => {
  it('首次写入：201，version 1', async () => {
    const res = await put(1, makeSave('seed-a'));
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ slot: 1, version: 1, created: true });
  });

  it('读回：信封与 state 都在', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/saves/1', headers: auth(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(body).toMatchObject({ slot: 1, version: 1, seed: 'seed-a', contentVersion: '0.1.0' });
    expect(body.state).toMatchObject({ xRealm: 1, dao: '无名' });
  });

  it('列表只给 meta，不给 state（省流量）', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/saves', headers: auth(token) });
    const body = res.json() as { saves: Record<string, unknown>[] };
    expect(body.saves).toHaveLength(1);
    expect(body.saves[0]).toMatchObject({ slot: 1, version: 1 });
    expect(body.saves[0]).not.toHaveProperty('state');
  });

  it('If-Match 正确：版本 +1', async () => {
    const res = await put(1, makeSave('seed-a', { savedAt: 123 }), { 'if-match': '"1"' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ version: 2, created: false });
  });

  it('If-Match 过期：409 并回当前版本号', async () => {
    const res = await put(1, makeSave('seed-a'), { 'if-match': '"1"' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: { code: 'SAVE_CONFLICT', details: { currentVersion: 2 } },
    });
  });

  it('If-Match 指向已删除槽位：409，且不复活存档', async () => {
    const created = await put(6, makeSave('deleted-slot'));
    expect(created.statusCode).toBe(201);
    const version = created.json().version as number;

    const deleted = await ctx.app.inject({
      method: 'DELETE',
      url: '/saves/6',
      headers: auth(token),
    });
    expect(deleted.statusCode).toBe(204);

    const res = await put(6, makeSave('deleted-slot'), { 'if-match': `"${version}"` });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'SAVE_CONFLICT' } });

    const gone = await ctx.app.inject({ method: 'GET', url: '/saves/6', headers: auth(token) });
    expect(gone.statusCode).toBe(404);
  });

  it('畸形 If-Match：400，不静默当作缺失或强制覆盖', async () => {
    for (const header of ['2', 'W/2', '"x"', '1, "2"', '"0"', 'W/ "2"']) {
      const res = await put(1, makeSave('must-not-write'), { 'if-match': header });
      expect(res.statusCode, header).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'IF_MATCH_INVALID' } });
    }
    const back = await ctx.app.inject({ method: 'GET', url: '/saves/1', headers: auth(token) });
    expect(back.json()).toMatchObject({ version: 2, seed: 'seed-a' });
  });

  it('不带 If-Match：409 要求明确当前版本，不覆盖', async () => {
    const res = await put(1, makeSave('seed-force'));
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: {
        code: 'SAVE_CONFLICT',
        details: { currentVersion: 2, requiresIfMatch: true },
      },
    });
    const back = await ctx.app.inject({ method: 'GET', url: '/saves/1', headers: auth(token) });
    expect(back.json()).toMatchObject({ version: 2, seed: 'seed-a' });
  });

  it('并发相同 If-Match：只有一路更新成功', async () => {
    await put(7, makeSave('race-initial'));
    const responses = await Promise.all([
      put(7, makeSave('race-a'), { 'if-match': '"1"' }),
      put(7, makeSave('race-b'), { 'if-match': '"1"' }),
    ]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([200, 409]);
    const winner = responses.find((res) => res.statusCode === 200)!;
    const loser = responses.find((res) => res.statusCode === 409)!;
    expect(winner.json()).toMatchObject({ version: 2, created: false });
    expect(loser.json()).toMatchObject({
      error: { code: 'SAVE_CONFLICT', details: { currentVersion: 2 } },
    });
    const back = await ctx.app.inject({ method: 'GET', url: '/saves/7', headers: auth(token) });
    expect(back.json()).toMatchObject({ version: 2 });
  });

  it('repo 并发相同 expected：事务不重叠，只有一路更新成功', async () => {
    await saves.upsert(ctx.db, {
      userId,
      slot: 8,
      expected: null,
      save: makeSave('repo-race-initial') as unknown as SaveV2,
    });
    const results = await Promise.allSettled([
      saves.upsert(ctx.db, {
        userId,
        slot: 8,
        expected: 1,
        save: makeSave('repo-race-a') as unknown as SaveV2,
      }),
      saves.upsert(ctx.db, {
        userId,
        slot: 8,
        expected: 1,
        save: makeSave('repo-race-b') as unknown as SaveV2,
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected?.reason).toMatchObject({
      status: 409,
      code: 'SAVE_CONFLICT',
      details: { currentVersion: 2 },
    });
    const back = await saves.get(ctx.db, userId, 8);
    expect(back?.summary.version).toBe(2);
  });

  it('repo 并发首次创建：冲突方返回 409，不泄露 23505', async () => {
    const results = await Promise.allSettled([
      saves.upsert(ctx.db, {
        userId,
        slot: 6,
        expected: null,
        save: makeSave('create-a') as unknown as SaveV2,
      }),
      saves.upsert(ctx.db, {
        userId,
        slot: 6,
        expected: null,
        save: makeSave('create-b') as unknown as SaveV2,
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected?.reason).toMatchObject({ status: 409, code: 'SAVE_CONFLICT' });
  });

  it('repo 并发导入覆盖：ON CONFLICT 后重试更新，两笔都成功', async () => {
    const results = await Promise.allSettled([
      saves.upsert(ctx.db, {
        userId,
        slot: 5,
        expected: null,
        force: true,
        save: makeSave('import-a') as unknown as SaveV2,
      }),
      saves.upsert(ctx.db, {
        userId,
        slot: 5,
        expected: null,
        force: true,
        save: makeSave('import-b') as unknown as SaveV2,
      }),
    ]);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    const versions = results.map((r) => (r.status === 'fulfilled' ? r.value.version : 0));
    expect(versions.sort()).toEqual([1, 2]);
  });

  it('PUT 只收 v2 信封：旧信封被拒', async () => {
    const legacy = {
      format: 'wxcs3-save',
      version: '10.2',
      savedAt: 1,
      state: { seed: 1, xRealm: 0 },
    };
    const res = await put(2, legacy);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } });
  });

  it('导入旧档：规整成 v2，并回报来源', async () => {
    const legacy = {
      format: 'wxcs3-save',
      version: '10.2',
      savedAt: 1_700_000_000_000,
      state: { seed: 987654, xRealm: 3, dao: '陈玄', age: 41, turn: 120, cultivation: 'xian' },
    };
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/saves/3/import',
      payload: legacy,
      headers: auth(token),
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as Record<string, unknown>;
    expect(body).toMatchObject({
      slot: 3,
      migratedFrom: 'legacy/10.2',
      meta: { dao: '陈玄', realm: 3, age: 41 },
    });

    const back = await ctx.app.inject({ method: 'GET', url: '/saves/3', headers: auth(token) });
    const save = back.json() as { state: unknown; seed: string; contentVersion: string };
    expect(save).toMatchObject({ seed: '987654', contentVersion: CONTENT_VERSION });
    expect(isGameState(save.state)).toBe(true);

    const overwrite = await ctx.app.inject({
      method: 'POST',
      url: '/saves/3/import',
      payload: { ...legacy, state: { ...legacy.state, dao: '覆盖后的道号' } },
      headers: auth(token),
    });
    expect(overwrite.statusCode).toBe(200);
    expect(overwrite.json()).toMatchObject({ version: 2, migratedFrom: 'legacy/10.2' });
  });

  it('导入 v2：覆盖为迁移且完整校验的 state，拒绝坏状态与信封错配', async () => {
    const state = createGame({ seed: 'v2-import', contentVersion: CONTENT_VERSION, now: 123 });
    const envelope = {
      format: 'wendao-save',
      version: 2,
      contentVersion: CONTENT_VERSION,
      savedAt: 123,
      seed: 'v2-import',
      state,
    };
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/saves/9/import',
      payload: envelope,
      headers: auth(token),
    });
    expect(created.statusCode).toBe(201);
    const back = await ctx.app.inject({ method: 'GET', url: '/saves/9', headers: auth(token) });
    expect(isGameState(back.json().state)).toBe(true);

    const broken = {
      ...envelope,
      state: { ...state, meta: { ...state.meta, rngState: 'bad' } },
    };
    const invalid = await ctx.app.inject({
      method: 'POST',
      url: '/saves/9/import',
      payload: broken,
      headers: auth(token),
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: { code: 'SAVE_STATE_INVALID' } });

    const mismatch = await ctx.app.inject({
      method: 'POST',
      url: '/saves/9/import',
      payload: { ...envelope, seed: 'different' },
      headers: auth(token),
    });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json()).toMatchObject({ error: { code: 'SAVE_ENVELOPE_MISMATCH' } });
  });

  it('导入裸 state 也认', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/saves/4/import',
      payload: { seed: 42, xRealm: 2, dao: '散人' },
      headers: auth(token),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ migratedFrom: 'legacy/bare' });
  });

  it('认不出的东西：400，不静默兜底', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/saves/5/import',
      payload: { hello: 'world' },
      headers: auth(token),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'SAVE_UNRECOGNIZED' } });
  });

  it('存档过大：413', async () => {
    const big = makeSave('seed-big', { state: { blob: 'x'.repeat(100 * 1024) } });
    const res = await put(6, big);
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ error: { code: 'SAVE_TOO_LARGE' } });
  });

  it('meta 只收白名单且限制 4KiB，导入与覆盖不能绕过', async () => {
    const unknown = makeSave('meta-unknown', { meta: { dao: '无名', secret: 'no' } });
    expect((await put(0, unknown)).statusCode).toBe(400);

    const hugeMeta = makeSave('meta-huge', { meta: { dao: 'x'.repeat(5000) } });
    expect((await put(0, hugeMeta)).statusCode).toBe(400);

    const state = createGame({ seed: 'meta-import', contentVersion: CONTENT_VERSION, now: 1 });
    const imported = await ctx.app.inject({
      method: 'POST',
      url: '/saves/0/import',
      payload: {
        format: 'wendao-save',
        version: 2,
        contentVersion: CONTENT_VERSION,
        savedAt: 1,
        seed: 'meta-import',
        state,
        meta: { dao: '无名', extra: true },
      },
      headers: auth(token),
    });
    expect(imported.statusCode).toBe(400);
  });

  it('state + meta 合计超过上限返回 413', async () => {
    const body = makeSave('combined-large', {
      state: { blob: 'x'.repeat(64 * 1024 - 64) },
      meta: {
        dao: 'd'.repeat(64),
        realm: 1,
        age: 22,
        turn: 3,
        cultivation: 'c'.repeat(64),
      },
    });
    const res = await put(0, body);
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ error: { code: 'SAVE_TOO_LARGE' } });
  });

  it('列表再次清洗历史脏 meta，不泄露超白名单内容', async () => {
    await ctx.db.query('update saves set meta = $1::jsonb where user_id = $2 and slot = 9', [
      JSON.stringify({ dao: '无名', secret: 'x'.repeat(100 * 1024) }),
      userId,
    ]);
    const res = await ctx.app.inject({ method: 'GET', url: '/saves', headers: auth(token) });
    const body = res.json() as { saves: { slot: number; meta: Record<string, unknown> }[] };
    expect(body.saves.find((save) => save.slot === 9)?.meta).toEqual({});
    expect(res.body).not.toContain('secret');
    expect(Buffer.byteLength(res.body)).toBeLessThan(4 * 1024 + 4096);
  });

  it('弱 If-Match W/"1" 可更新', async () => {
    const res = await put(9, makeSave('weak-etag'), { 'if-match': 'W/"1"' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ version: 2 });
  });

  it('槽位越界：400', async () => {
    const res = await put(99, makeSave());
    expect(res.statusCode).toBe(400);
  });

  it('跨账号隔离：B 看不到 A 的档', async () => {
    const b = await registerUser(ctx, 'other@example.com', '他人');
    const res = await ctx.app.inject({ method: 'GET', url: '/saves/1', headers: auth(b.access) });
    expect(res.statusCode).toBe(404);
    const list = await ctx.app.inject({ method: 'GET', url: '/saves', headers: auth(b.access) });
    expect((list.json() as { saves: unknown[] }).saves).toHaveLength(0);
  });

  it('删除：204，再删 404', async () => {
    const first = await ctx.app.inject({ method: 'DELETE', url: '/saves/4', headers: auth(token) });
    expect(first.statusCode).toBe(204);
    const again = await ctx.app.inject({ method: 'DELETE', url: '/saves/4', headers: auth(token) });
    expect(again.statusCode).toBe(404);
  });

  it('命令历史随云存档往返，但列表摘要不返回大字段', async () => {
    await ctx.db.query('delete from saves where user_id = $1 and slot = 8', [userId]);
    const commands = [
      { name: 'create', args: { name: '云档道人' } },
      { name: 'advance-xun', args: { n: 1 } },
    ];
    const written = await put(
      8,
      makeSave('commands-roundtrip', { meta: { dao: '云档道人', commands } }),
    );
    expect(written.statusCode).toBe(201);

    const detail = await ctx.app.inject({ method: 'GET', url: '/saves/8', headers: auth(token) });
    expect(detail.json().meta.commands).toEqual(commands);

    const list = await ctx.app.inject({ method: 'GET', url: '/saves', headers: auth(token) });
    const summary = (list.json().saves as { slot: number; meta: Record<string, unknown> }[]).find(
      (save) => save.slot === 8,
    );
    expect(summary?.meta).toEqual({ dao: '云档道人' });
  });

  it('未登录：401', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/saves' });
    expect(res.statusCode).toBe(401);
  });
});
