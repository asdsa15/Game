import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { Deps } from './_shared.ts';

const API_VERSION = (
  JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

export const registerHealthRoutes = (app: FastifyInstance, deps: Deps): void => {
  app.get('/healthz', async (req, reply) => {
    try {
      await deps.db.query('select 1 as ok');
      return {
        ok: true,
        version: API_VERSION,
        env: deps.config.nodeEnv,
        time: new Date().toISOString(),
      };
    } catch (err) {
      req.log.error({ err }, 'health check failed');
      reply.code(503);
      return { ok: false, reason: 'db_unreachable' };
    }
  });
};
