import { describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { createGame, isGameState } from '@wendao/core';
import { makeDb, type Connectable } from '../src/db.ts';
import { loadConfig } from '../src/env.ts';
import { pgliteAdapter } from '../src/db-pglite.ts';
import { hashPassword, verifyDummyPassword, verifyPassword } from '../src/lib/password.ts';
import { makeTokens } from '../src/lib/tokens.ts';
import { normalizeSave, pickMeta, SaveV2Schema } from '../src/lib/save.ts';
import { computeScore, ENDING_BONUS, KNOWN_ENDINGS } from '../src/lib/score.ts';

describe('PGlite 适配器', () => {
  it('事务串行执行，普通查询仍可完成且不死锁', async () => {
    const pg = new PGlite();
    const db = makeDb(pgliteAdapter(pg));
    let active = 0;
    let maxActive = 0;
    const runTx = (id: number) =>
      db.tx(async (tx) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await tx.query('select $1::int as id', [id]);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active -= 1;
        return id;
      });

    try {
      const [ordinary, ids] = await Promise.all([
        db.query<{ n: number }>('select 42 as n'),
        Promise.all([runTx(1), runTx(2), runTx(3)]),
      ]);
      expect(ordinary.rows).toEqual([{ n: 42 }]);
      expect(ids).toEqual([1, 2, 3]);
      expect(maxActive).toBe(1);
    } finally {
      await pg.close();
    }
  }, 20_000);

  it('等待队列有界：超时和满队返回明确 503，取消后不阻塞后续操作', async () => {
    const pg = new PGlite();
    const db = makeDb(pgliteAdapter(pg, { maxQueue: 1, queueTimeoutMs: 50 }));
    let unblock!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const blocker = db.tx(async (tx) => {
      await tx.query('select 1');
      entered();
      await gate;
    });
    try {
      await started;
      const waiting = db.query('select 2');
      const assertions = [
        expect(waiting).rejects.toMatchObject({ status: 503, code: 'DB_QUEUE_TIMEOUT' }),
        expect(db.query('select 3')).rejects.toMatchObject({ status: 503, code: 'DB_QUEUE_FULL' }),
      ];
      await Promise.all(assertions);

      const controller = new AbortController();
      const cancelled = db.query('select 4', [], controller.signal);
      controller.abort();
      await expect(cancelled).rejects.toMatchObject({ status: 503, code: 'DB_QUEUE_CANCELLED' });

      unblock();
      await blocker;
      await expect(db.query('select 5 as n')).resolves.toMatchObject({ rows: [{ n: 5 }] });
    } finally {
      unblock();
      await blocker;
      await pg.close();
    }
  }, 20_000);
});

describe('数据库事务边界', () => {
  it('没有 connect 的驱动直接拒绝事务，不静默退化', async () => {
    const queryOnly = {
      query: async () => ({ rows: [{ n: 1 }], rowCount: 1 }),
    } as unknown as Connectable;
    const db = makeDb(queryOnly);
    await expect(db.query('select 1')).resolves.toMatchObject({ rows: [{ n: 1 }] });
    let called = false;
    await expect(
      db.tx(async () => {
        called = true;
      }),
    ).rejects.toThrow('不支持事务');
    expect(called).toBe(false);
  });
});

describe('运行时配置', () => {
  it('trustProxy 默认 false，支持显式跳数与 IP/CIDR 白名单', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).trustProxy).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig({ NODE_ENV: 'test', TRUST_PROXY: '10.0.0.0/8, ::1' }).trustProxy).toEqual([
      '10.0.0.0/8',
      '::1',
    ]);
    expect(() => loadConfig({ NODE_ENV: 'test', TRUST_PROXY: 'true' })).toThrow('TRUST_PROXY');
    expect(() => loadConfig({ NODE_ENV: 'test', TRUST_PROXY: 'proxy.example.com' })).toThrow(
      'TRUST_PROXY',
    );
  });
});

describe('口令散列', () => {
  it('同一口令两次散列不同（有盐），但都能验回来', async () => {
    const h1 = await hashPassword('password123');
    const h2 = await hashPassword('password123');
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('password123', h1)).toBe(true);
    expect(await verifyPassword('password123', h2)).toBe(true);
  });

  it('错口令不通过', async () => {
    const h = await hashPassword('password123');
    expect(await verifyPassword('password124', h)).toBe(false);
    expect(await verifyPassword('', h)).toBe(false);
  });

  it('被篡改的散列串不通过，也不抛错', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$1$2$3$bad$bad')).toBe(false);
  });

  it('拒绝过高 N/r，并在账号不存在路径使用可验证的 dummy hash', async () => {
    const hash = await hashPassword('password123');
    const parts = hash.split('$');
    const hugeN = [parts[0], String(1 << 20), ...parts.slice(2)].join('$');
    const hugeR = [parts[0], parts[1], '32', ...parts.slice(3)].join('$');
    expect(await verifyPassword('password123', hugeN)).toBe(false);
    expect(await verifyPassword('password123', hugeR)).toBe(false);
    await expect(verifyDummyPassword('not-the-dummy-password')).resolves.toBe(false);
  });
});

describe('令牌', () => {
  const t = makeTokens('0123456789abcdef0123456789abcdef', 900);

  it('签发的 access 能验回来，载荷一致', async () => {
    const token = await t.signAccess({ sub: 'u1', role: 'player', nick: '无名' });
    const claims = await t.verifyAccess(token);
    expect(claims).toMatchObject({ sub: 'u1', role: 'player', nick: '无名' });
  });

  it('换密钥签的令牌验不过', async () => {
    const other = makeTokens('ffffffffffffffffffffffffffffffff', 900);
    const token = await other.signAccess({ sub: 'u1', role: 'player', nick: 'x' });
    await expect(t.verifyAccess(token)).rejects.toBeTruthy();
  });

  it('refresh 是随机串，只存散列且散列稳定', () => {
    const a = t.newRefresh();
    const b = t.newRefresh();
    expect(a).not.toBe(b);
    expect(t.hashRefresh(a)).toHaveLength(64);
    expect(t.hashRefresh(a)).toBe(t.hashRefresh(a));
    expect(t.hashRefresh(a)).not.toBe(t.hashRefresh(b));
  });
});

describe('存档规整', () => {
  it('v2：迁移并完整解析 state，核对种子与内容版本', () => {
    const state = createGame({ seed: 's', contentVersion: '0.1.0', now: 1 });
    const v2 = {
      format: 'wendao-save',
      version: 2,
      contentVersion: '0.1.0',
      savedAt: 1,
      seed: 's',
      state,
    };
    const out = normalizeSave(v2);
    expect(out.from).toBe('v2');
    expect(out.save.seed).toBe('s');
    expect(isGameState(out.save.state)).toBe(true);
    expect(() => normalizeSave({ ...v2, seed: 'other' })).toThrowError(
      expect.objectContaining({ code: 'SAVE_ENVELOPE_MISMATCH' }),
    );
    expect(() => normalizeSave({ ...v2, contentVersion: 'other' })).toThrowError(
      expect.objectContaining({ code: 'SAVE_ENVELOPE_MISMATCH' }),
    );
  });

  it('v2：坏 state 不会被原样透传', () => {
    const valid = createGame({ seed: 's', contentVersion: '0.1.0', now: 1 });
    const v2 = {
      format: 'wendao-save',
      version: 2,
      contentVersion: '0.1.0',
      savedAt: 1,
      seed: 's',
      state: { ...valid, meta: { ...valid.meta, rngState: 'bad' } },
    };
    expect(() => normalizeSave(v2)).toThrowError(
      expect.objectContaining({ code: 'SAVE_STATE_INVALID' }),
    );
  });

  it('旧信封：迁移成当前 GameState，内容版本与摘要来自迁移结果', () => {
    const out = normalizeSave({
      format: 'wxcs3-save',
      version: '10.2',
      savedAt: 123,
      state: { seed: 7788, xRealm: 4, dao: '老道', age: 88 },
    });
    expect(out.from).toBe('legacy/10.2');
    expect(out.save).toMatchObject({
      format: 'wendao-save',
      version: 2,
      contentVersion: CONTENT_VERSION,
      savedAt: 123,
      seed: '7788',
      meta: { dao: '老道', realm: 4, age: 88 },
    });
    expect(isGameState(out.save.state)).toBe(true);
    if (!isGameState(out.save.state)) throw new Error('迁移后不是 GameState');
    expect(out.save.state.meta).toMatchObject({
      stateVersion: 5,
      contentVersion: CONTENT_VERSION,
      importedFrom: 'legacy/10.2',
    });
  });

  it('旧档没存种子：用版本号派生，可读档但不承诺可复现', () => {
    const out = normalizeSave({ format: 'wxcs3-save', version: '9.1', state: { xRealm: 0 } });
    expect(out.save.seed).toBe('legacy:9.1');
  });

  it('裸 state 也认并迁移成 GameState', () => {
    const out = normalizeSave({ seed: 5, xRealm: 2, dao: '散人' });
    expect(out.from).toBe('legacy/bare');
    expect(out.save.contentVersion).toBe(CONTENT_VERSION);
    expect(out.save.meta).toMatchObject({ dao: '散人', realm: 2 });
    expect(isGameState(out.save.state)).toBe(true);
  });

  it('认不出的输入直接抛 400，不静默兜底', () => {
    expect(() => normalizeSave({ foo: 1 })).toThrowError(/存档格式无法识别/);
    expect(() => normalizeSave(null)).toThrowError();
    expect(() => normalizeSave('string')).toThrowError();
  });

  it('pickMeta 只留可展示字段，且截断超长字符串', () => {
    const meta = pickMeta({ dao: 'x'.repeat(200), xRealm: 3.9, age: 20, 别的: 1 });
    expect(String(meta.dao)).toHaveLength(64);
    expect(meta.realm).toBe(3); // 取整
    expect(meta).not.toHaveProperty('别的');
  });

  it('v2 schema 拒绝缺字段', () => {
    expect(SaveV2Schema.safeParse({ format: 'wendao-save', version: 2 }).success).toBe(false);
    expect(SaveV2Schema.safeParse({ format: 'wendao-save', version: 3 }).success).toBe(false);
  });
});

describe('计分', () => {
  it('公式：境界×1000 + 寿元×10 + 结局档次', () => {
    expect(computeScore({ realm: 5, age: 120, ending: 'guowei' })).toBe(7700);
    expect(computeScore({ realm: 0, age: 0, ending: 'fall' })).toBe(0);
  });

  it('未知结局按 0 分算（接口层会先拦掉）', () => {
    expect(computeScore({ realm: 1, age: 10, ending: 'unknown' })).toBe(1 * 1000 + 100);
  });

  it('负值不产生负分', () => {
    expect(computeScore({ realm: -3, age: -10, ending: 'fall' })).toBe(0);
  });

  it('十八个结局都登记了档次（Feat-2 新增 yinsi）', () => {
    expect(Object.keys(ENDING_BONUS)).toHaveLength(18);
  });

  it('KNOWN_ENDINGS 必须覆盖内容包 ENDINGS 表全集（新增结局先登记再上线）', () => {
    const rows = Array.isArray(CONTENT.ENDINGS)
      ? (CONTENT.ENDINGS as Record<string, unknown>[])
      : [];
    expect(rows.length).toBeGreaterThan(0);
    const ids = rows.map((row) => String(row?.id ?? '')).filter(Boolean);
    expect(ids).toContain('zhengjue');
    expect(ids).toContain('mojue');
    expect(ids).toContain('shenjun');
    expect(ids).toContain('shenge');
    expect(ids).toContain('xieju');
    expect(ids).toContain('yinsi');
    const missing = ids.filter((id) => !KNOWN_ENDINGS.includes(id));
    expect(missing).toEqual([]);
  });
});
