import { randomUUID } from 'node:crypto';
import type {
  AdminAuditRow,
  ContentReleaseCreateBody,
  ContentReleaseDetail,
  ContentReleaseSummary,
} from '@wendao/contracts';
import type { Db } from '../db.ts';
import { conflict, badRequest, notFound } from '../lib/errors.ts';
import { hashString, stableStringify } from '@wendao/core';
import { validateContent } from '@wendao/content';

export const CONTENT_RELEASE_CREATE_ACTION = 'content_release.create';

interface ReleaseRow {
  id: string;
  version: string;
  note: string | null;
  payload: Record<string, unknown>;
  published_at: string | Date;
  author_id: string;
  author_nickname: string;
  rollout_percent: number;
  digest: string;
}

interface AuditRow {
  id: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  created_at: string | Date;
  actor_id: string;
  actor_nickname: string;
}

const RELEASE_COLUMNS = `r.id, r.version, r.note, r.payload, r.published_at,
                         r.author_id, u.nickname as author_nickname,
                         r.rollout_percent, r.digest`;

function toSummary(row: ReleaseRow): ContentReleaseSummary {
  return {
    id: row.id,
    version: row.version,
    note: row.note,
    publishedAt: new Date(row.published_at).toISOString(),
    authorId: row.author_id,
    authorNickname: row.author_nickname,
    rolloutPercent: row.rollout_percent,
    digest: row.digest,
  };
}

function toAuditRow(row: AuditRow): AdminAuditRow {
  return {
    id: row.id,
    action: row.action,
    target: row.target,
    detail: row.detail,
    createdAt: new Date(row.created_at).toISOString(),
    actorId: row.actor_id,
    actorNickname: row.actor_nickname,
  };
}

/** 发布/提升灰度/重放前的统一内容边界：没有完整 tables 或语义校验失败都拒绝。 */
export function assertReleasePayload(payload: Record<string, unknown>): void {
  const tables = payload.tables;
  if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
    throw badRequest('CONTENT_INVALID', '内容发布必须包含完整 tables 对象');
  }
  const result = validateContent(tables as Record<string, unknown>);
  if (result.issues.length) {
    throw badRequest('CONTENT_INVALID', result.issues[0]?.message ?? '内容校验失败');
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === '23505'
  );
}

export const content = {
  async listReleases(db: Db): Promise<ContentReleaseSummary[]> {
    const r = await db.query<ReleaseRow>(
      `select ${RELEASE_COLUMNS}
         from content_releases r
         join users u on u.id = r.author_id
        order by r.published_at desc, r.id desc`,
    );
    return r.rows.map(toSummary);
  },

  async releaseById(db: Db, id: string): Promise<ContentReleaseDetail | null> {
    const r = await db.query<ReleaseRow>(
      `select ${RELEASE_COLUMNS}
         from content_releases r
         join users u on u.id = r.author_id
        where r.id = $1`,
      [id],
    );
    const row = r.rows[0];
    return row ? { ...toSummary(row), payload: row.payload } : null;
  },

  /** 发布与审计同事务：不能出现已发布但无审计，或审计指向失败的发布。 */
  async createRelease(
    db: Db,
    authorId: string,
    input: ContentReleaseCreateBody,
  ): Promise<ContentReleaseDetail> {
    try {
      return await db.tx(async (tx) => {
        const id = randomUUID();
        const digest = hashString(stableStringify(input.payload)).slice(0, 16);
        // rollout=0 允许先存档草稿；一旦对外可见（>0）就必须通过完整校验。
        if (input.rolloutPercent > 0) assertReleasePayload(input.payload);
        const inserted = await tx.query<ReleaseRow>(
          `insert into content_releases (id, version, payload, note, author_id, rollout_percent, digest)
           values ($1, $2, $3::jsonb, $4, $5, $6, $7)
           returning id, version, payload, note, published_at, author_id, rollout_percent, digest`,
          [
            id,
            input.version,
            JSON.stringify(input.payload),
            input.note ?? null,
            authorId,
            input.rolloutPercent,
            digest,
          ],
        );
        const row = inserted.rows[0];
        if (!row) throw new Error('写入内容发布失败');

        const author = await tx.query<{ nickname: string }>(
          'select nickname from users where id = $1',
          [authorId],
        );
        const nickname = author.rows[0]?.nickname;
        if (nickname === undefined) throw new Error('内容发布作者不存在');

        await tx.query(
          `insert into admin_audit (id, actor_id, action, target, detail)
           values ($1, $2, $3, $4, $5::jsonb)`,
          [
            randomUUID(),
            authorId,
            CONTENT_RELEASE_CREATE_ACTION,
            input.version,
            JSON.stringify({ releaseId: id, version: input.version, note: input.note ?? null }),
          ],
        );

        return {
          ...toSummary({ ...row, author_nickname: nickname }),
          payload: row.payload,
        };
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('RELEASE_EXISTS', '这个内容版本已经发布过');
      throw err;
    }
  },

  async releaseByVersion(db: Db, version: string): Promise<ContentReleaseDetail | null> {
    const r = await db.query<ReleaseRow>(
      `select ${RELEASE_COLUMNS} from content_releases r join users u on u.id = r.author_id where r.version = $1`,
      [version],
    );
    const row = r.rows[0];
    return row ? { ...toSummary(row), payload: row.payload } : null;
  },

  async releaseForBucket(db: Db, bucket: number): Promise<ContentReleaseDetail | null> {
    const r = await db.query<ReleaseRow>(
      `select ${RELEASE_COLUMNS}
         from content_releases r
         join users u on u.id = r.author_id
        where r.rollout_percent > $1
        order by r.published_at desc, r.id desc
        limit 1`,
      [bucket],
    );
    const row = r.rows[0];
    return row ? { ...toSummary(row), payload: row.payload } : null;
  },

  async setRollout(
    db: Db,
    id: string,
    authorId: string,
    rolloutPercent: number,
  ): Promise<ContentReleaseDetail> {
    return db.tx(async (tx) => {
      const updated = await tx.query<ReleaseRow>(
        `update content_releases set rollout_percent = $2 where id = $1
         returning id, version, payload, note, published_at, author_id, rollout_percent, digest`,
        [id, rolloutPercent],
      );
      const row = updated.rows[0];
      if (!row) throw notFound('RELEASE_NOT_FOUND', '内容发布不存在');
      if (rolloutPercent > 0) assertReleasePayload(row.payload);
      const author = await tx.query<{ nickname: string }>(
        'select nickname from users where id = $1',
        [authorId],
      );
      const nickname = author.rows[0]?.nickname;
      if (!nickname) throw new Error('内容发布作者不存在');
      await tx.query(
        `insert into admin_audit (id, actor_id, action, target, detail)
         values ($1, $2, $3, $4, $5::jsonb)`,
        [
          randomUUID(),
          authorId,
          'content_release.rollout',
          id,
          JSON.stringify({ version: row.version, rolloutPercent }),
        ],
      );
      return { ...toSummary({ ...row, author_nickname: nickname }), payload: row.payload };
    });
  },

  async listAudit(db: Db): Promise<AdminAuditRow[]> {
    const r = await db.query<AuditRow>(
      `select a.id, a.action, a.target, a.detail, a.created_at,
              a.actor_id, u.nickname as actor_nickname
         from admin_audit a
         join users u on u.id = a.actor_id
        order by a.created_at desc, a.id desc`,
    );
    return r.rows.map(toAuditRow);
  },
};
