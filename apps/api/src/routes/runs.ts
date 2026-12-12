import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { runs } from '../repo/runs.ts';
import { assertReleasePayload, content } from '../repo/content.ts';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { badRequest, HttpError } from '../lib/errors.ts';
import { verifyGrantToken } from '../lib/grant-codec.ts';
import { computeScore, KNOWN_ENDINGS } from '../lib/score.ts';
import {
  MAX_REPLAY_COMMANDS,
  ReplayCommandSchema,
  replayRunAsync,
  type ReplayAsyncOptions,
  type ReplaySubmit,
} from '../lib/replay.ts';
import { type Deps, parseBody, requireAuth } from './_shared.ts';

const SubmitBody = z.object({
  seed: z.string().min(1).max(128),
  ending: z.string().min(1).max(32),
  realm: z.coerce.number().int().min(0).max(12),
  age: z.coerce.number().int().min(0).max(2000),
  commands: z.array(ReplayCommandSchema).max(MAX_REPLAY_COMMANDS),
  contentVersion: z.string().min(1).max(64).optional(),
});

export interface RunRouteOptions {
  /** @internal 测试可缩短墙钟上限；生产默认见 replay.ts 的 DEFAULT_REPLAY_TIMEOUT_MS（30 秒）。 */
  replayTimeoutMs?: number;
  /** @internal 用可控 Promise 验证并发闸门，不改变生产执行器。 */
  replayRunner?: typeof replayRunAsync;
}

export const registerRunRoutes = (
  app: FastifyInstance,
  deps: Deps,
  options: RunRouteOptions = {},
) => {
  const runReplay = options.replayRunner ?? replayRunAsync;
  let replayInFlight = false;
  const replayWithSlot = async (
    input: ReplaySubmit,
    replayOptions: ReplayAsyncOptions = {},
  ): Promise<Awaited<ReturnType<typeof replayRunAsync>>> => {
    // 检查与占位之间没有 await：后来的请求立即失败，不进入无界队列。
    if (replayInFlight) {
      throw new HttpError(429, 'REPLAY_BUSY', '已有结局重放正在执行，请稍后重试');
    }
    replayInFlight = true;
    try {
      return await runReplay(input, {
        ...replayOptions,
        timeoutMs: options.replayTimeoutMs ?? replayOptions.timeoutMs,
      });
    } finally {
      replayInFlight = false;
    }
  };

  /**
   * 提交一次结局。body 里不收 score，必须带 commands；
   * 服务端重放通过后才写库并上榜。
   */
  app.post(
    '/runs',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const claims = await requireAuth(req, deps);
      const body = parseBody(SubmitBody, req.body);
      if (!KNOWN_ENDINGS.includes(body.ending)) {
        // message 会原样上屏给玩家；维护提示只进 details，不外泄源码路径。
        throw badRequest('UNKNOWN_ENDING', '此结局尚未收录，暂不能上榜', {
          ending: body.ending,
          hint: '新结局需在 apps/api/src/lib/score.ts 的 ENDING_BONUS 登记档次',
        });
      }
      const requestedVersion = body.contentVersion ?? CONTENT_VERSION;
      const release =
        requestedVersion === CONTENT_VERSION
          ? null
          : await content.releaseByVersion(deps.db, requestedVersion);
      if (requestedVersion !== CONTENT_VERSION && !release)
        throw badRequest('CONTENT_NOT_FOUND', '重放所需内容版本不存在');
      const tables = release?.payload.tables;
      if (release && (!tables || typeof tables !== 'object' || Array.isArray(tables)))
        throw badRequest('CONTENT_INVALID', '重放内容版本缺少 tables');
      if (release) assertReleasePayload(release.payload);
      // 授权创角重放必须携带真 HMAC 签名凭证且载荷一致，杜绝客户端伪造 verified: true 上榜
      for (const cmd of body.commands) {
        if (cmd.name !== 'redeem-grant') continue;
        const args =
          cmd.args && typeof cmd.args === 'object' && !Array.isArray(cmd.args)
            ? (cmd.args as Record<string, unknown>)
            : {};
        if (typeof args.grantToken !== 'string' || !args.grantToken.trim()) {
          throw badRequest('GRANT_UNVERIFIED', '授权凭证未通过服务端验签，不可上榜');
        }
        const verified = verifyGrantToken(args.grantToken, deps.config.jwtSecret, 0);
        if (
          verified.payload.nonce !== args.nonce ||
          verified.payload.origin !== (args.origin === 'admin' ? 'admin' : 'codec')
        ) {
          throw badRequest('GRANT_MISMATCH', '授权凭证签名与命令参数不一致');
        }
      }
      const replay = await replayWithSlot(
        {
          ...body,
          commands: body.commands,
          contentVersion: requestedVersion,
        },
        {
          content:
            tables && typeof tables === 'object' && !Array.isArray(tables)
              ? (tables as Record<string, unknown>)
              : CONTENT,
          contentVersion: requestedVersion,
        },
      );
      const summary = replay.summary;
      const score = computeScore(summary);
      const creationOrigin = replay.creationOrigin ?? 'random';
      const result = await runs.insertIdempotent(deps.db, {
        userId: claims.sub,
        seed: body.seed,
        ending: summary.ending,
        realm: summary.realm,
        age: summary.age,
        score,
        verified: true,
        commands: body.commands,
        replayHash: replay.replayHash,
        contentVersion: replay.contentVersion,
        creationOrigin,
      });
      const { row } = result;
      reply.code(result.created ? 201 : 200);
      return {
        id: row.id,
        ending: row.ending,
        realm: Number(row.realm),
        age: Number(row.age),
        score: Number(row.score),
        verified: row.verified,
        replayHash: row.replay_hash,
        contentVersion: row.content_version,
        creationOrigin: row.creation_origin,
        endedAt: new Date(row.ended_at).toISOString(),
      };
    },
  );

  app.get('/runs/mine', async (req) => {
    const claims = await requireAuth(req, deps);
    const [list, total] = await Promise.all([
      runs.listByUser(deps.db, claims.sub, 20),
      runs.countByUser(deps.db, claims.sub),
    ]);
    return {
      total,
      runs: list.map((r) => ({
        id: r.id,
        seed: r.seed,
        ending: r.ending,
        realm: Number(r.realm),
        age: Number(r.age),
        score: Number(r.score),
        verified: r.verified,
        replayHash: r.replay_hash,
        contentVersion: r.content_version,
        creationOrigin: r.creation_origin,
        endedAt: new Date(r.ended_at).toISOString(),
      })),
    };
  });
};
