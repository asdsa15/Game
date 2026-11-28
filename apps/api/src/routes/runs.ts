import { z } from 'zod';
import { runs } from '../repo/runs.ts';
import { content } from '../repo/content.ts';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import { badRequest } from '../lib/errors.ts';
import { computeScore, KNOWN_ENDINGS } from '../lib/score.ts';
import { MAX_REPLAY_COMMANDS, ReplayCommandSchema, replayRun } from '../lib/replay.ts';
import { type Deps, type Register, parseBody, requireAuth } from './_shared.ts';

const SubmitBody = z.object({
  seed: z.string().min(1).max(128),
  ending: z.string().min(1).max(32),
  realm: z.coerce.number().int().min(0).max(12),
  age: z.coerce.number().int().min(0).max(2000),
  commands: z.array(ReplayCommandSchema).max(MAX_REPLAY_COMMANDS),
  contentVersion: z.string().min(1).max(64).optional(),
});

export const registerRunRoutes: Register = (app, deps: Deps) => {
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
        throw badRequest(
          'UNKNOWN_ENDING',
          `未知结局：${body.ending}（需在 lib/score.ts 登记档次）`,
        );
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
      const replay = replayRun(
        { ...body, commands: body.commands, contentVersion: requestedVersion },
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
      const row = await runs.insert(deps.db, {
        userId: claims.sub,
        seed: body.seed,
        ending: summary.ending,
        realm: summary.realm,
        age: summary.age,
        score,
        verified: true,
        commands: body.commands,
        replayHash: replay?.replayHash,
        contentVersion: replay?.contentVersion,
      });
      reply.code(201);
      return {
        id: row.id,
        ending: row.ending,
        realm: Number(row.realm),
        age: Number(row.age),
        score: Number(row.score),
        verified: row.verified,
        replayHash: row.replay_hash,
        contentVersion: row.content_version,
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
        endedAt: new Date(r.ended_at).toISOString(),
      })),
    };
  });
};
