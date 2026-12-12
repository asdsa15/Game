import type { Db } from '../db.ts';
import { conflict } from '../lib/errors.ts';

export interface GrantCodeRow {
  nonce: string;
  origin: 'codec' | 'admin';
  grants: { root: string | null; body: string | null; gongfa: string | null };
  exp: number;
  tokenHash: string;
  issuedBy: string | null;
  usedBy: string | null;
  usedAt: string | null;
  createdAt: string;
}

export const grantsRepo = {
  async recordIssue(
    db: Db,
    input: {
      nonce: string;
      origin: 'codec' | 'admin';
      grants: { root: string | null; body: string | null; gongfa: string | null };
      exp: number;
      tokenHash: string;
      issuedBy: string;
    },
  ): Promise<void> {
    await db.query(
      `insert into grant_codes (nonce, origin, grants, exp, token_hash, issued_by)
       values ($1, $2, $3::jsonb, $4, $5, $6)`,
      [
        input.nonce,
        input.origin,
        JSON.stringify(input.grants),
        input.exp,
        input.tokenHash,
        input.issuedBy,
      ],
    );
  },

  async listRecent(db: Db, limit = 50): Promise<GrantCodeRow[]> {
    const r = await db.query<{
      nonce: string;
      origin: 'codec' | 'admin';
      grants: { root: string | null; body: string | null; gongfa: string | null };
      exp: string | number;
      token_hash: string;
      issued_by: string | null;
      used_by: string | null;
      used_at: Date | string | null;
      created_at: Date | string;
    }>(
      `select nonce, origin, grants, exp, token_hash, issued_by, used_by, used_at, created_at
         from grant_codes
        order by created_at desc
        limit $1`,
      [limit],
    );
    return r.rows.map((row) => ({
      nonce: row.nonce,
      origin: row.origin,
      grants: row.grants,
      exp: Number(row.exp),
      tokenHash: row.token_hash,
      issuedBy: row.issued_by,
      usedBy: row.used_by,
      usedAt: row.used_at ? new Date(row.used_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  },

  /**
   * 原子核销授权 nonce（防同一一次性授权码跨账号或跨局重复兑现）。
   * 即使令牌为离线签名颁发（未先写库），首次核销也会落库占位。
   */
  async claim(
    db: Db,
    input: {
      nonce: string;
      origin: 'codec' | 'admin';
      grants: { root: string | null; body: string | null; gongfa: string | null };
      exp: number;
      tokenHash: string;
      userId: string;
    },
  ): Promise<void> {
    await db.query(
      `insert into grant_codes (nonce, origin, grants, exp, token_hash, used_by, used_at)
       values ($1, $2, $3::jsonb, $4, $5, null, null)
       on conflict (nonce) do nothing`,
      [input.nonce, input.origin, JSON.stringify(input.grants), input.exp, input.tokenHash],
    );
    const updated = await db.query<{ nonce: string }>(
      `update grant_codes
          set used_by = $2, used_at = now()
        where nonce = $1 and used_at is null
       returning nonce`,
      [input.nonce, input.userId],
    );
    if (!updated.rows.length) {
      throw conflict('GRANT_ALREADY_USED', '此授权码已被核销');
    }
  },
};
