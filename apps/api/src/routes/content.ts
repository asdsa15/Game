import { CONTENT, CONTENT_DIGEST, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { hashString } from '@wendao/core';
import type { FastifyRequest } from 'fastify';
import {
  ContentSnapshotSchema,
  ContentVersionResponseSchema,
} from '../../../../packages/contracts/src/content.ts';
import { content } from '../repo/content.ts';
import { type Deps, type Register } from './_shared.ts';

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
  app.get('/content/version', async (req) => {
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
    return version;
  });

  app.get('/content/snapshot', async (req) => {
    const release = await content.releaseForBucket(deps.db, await bucketOf(req, deps));
    const tables = release?.payload.tables;
    if (release && tables && typeof tables === 'object' && !Array.isArray(tables)) {
      return ContentSnapshotSchema.parse({
        version: release.version,
        digest: release.digest,
        tables,
      });
    }
    return ContentSnapshotSchema.parse({
      version: CONTENT_VERSION,
      digest: CONTENT_DIGEST,
      tables: CONTENT,
    });
  });
};
