import { CONTENT, CONTENT_DIGEST, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { hashString } from '@wendao/core';
import type { FastifyRequest } from 'fastify';
import {
  ContentSnapshotSchema,
  ContentVersionResponseSchema,
} from '../../../../packages/contracts/src/content.ts';
import { content } from '../repo/content.ts';
import { type Register } from './_shared.ts';

function bucketOf(req: FastifyRequest): number {
  const raw = req.headers['x-wendao-client'];
  const client = typeof raw === 'string' && raw.length <= 64 ? raw : 'guest';
  return Number.parseInt(hashString(client).slice(0, 8), 16) % 100;
}

export const registerContentRoutes: Register = (app, deps) => {
  app.get('/content/version', async (req) => {
    const release = await content.releaseForBucket(deps.db, bucketOf(req));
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
    const release = await content.releaseForBucket(deps.db, bucketOf(req));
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
