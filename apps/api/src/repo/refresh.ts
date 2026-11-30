import { randomUUID } from 'node:crypto';
import type { Db, QueryResult } from '../db.ts';

export interface RefreshRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by: string | null;
}

interface RefreshIssueInput {
  userId: string;
  tokenHash: string;
  ttlSec: number;
}

async function insertRefreshToken(db: Db, input: RefreshIssueInput, id: string): Promise<void> {
  await db.query(
    `insert into refresh_tokens (id, user_id, token_hash, expires_at)
     values ($1, $2, $3, now() + ($4 || ' seconds')::interval)`,
    [id, input.userId, input.tokenHash, String(input.ttlSec)],
  );
}

export const refreshTokens = {
  async issue(db: Db, input: RefreshIssueInput): Promise<string> {
    const id = randomUUID();
    await insertRefreshToken(db, input, id);
    return id;
  },

  /** 只认"未撤销且未过期"的令牌 */
  async findActive(db: Db, tokenHash: string): Promise<RefreshRow | null> {
    const r = await db.query<RefreshRow>(
      `select id, user_id, token_hash, expires_at, revoked_at, replaced_by
         from refresh_tokens
        where token_hash = $1
          and revoked_at is null
          and expires_at > now()`,
      [tokenHash],
    );
    return r.rows[0] ?? null;
  },

  /**
   * 原子轮换：锁住旧令牌，只有实际撤销它的一路才能写入替代令牌。
   * 撤销与签发同事务，任一步失败都会回滚，避免并发请求都签发成功。
   */
  async rotate(
    db: Db,
    input: { tokenHash: string; nextTokenHash: string; ttlSec: number },
  ): Promise<{ id: string; userId: string } | null> {
    return db.tx(async (tx) => {
      const current = await tx.query<RefreshRow>(
        `select id, user_id, token_hash, expires_at, revoked_at, replaced_by
           from refresh_tokens
          where token_hash = $1
            for update`,
        [input.tokenHash],
      );
      const row = current.rows[0];
      if (!row) return null;

      if (row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
        // 重放旧令牌时不能只报错：沿着 replaced_by 递归撤销已经签发的整个后裔家族。
        // 逐层遍历并在同一事务锁住每个后裔；visited 兜住历史脏数据形成的环。
        const visited = new Set<string>();
        const family: string[] = [];
        let currentId: string | null = row.id;
        while (currentId && !visited.has(currentId)) {
          visited.add(currentId);
          family.push(currentId);
          const link: QueryResult<{ replaced_by: string | null }> = await tx.query<{
            replaced_by: string | null;
          }>('select replaced_by from refresh_tokens where id = $1 for update', [currentId]);
          const nextId: string | null = link.rows[0]?.replaced_by ?? null;
          currentId = nextId;
        }
        await tx.query(
          `update refresh_tokens
              set revoked_at = now()
            where id = any($1::uuid[]) and revoked_at is null`,
          [family],
        );
        return null;
      }

      const nextId = randomUUID();
      const revoked = await tx.query<{ id: string }>(
        `update refresh_tokens
            set revoked_at = now(), replaced_by = $2
          where id = $1 and revoked_at is null and expires_at > now()
          returning id`,
        [row.id, nextId],
      );
      if (revoked.rowCount !== 1) return null;

      await insertRefreshToken(
        tx,
        { userId: row.user_id, tokenHash: input.nextTokenHash, ttlSec: input.ttlSec },
        nextId,
      );
      return { id: nextId, userId: row.user_id };
    });
  },

  /** 轮换：旧令牌标记撤销并指向新令牌 */
  async revoke(db: Db, id: string, replacedBy?: string): Promise<void> {
    await db.query(
      'update refresh_tokens set revoked_at = now(), replaced_by = $2 where id = $1 and revoked_at is null',
      [id, replacedBy ?? null],
    );
  },

  /** 登出全端：用在"改密码 / 疑似泄露" */
  async revokeAllForUser(db: Db, userId: string): Promise<number> {
    const r = await db.query(
      'update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null',
      [userId],
    );
    return r.rowCount;
  },
};
