import { z } from 'zod';
import { trackAnalytics } from '../repo/analytics.ts';
import { type Register, parseBody, requireAuth } from './_shared.ts';

/**
 * 运营事件（funnel 六步）：落库，只存 event/step 两列，不含任何玩家文本。
 */
const Body = z.object({
  event: z.enum(['start', 'ending', 'funnel']),
  step: z.enum(['create', 'start', 'break', 'combat', 'ruin', 'over']),
});

/**
 * 前端观测批次（架构优化方案 方向四）。
 *
 * 与 `apps/web/src/observability.ts` 的 `OBS_KINDS` **必须一致**：
 * 客户端加了新类别而这里没加，整批会被 400 拒绝（批量上报是原子的）。
 * `apps/api/test/analytics.test.ts` 直接读客户端源码比对，drift 会在单测变红。
 */
export const OBS_KINDS = [
  'web.error',
  'web.rejection',
  'copy.fallback',
  'art.missing',
  'panel.error',
  'cloud.sync',
] as const;

/**
 * 单项聚合。**只收聚合计数，不收原文与堆栈**：
 * `message` 已在客户端截断到 200 字并抹掉邮箱/长令牌，这里再卡一次上限。
 * `.strict()` 是关键——多余字段一律 400，杜绝有人往信封里塞 URL、存档或凭证。
 */
const ObsEntry = z
  .object({
    kind: z.enum(OBS_KINDS),
    reason: z.string().max(80).default(''),
    key: z.string().max(80).default(''),
    message: z.string().max(200).default(''),
    source: z.string().max(80).default(''),
    outcome: z.string().max(16).default(''),
    count: z.number().int().min(1).max(100_000),
    durationMsTotal: z.number().int().min(0).max(86_400_000).default(0),
    durationMsMax: z.number().int().min(0).max(86_400_000).default(0),
  })
  .strict();

const ObsBatch = z
  .object({
    contentVersion: z.string().min(1).max(64),
    client: z.string().min(1).max(64),
    sentAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    entries: z.array(ObsEntry).min(1).max(50),
  })
  .strict();

export const registerAnalyticsRoutes: Register = (app, deps) => {
  app.post(
    '/analytics/event',
    { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const claims = await requireAuth(req, deps);
      const body = parseBody(Body, req.body);
      await trackAnalytics(deps.db, claims.sub, body.event, body.step);
      reply.code(204);
    },
  );

  /**
   * 接收前端观测批次。**不落库**，只做结构化日志：
   * - 表结构不动（`analytics_events` 只认 event/step，混进去会污染漏斗聚合）；
   * - 观测数据的价值在"哪条键在漏"而不是逐条留存，日志 + Sentry 规则已够用；
   * - 少一张表就少一处需要跟着内容版本迁移的东西。
   *
   * 需要登录：客户端本身只在有令牌时上报（未登录/离线不报），这里再强一次，
   * 免得匿名接口变成刷日志的入口。限流比漏斗事件更紧——批量上报一次顶十次。
   */
  app.post(
    '/analytics/observability',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const claims = await requireAuth(req, deps);
      const batch = parseBody(ObsBatch, req.body);
      const totals = batch.entries.reduce((sum, entry) => sum + entry.count, 0);
      req.log.info(
        {
          userId: claims.sub,
          contentVersion: batch.contentVersion,
          client: batch.client,
          events: totals,
          kinds: batch.entries.length,
          batch: batch.entries,
        },
        'web observability batch',
      );
      reply.code(204);
    },
  );
};
