import { CONTENT, CONTENT_DIGEST, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { hashString } from '@wendao/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ContentSnapshotSchema, ContentVersionResponseSchema } from '@wendao/contracts';
import { content } from '../repo/content.ts';
import { type Deps, type Register } from './_shared.ts';

/** 内容快照 0.57MiB：命中 ETag 返回 304 空体，避免每次打开页面重复下发。 */
function ifNoneMatch(req: FastifyRequest, etag: string): boolean {
  const raw = req.headers['if-none-match'];
  if (!raw) return false;
  const values = Array.isArray(raw) ? raw : raw.split(',');
  return values.some((value) => {
    const tag = value.trim();
    return tag === '*' || tag === etag || tag === `W/${etag}`;
  });
}

function withContentEtag(
  req: FastifyRequest,
  reply: FastifyReply,
  digest: string,
  body: unknown,
): unknown {
  const etag = `"${digest}"`;
  // 灰度按身份分桶，不同身份可能拿到不同版本；只允许私有缓存并每次校验。
  reply.header('etag', etag).header('cache-control', 'private, no-cache');
  if (ifNoneMatch(req, etag)) return reply.code(304).send();
  return body;
}

async function bucketOf(req: FastifyRequest, deps: Deps): Promise<number> {
  const authorization = req.headers.authorization;
  let userId: string | null = null;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    try {
      userId = (await deps.tokens.verifyAccess(authorization.slice(7))).sub;
    } catch {
      // 内容接口保持公开；无效令牌按游客处理，不升级成 401。
    }
  }
  // 客户端头不可信。已认证用户优先，否则使用 Fastify 按 trustProxy 配置推导的 req.ip。
  const identity = userId ?? req.ip;
  return Number.parseInt(hashString(identity).slice(0, 8), 16) % 100;
}

export const registerContentRoutes: Register = (app, deps) => {
  app.get('/content/version', async (req, reply) => {
    const release = await content.releaseForBucket(deps.db, await bucketOf(req, deps));
    const payload = release?.payload;
    const tables = payload?.tables;
    const version =
      release && tables && typeof tables === 'object' && !Array.isArray(tables)
        ? ContentVersionResponseSchema.parse({
            version: release.version,
            tables: CONTENT_TABLE_NAMES.length,
            digest: release.digest,
          })
        : ContentVersionResponseSchema.parse({
            version: CONTENT_VERSION,
            tables: CONTENT_TABLE_NAMES.length,
            digest: CONTENT_DIGEST,
          });
    return withContentEtag(req, reply, version.digest, version);
  });

  app.get(
    '/content/snapshot',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const release = await content.releaseForBucket(deps.db, await bucketOf(req, deps));
      const tables = release?.payload.tables;
      const snapshot =
        release && tables && typeof tables === 'object' && !Array.isArray(tables)
          ? ContentSnapshotSchema.parse({
              version: release.version,
              digest: release.digest,
              tables,
            })
          : ContentSnapshotSchema.parse({
              version: CONTENT_VERSION,
              digest: CONTENT_DIGEST,
              tables: CONTENT,
            });
      return withContentEtag(req, reply, snapshot.digest, snapshot);
    },
  );
};
