import { randomUUID } from 'node:crypto';
import type {
  AdminAuditRow,
  ContentReleaseCreateBody,
  ContentReleaseDetail,
  ContentReleaseSummary,
} from '../../../../packages/contracts/src/content.ts';
import type { Db } from '../db.ts';
import { conflict } from '../lib/errors.ts';

export const CONTENT_RELEASE_CREATE_ACTION = 'content_release.create';

interface ReleaseRow {
  id: string;
  version: string;
  note: string | null;
  payload: Record<string, unknown>;
  published_at: string | Date;
  author_id: string;
  author_nickname: string;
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
                         r.author_id, u.nickname as author_nickname`;

function toSummary(row: ReleaseRow): ContentReleaseSummary {
  return {
    id: row.id,
    version: row.version,
    note: row.note,
    publishedAt: new Date(row.published_at).toISOString(),
    authorId: row.author_id,
    authorNickname: row.author_nickname,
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
        const inserted = await tx.query<ReleaseRow>(
          `insert into content_releases (id, version, payload, note, author_id)
           values ($1, $2, $3::jsonb, $4, $5)
           returning id, version, payload, note, published_at, author_id`,
          [id, input.version, JSON.stringify(input.payload), input.note ?? null, authorId],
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
