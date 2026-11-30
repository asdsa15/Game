import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeTestCtx } from './helpers.ts';

function packageVersion(relative: string): string {
  const file = new URL(relative, import.meta.url);
  return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
}

const version = packageVersion('../package.json');

describe('用户端版本', () => {
  it('根项目、Web、API 与桌面版本一致', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/);
    expect(packageVersion('../../web/package.json')).toBe(version);
    expect(packageVersion('../../../desktop/package.json')).toBe(version);
  });

  it('health 报告当前 API 包版本，而不是旧回退版本', async () => {
    const ctx = await makeTestCtx();
    try {
      const response = await ctx.app.inject({ method: 'GET', url: '/healthz' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ ok: true, version });
    } finally {
      await ctx.close();
    }
  }, 20_000);
});
