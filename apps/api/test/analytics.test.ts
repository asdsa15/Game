import { describe, expect, it } from 'vitest';
import { auth, makeTestCtx, registerUser } from './helpers.ts';

describe('匿名运营事件', () => {
  it('登录玩家可上报开局与漏斗，管理端可聚合且不记录命令文本', async () => {
    const ctx = await makeTestCtx();
    try {
      const user = await registerUser(ctx, 'analytics@example.com', '统计玩家');
      await ctx.db.query("update users set role = 'admin' where id = $1", [user.userId]);
      for (const body of [
        { event: 'start', step: 'start' },
        { event: 'funnel', step: 'combat' },
      ]) {
        const res = await ctx.app.inject({
          method: 'POST',
          url: '/analytics/event',
          headers: auth(user.access),
          payload: body,
        });
        expect(res.statusCode).toBe(204);
      }
      const stats = await ctx.app.inject({
        method: 'GET',
        url: '/admin/stats',
        headers: auth(user.access),
      });
      expect(stats.json()).toMatchObject({ starts: 1, funnel: [{ step: 'combat', count: 1 }] });
      expect((stats.json() as { note: string }).note).toContain('不记录命令文本');
      const guest = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/event',
        payload: { event: 'start', step: 'start' },
      });
      expect(guest.statusCode).toBe(401);
      const invalid = await ctx.app.inject({
        method: 'POST',
        url: '/analytics/event',
        headers: auth(user.access),
        payload: { event: 'start', step: 'bad' },
      });
      expect(invalid.statusCode).toBe(400);
    } finally {
      await ctx.close();
    }
  }, 20_000);
});
