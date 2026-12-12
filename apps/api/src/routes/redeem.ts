import { randomUUID } from 'node:crypto';
import { IssueGrantBodySchema, RedeemVerifyBodySchema } from '@wendao/contracts';
import { normalizeAndValidateGrant, signGrantToken, verifyGrantToken } from '../lib/grant-codec.ts';
import { grantsRepo } from '../repo/grants.ts';
import { parseBody, requireAuth, type Register } from './_shared.ts';
import { requireAdmin } from './admin.ts';

export const registerRedeemRoutes: Register = (app, deps) => {
  app.post('/admin/grants', async (req, reply) => {
    const admin = await requireAdmin(req, deps);
    const body = parseBody(IssueGrantBodySchema, req.body);
    const cleanGrants = normalizeAndValidateGrant(body, body.origin);
    const nonce = randomUUID().replace(/-/g, '').slice(0, 16);
    const exp = Date.now() + body.ttlHours * 3600_000;
    const { code, tokenHash } = signGrantToken(
      { v: 1, nonce, origin: body.origin, grants: cleanGrants, exp },
      deps.config.jwtSecret,
    );
    await grantsRepo.recordIssue(deps.db, {
      nonce,
      origin: body.origin,
      grants: cleanGrants,
      exp,
      tokenHash,
      issuedBy: admin.id,
    });
    reply.code(201);
    return { code, nonce, origin: body.origin, grants: cleanGrants, exp, tokenHash };
  });

  app.get('/admin/grants', async (req) => {
    await requireAdmin(req, deps);
    return { grants: await grantsRepo.listRecent(deps.db) };
  });

  app.post(
    '/redeem/verify',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req) => {
      const claims = await requireAuth(req, deps);
      const body = parseBody(RedeemVerifyBodySchema, req.body);
      const { payload, cleanGrants, tokenHash } = verifyGrantToken(
        body.code,
        deps.config.jwtSecret,
      );
      await grantsRepo.claim(deps.db, {
        nonce: payload.nonce,
        origin: payload.origin,
        grants: cleanGrants,
        exp: payload.exp,
        tokenHash,
        userId: claims.sub,
      });
      return {
        nonce: payload.nonce,
        origin: payload.origin,
        grants: cleanGrants,
        exp: payload.exp,
        tokenHash,
        grantToken: body.code.trim(),
        verified: true as const,
      };
    },
  );
};
