import { randomUUID } from 'node:crypto';
import type { Db } from '../db.ts';
import { conflict } from '../lib/errors.ts';
import { SaveMetaSchema, sanitizeMeta, type SaveV2 } from '../lib/save.ts';

export interface SaveSummary {
  slot: number;
  version: number;
  contentVersion: string;
  seed: string;
  meta: Record<string, unknown>;
  updatedAt: string;
}

export interface SaveRow extends SaveSummary {
  id: string;
  userId: string;
  state: Record<string, unknown>;
}

const toSummary = (r: Record<string, unknown>, includeCommands = true): SaveSummary => {
  const meta = sanitizeMeta(r.meta);
  if (!includeCommands) delete meta.commands;
  return {
    slot: Number(r.slot),
    version: Number(r.version),
    contentVersion: String(r.content_version),
    seed: String(r.seed),
    meta,
    updatedAt: new Date(r.updated_at as string | Date).toISOString(),
  };
};

export const saves = {
  async list(db: Db, userId: string): Promise<SaveSummary[]> {
    const r = await db.query(
      `select slot, version, content_version, seed, meta, updated_at
         from saves where user_id = $1 order by slot asc`,
      [userId],
    );
    return r.rows.map((row) => toSummary(row, false));
  },

  async get(
    db: Db,
    userId: string,
    slot: number,
  ): Promise<{ summary: SaveSummary; state: Record<string, unknown> } | null> {
    const r = await db.query(
      `select id, slot, version, content_version, seed, meta, state, updated_at
         from saves where user_id = $1 and slot = $2`,
      [userId, slot],
    );
    const row = r.rows[0];
    if (!row) return null;
    return {
      summary: toSummary(row),
      state: (row.state ?? {}) as Record<string, unknown>,
    };
  },

  /**
   * 乐观锁写入。
   * expected=null 只允许新建；更新必须给出明确版本。force 仅用于 /import 的显式覆盖语义。
   * 有 expected 且与库里不一致 → 409，把当前版本回给客户端，让玩家自己选"覆盖"还是"另存"。
   */
  async upsert(
    db: Db,
    input: {
      userId: string;
      slot: number;
      expected: number | null;
      save: SaveV2;
      force?: boolean;
    },
  ): Promise<{ version: number; updatedAt: string; created: boolean }> {
    const { userId, slot, expected, save, force = false } = input;
    const stateJson = JSON.stringify(save.state);
    const meta = SaveMetaSchema.parse(save.meta ?? {});
    const metaJson = JSON.stringify(meta);
    return db.tx(async (tx) => {
      // 先插入再锁行：真实 PG 的 select ... for update 锁不住不存在的行。
      // ON CONFLICT 会等待并发创建者提交；随后按更新语义重试，避免 23505 泄漏成 500。
      const ins = await tx.query<{ version: number; updated_at: string | Date }>(
        `insert into saves (id, user_id, slot, version, content_version, seed, state, meta)
         values ($1, $2, $3, 1, $4, $5, $6::jsonb, $7::jsonb)
         on conflict (user_id, slot) do nothing
         returning version, updated_at`,
        [randomUUID(), userId, slot, save.contentVersion, save.seed, stateJson, metaJson],
      );
      const created = ins.rows[0];
      if (created) {
        // 带 If-Match 说明客户端认为槽位仍存在；不能静默插入成 version 1。
        if (expected !== null) {
          throw conflict('SAVE_CONFLICT', '存档槽位已不存在，无法按版本更新', {
            currentVersion: 0,
            requiresReload: true,
          });
        }
        return {
          version: Number(created.version),
          updatedAt: new Date(created.updated_at).toISOString(),
          created: true,
        };
      }

      const cur = await tx.query<{ id: string; version: number }>(
        'select id, version from saves where user_id = $1 and slot = $2 for update',
        [userId, slot],
      );
      const row = cur.rows[0];
      if (!row) throw new Error('写入存档失败：冲突后未找到存档');

      if (expected === null && !force) {
        throw conflict(
          'SAVE_CONFLICT',
          `缺少 If-Match：服务器存档为第 ${row.version} 版，请读取后携带明确版本再更新`,
          { currentVersion: Number(row.version), requiresIfMatch: true },
        );
      }

      if (expected !== null && expected !== Number(row.version)) {
        throw conflict('SAVE_CONFLICT', '存档版本冲突：服务器上是第 ' + row.version + ' 版', {
          currentVersion: Number(row.version),
        });
      }

      const upd = await tx.query<{ version: number; updated_at: string | Date }>(
        `update saves
            set version = version + 1,
                content_version = $3,
                seed = $4,
                state = $5::jsonb,
                meta = $6::jsonb,
                updated_at = now()
          where id = $1 and user_id = $2
          returning version, updated_at`,
        [row.id, userId, save.contentVersion, save.seed, stateJson, metaJson],
      );
      const after = upd.rows[0];
      if (!after) throw new Error('更新存档失败');
      return {
        version: Number(after.version),
        updatedAt: new Date(after.updated_at).toISOString(),
        created: false,
      };
    });
  },

  async remove(db: Db, userId: string, slot: number): Promise<boolean> {
    const r = await db.query('delete from saves where user_id = $1 and slot = $2', [userId, slot]);
    return r.rowCount > 0;
  },
};
