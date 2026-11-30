import { z } from 'zod';
import { saves } from '../repo/saves.ts';
import { SaveV2Schema, assertSaveSize, normalizeSave, pickMeta } from '../lib/save.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { type Deps, type Register, parseBody, requireAuth } from './_shared.ts';

const SlotParams = z.object({ slot: z.coerce.number().int().min(0).max(9) });

/** 只接受 If-Match: "3" 或 W/"3"；畸形值必须是 400，不能静默降级成缺失。 */
function parseIfMatch(header: string | string[] | undefined): number | null {
  if (header === undefined) return null;
  if (typeof header !== 'string' || !/^(?:W\/)?"\d+"$/.test(header)) {
    throw badRequest('IF_MATCH_INVALID', 'If-Match 格式不正确');
  }
  const version = Number(header.slice(header.indexOf('"') + 1, -1));
  if (!Number.isSafeInteger(version) || version < 1) {
    throw badRequest('IF_MATCH_INVALID', 'If-Match 版本号不合法');
  }
  return version;
}

export const registerSaveRoutes: Register = (app, deps: Deps) => {
  app.get('/saves', async (req) => {
    const claims = await requireAuth(req, deps);
    return { saves: await saves.list(deps.db, claims.sub) };
  });

  app.get('/saves/:slot', async (req) => {
    const claims = await requireAuth(req, deps);
    const { slot } = parseBody(SlotParams, req.params);
    const got = await saves.get(deps.db, claims.sub, slot);
    if (!got) throw notFound('SAVE_NOT_FOUND', '这个槽位还没有存档');
    return { ...got.summary, state: got.state };
  });

  /** 严格模式：只收 wendao-save v2。旧档走 /import。 */
  app.put('/saves/:slot', async (req, reply) => {
    const claims = await requireAuth(req, deps);
    const { slot } = parseBody(SlotParams, req.params);
    const body = parseBody(SaveV2Schema, req.body);

    const save = { ...body, meta: body.meta ?? pickMeta(body.state) };
    assertSaveSize(save, deps.config.saveBytesMax);

    const expected = parseIfMatch(req.headers['if-match']);
    if (expected === null) {
      const current = await saves.get(deps.db, claims.sub, slot);
      if (current) {
        throw conflict(
          'SAVE_CONFLICT',
          `缺少 If-Match：服务器存档为第 ${current.summary.version} 版，请读取后携带明确版本再更新`,
          { currentVersion: current.summary.version, requiresIfMatch: true },
        );
      }
    }
    const out = await saves.upsert(deps.db, {
      userId: claims.sub,
      slot,
      expected,
      save,
    });
    reply.code(out.created ? 201 : 200);
    return { slot, version: out.version, updatedAt: out.updatedAt, created: out.created };
  });

  /**
   * 旧档导入：收 wxcs3-save 信封 / 裸 state，规整成 v2 后强制覆盖该槽位。
   * 强制覆盖是刻意的——导入的语义就是"用这个档替换"；要保守请用 PUT + If-Match。
   */
  app.post('/saves/:slot/import', async (req, reply) => {
    const claims = await requireAuth(req, deps);
    const { slot } = parseBody(SlotParams, req.params);
    const { save, from } = normalizeSave(req.body);

    assertSaveSize(save, deps.config.saveBytesMax);

    const out = await saves.upsert(deps.db, {
      userId: claims.sub,
      slot,
      expected: null,
      force: true,
      save: { ...save, meta: save.meta ?? pickMeta(save.state) },
    });
    reply.code(out.created ? 201 : 200);
    return {
      slot,
      version: out.version,
      updatedAt: out.updatedAt,
      migratedFrom: from,
      meta: save.meta ?? {},
    };
  });

  app.delete('/saves/:slot', async (req, reply) => {
    const claims = await requireAuth(req, deps);
    const { slot } = parseBody(SlotParams, req.params);
    const ok = await saves.remove(deps.db, claims.sub, slot);
    if (!ok) throw notFound('SAVE_NOT_FOUND', '这个槽位本来就没有存档');
    reply.code(204);
    return null;
  });
};
