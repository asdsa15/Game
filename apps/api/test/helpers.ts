import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { makeDb } from '../src/db.ts';
import { pgliteAdapter } from '../src/db-pglite.ts';
import { makeTokens } from '../src/lib/tokens.ts';
import { buildApp } from '../src/app.ts';
import type { Config } from '../src/env.ts';

const SCHEMA = readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8');

export const TEST_SECRET = 'test-secret-0123456789abcdef0123456789';

export const testConfig: Config = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 0,
  trustProxy: false,
  dbDriver: 'pglite',
  pgliteDir: 'memory',
  databaseUrl: '',
  jwtSecret: TEST_SECRET,
  accessTtl: 900,
  refreshTtl: 2_592_000,
  corsOrigins: ['http://localhost:5173'],
  cookieSecure: false,
  registrationEnabled: true,
  bodyLimit: 2 * 1024 * 1024,
  saveBytesMax: 64 * 1024,
  pgliteQueueMax: 100,
  pgliteQueueTimeoutMs: 5000,
  sentryDsn: '',
};

/**
 * 测试库与运行库是同一个实现（src/db-pglite.ts 的适配器），
 * 所以测出来的行为就是玩家实际跑出来的行为——不需要 Docker，也不需要装 Postgres。
 */
export interface TestCtx {
  app: Awaited<ReturnType<typeof buildApp>>;
  db: ReturnType<typeof makeDb>;
  pg: PGlite;
  close: () => Promise<void>;
}

export async function makeTestCtx(overrides: Partial<Config> = {}): Promise<TestCtx> {
  const pg = new PGlite();
  await pg.exec(SCHEMA);
  const db = makeDb(pgliteAdapter(pg));
  const config: Config = { ...testConfig, ...overrides };
  const tokens = makeTokens(config.jwtSecret, config.accessTtl);
  const backup = async (): Promise<Uint8Array> => {
    const blob = await pg.dumpDataDir('gzip');
    return new Uint8Array(await blob.arrayBuffer());
  };
  const app = await buildApp({ config, db, tokens, backup });
  await app.ready();
  return {
    app,
    db,
    pg,
    close: async () => {
      await app.close();
      await pg.close();
    },
  };
}

/** 从 set-cookie 里取某个 cookie 的值 */
export function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | null {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : [];
  for (const line of list) {
    const m = new RegExp(`(?:^|,\\s*)${name}=([^;]+)`).exec(line);
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return null;
}

export async function registerUser(
  ctx: TestCtx,
  email = 'a@example.com',
  nickname = '试道',
  password = 'password123',
): Promise<{ access: string; refresh: string; userId: string }> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email, nickname, password },
  });
  if (res.statusCode !== 201) throw new Error('注册失败：' + res.body);
  const body = res.json() as { accessToken: string; user: { id: string } };
  const refresh = cookieOf(res, 'wd_rt');
  if (!refresh) throw new Error('注册未下发 refresh cookie');
  return { access: body.accessToken, refresh, userId: body.user.id };
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export function makeSave(
  seed = 'seed-1',
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    format: 'wendao-save',
    version: 2,
    contentVersion: '0.1.0',
    savedAt: Date.now(),
    seed,
    state: { seed, xRealm: 1, dao: '无名', age: 22, turn: 3 },
    meta: { dao: '无名', realm: 1, age: 22 },
    ...over,
  };
}
