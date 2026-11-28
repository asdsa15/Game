import { z } from 'zod';
import { trackAnalytics } from '../repo/analytics.ts';
import { type Register, parseBody, requireAuth } from './_shared.ts';

const Body = z.object({
  event: z.enum(['start', 'ending', 'funnel']),
  step: z.enum(['create', 'start', 'break', 'combat', 'ruin', 'over']),
});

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
};
