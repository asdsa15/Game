import { z } from 'zod';
import {
  ContentReleaseCreateBodySchema,
  ContentRolloutBodySchema,
} from '../../../../packages/contracts/src/content.ts';
import { forbidden, notFound, unauthorized, HttpError } from '../lib/errors.ts';
import { content } from '../repo/content.ts';
import { users, type UserRow } from '../repo/users.ts';
import { adminStats } from '../repo/stats.ts';
import { type Deps, type Register, parseBody, requireAuth } from './_shared.ts';

const ReleaseIdParamsSchema = z.object({ id: z.string().uuid() });

/** JWT 只证明登录身份；权限以数据库中的 users.role 为准，忽略令牌里的旧角色。 */
async function requireAdmin(req: Parameters<typeof requireAuth>[0], deps: Deps): Promise<UserRow> {
  const claims = await requireAuth(req, deps);
  const user = await users.byId(deps.db, claims.sub);
  if (!user) throw unauthorized('ACCOUNT_NOT_FOUND', '账号不存在');
  if (user.role !== 'admin') throw forbidden();
  return user;
}

export const registerAdminRoutes: Register = (app, deps) => {
  app.get('/admin/content/releases', async (req) => {
    await requireAdmin(req, deps);
    return { releases: await content.listReleases(deps.db) };
  });

  app.get('/admin/content/releases/:id', async (req) => {
    await requireAdmin(req, deps);
    const { id } = parseBody(ReleaseIdParamsSchema, req.params);
    const release = await content.releaseById(deps.db, id);
    if (!release) throw notFound('RELEASE_NOT_FOUND', '内容发布不存在');
    return release;
  });

  app.post('/admin/content/releases', async (req, reply) => {
    const admin = await requireAdmin(req, deps);
    const body = parseBody(ContentReleaseCreateBodySchema, req.body);
    const release = await content.createRelease(deps.db, admin.id, body);
    reply.code(201);
    return release;
  });

  app.patch('/admin/content/releases/:id/rollout', async (req) => {
    const admin = await requireAdmin(req, deps);
    const { id } = parseBody(ReleaseIdParamsSchema, req.params);
    const body = parseBody(ContentRolloutBodySchema, req.body);
    return content.setRollout(deps.db, id, admin.id, body.rolloutPercent);
  });

  app.get('/admin/backup', async (req, reply) => {
    await requireAdmin(req, deps);
    if (!deps.backup)
      throw new HttpError(501, 'BACKUP_UNAVAILABLE', '当前数据库驱动不支持在线备份');
    const data = await deps.backup();
    reply
      .header('content-type', 'application/gzip')
      .header('content-disposition', 'attachment; filename="wendao-pgdata.tar.gz"');
    return reply.send(data);
  });

  app.get('/admin/stats', async (req) => {
    await requireAdmin(req, deps);
    return adminStats(deps.db);
  });

  app.get('/admin/audit', async (req) => {
    await requireAdmin(req, deps);
    return { audit: await content.listAudit(deps.db) };
  });
};
