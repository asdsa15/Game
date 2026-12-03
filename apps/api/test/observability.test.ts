import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OBS_KINDS } from '../src/routes/analytics.ts';
import { auth, makeTestCtx, registerUser } from './helpers.ts';

/** 客户端与服务端的观测类别枚举必须一致，否则整批上报会被 400 拒掉。 */
const WEB_SOURCE = readFileSync(new URL('../../web/src/observability.ts', import.meta.url), 'utf8');

function webKinds(): string[] {
  const block = /export const OBS_KINDS = \[([\s\S]*?)\] as const/.exec(WEB_SOURCE);
  if (!block) throw new Error('web observability.ts 缺少 OBS_KINDS');
  return [...block[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
}

const sampleBatch = {
  contentVersion: '6.2.0',
  client: 'client-1',
  sentAt: 1_766_000_000_000,
  entries: [
    {
      kind: 'copy.fallback',
      reason: 'missing-key',
      key: 'btn.act',
      message: '',
      source: '',
      outcome: '',
      count: 3,
      durationMsTotal: 0,
      durationMsMax: 0,
    },
    {
      kind: 'cloud.sync',
      reason: 'sync',
      key: '',
      message: 'status 409',
      source: '',
      outcome: 'conflict',
      count: 1,
      durationMsTotal: 812,
      durationMsMax: 812,
    },
  ],
};

describe('前端观测批次', () => {
  it('登录玩家可上报批次，服务端 204 且不落库', async () => {
    const ctx = await makeTestCtx();
    try {
      const user = await registerUser(ctx, 'obs@example.com', '观测玩家');
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: sampleBatch,
      });
      expect(res.statusCode).toBe(204);
      // 观测数据只进日志：既有的漏斗表不受影响。
      const rows = await ctx.db.query<{ count: string }>(
        'select count(*) as count from analytics_events',
      );
      expect(Number(rows.rows[0]?.count ?? 0)).toBe(0);
    } finally {
      await ctx.close();
    }
  }, 20_000);

  it('未登录一律 401', async () => {
    const ctx = await makeTestCtx();
    try {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        payload: sampleBatch,
      });
      expect(res.statusCode).toBe(401);
    } finally {
      await ctx.close();
    }
  }, 20_000);

  it('类别不在枚举内时 400，整批拒绝（不做部分接收）', async () => {
    const ctx = await makeTestCtx();
    try {
      const user = await registerUser(ctx, 'obs2@example.com', '观测玩家');
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: {
          ...sampleBatch,
          entries: [{ ...sampleBatch.entries[0], kind: 'made.up' }],
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } });
    } finally {
      await ctx.close();
    }
  }, 20_000);

  it('多余字段被拒：观测信封不能塞进 URL/存档/凭证', async () => {
    const ctx = await makeTestCtx();
    try {
      const user = await registerUser(ctx, 'obs3@example.com', '观测玩家');
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: {
          ...sampleBatch,
          entries: [{ ...sampleBatch.entries[0], stack: 'at foo (bar.js:1:1)' }],
        },
      });
      expect(res.statusCode).toBe(400);
      const topLevel = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: { ...sampleBatch, url: 'https://secret.example/x' },
      });
      expect(topLevel.statusCode).toBe(400);
    } finally {
      await ctx.close();
    }
  }, 20_000);

  it('空批次与超长字段被拒', async () => {
    const ctx = await makeTestCtx();
    try {
      const user = await registerUser(ctx, 'obs4@example.com', '观测玩家');
      const empty = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: { ...sampleBatch, entries: [] },
      });
      expect(empty.statusCode).toBe(400);
      const long = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/observability',
        headers: auth(user.access),
        payload: {
          ...sampleBatch,
          entries: [{ ...sampleBatch.entries[0], message: 'x'.repeat(201) }],
        },
      });
      expect(long.statusCode).toBe(400);
    } finally {
      await ctx.close();
    }
  }, 20_000);

  it('客户端与服务端的类别清单逐项一致', () => {
    expect(webKinds()).toEqual([...OBS_KINDS]);
    // 顺带锁住服务端枚举本身：改这里就必须同步改客户端。
    expect([...OBS_KINDS]).toEqual([
      'web.error',
      'web.rejection',
      'copy.fallback',
      'art.missing',
      'panel.error',
      'cloud.sync',
    ]);
  });
});
