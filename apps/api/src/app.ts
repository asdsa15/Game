import Fastify, { type FastifyInstance } from 'fastify';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { extname } from 'node:path';
import { ZodError } from 'zod';
import * as Sentry from '@sentry/node';
import { HttpError } from './lib/errors.ts';
import type { Deps } from './routes/_shared.ts';
import { registerHealthRoutes } from './routes/health.ts';
import { registerAuthRoutes } from './routes/auth.ts';
import { registerSaveRoutes } from './routes/saves.ts';
import { registerRunRoutes } from './routes/runs.ts';
import { registerLeaderboardRoutes } from './routes/leaderboard.ts';
import { registerContentRoutes } from './routes/content.ts';
import { registerAnalyticsRoutes } from './routes/analytics.ts';
import { registerAdminRoutes } from './routes/admin.ts';
import { registerRedeemRoutes } from './routes/redeem.ts';

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const trustProxy = deps.config.trustProxy;
  const app = Fastify({
    logger:
      deps.config.nodeEnv === 'test'
        ? false
        : { level: deps.config.nodeEnv === 'production' ? 'info' : 'debug' },
    bodyLimit: deps.config.bodyLimit,
    trustProxy:
      typeof trustProxy === 'number' ? (_address, hop) => hop > 0 && hop <= trustProxy : trustProxy,
  });

  // API 只回 JSON，CSP 交给前端站点管；helmet 其余头照常加
  await app.register(helmet, { contentSecurityPolicy: false });
  // 20GB 流量预算：JSON / JS / CSS 统一 gzip/br，小于 1KB 的不压（压了反而更大）。
  await app.register(compress, { global: true, threshold: 1024, encodings: ['gzip', 'br'] });
  await app.register(cors, {
    origin: deps.config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'If-Match', 'X-Wendao-Client'],
    exposedHeaders: ['ETag'],
  });
  await app.register(cookie);
  // 默认不限流，登录类路由在各自 config 里单独设
  await app.register(rateLimit, { global: false });
  if (deps.config.nodeEnv === 'production') {
    const webRoot = fileURLToPath(new URL('../../web/dist/', import.meta.url));
    if (existsSync(webRoot)) {
      await app.register(fastifyStatic, {
        root: webRoot,
        index: ['index.html'],
        // 带内容哈希的 assets 可永久强缓存；入口与 SW 必须每次回源校验。
        setHeaders(reply, filePath) {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.includes('/assets/')) {
            reply.header('cache-control', 'public, max-age=31536000, immutable');
          } else if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/manifest.webmanifest') ||
            normalized.endsWith('/build-info.json')
          ) {
            reply.header('cache-control', 'no-cache');
          } else if (normalized.includes('/icons/')) {
            reply.header('cache-control', 'public, max-age=86400');
          }
        },
      });
    }
  }

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({
        error: { code: err.code, message: err.message, details: err.details },
      });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION',
          message: '参数不合法',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    // Fastify 自身抛的 4xx（body 解析失败、payload 过大等）
    const fastifyErr = err as { statusCode?: number; code?: string; message?: string };
    const status = fastifyErr.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      req.log.warn({ err, code: fastifyErr.code }, 'client request rejected');
      return reply.code(status).send({
        error: {
          code: fastifyErr.code ?? 'BAD_REQUEST',
          message: '请求不合法',
        },
      });
    }
    req.log.error({ err }, 'unhandled error');
    if (deps.config.sentryDsn) Sentry.captureException(err);
    return reply
      .code(500)
      .send({ error: { code: 'INTERNAL', message: '服务器开小差了，请稍后再试' } });
  });

  app.setNotFoundHandler((req, reply) => {
    if (
      deps.config.nodeEnv === 'production' &&
      existsSync(fileURLToPath(new URL('../../web/dist/index.html', import.meta.url))) &&
      req.method === 'GET' &&
      String(req.headers.accept ?? '').includes('text/html') &&
      !extname(req.url)
    ) {
      return reply.sendFile('index.html');
    }
    reply
      .code(404)
      .send({ error: { code: 'NO_ROUTE', message: `没有这个接口：${req.method} ${req.url}` } });
  });

  registerHealthRoutes(app, deps);
  registerAuthRoutes(app, deps);
  registerSaveRoutes(app, deps);
  registerRunRoutes(app, deps);
  registerLeaderboardRoutes(app, deps);
  registerContentRoutes(app, deps);
  registerAnalyticsRoutes(app, deps);
  registerAdminRoutes(app, deps);
  registerRedeemRoutes(app, deps);

  return app;
}
