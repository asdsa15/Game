import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeTestCtx } from './helpers.ts';

const built = existsSync(new URL('../../web/dist/index.html', import.meta.url));

describe('生产静态站点', () => {
  it.skipIf(!built)(
    '同源提供 SPA 回退、静态资源和 JSON API',
    async () => {
      const ctx = await makeTestCtx({ nodeEnv: 'production' });
      try {
        const page = await ctx.app.inject({
          method: 'GET',
          url: '/play',
          headers: { accept: 'text/html' },
        });
        expect(page.statusCode).toBe(200);
        expect(page.body).toContain('<div id="app"></div>');
        const health = await ctx.app.inject({ method: 'GET', url: '/healthz' });
        expect(health.statusCode).toBe(200);
        expect(health.json()).toMatchObject({ ok: true });
        const missingAsset = await ctx.app.inject({
          method: 'GET',
          url: '/missing.js',
          headers: { accept: 'text/html' },
        });
        expect(missingAsset.statusCode).toBe(404);
      } finally {
        await ctx.close();
      }
    },
    20_000,
  );
});
