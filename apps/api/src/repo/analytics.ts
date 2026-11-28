import { randomUUID } from 'node:crypto';
import type { Db } from '../db.ts';

const EVENTS = new Set(['start', 'ending', 'funnel']);
const STEPS = new Set(['create', 'start', 'break', 'combat', 'ruin', 'over']);

export async function trackAnalytics(
  db: Db,
  userId: string,
  event: string,
  step: string,
): Promise<void> {
  if (!EVENTS.has(event) || !STEPS.has(step)) return;
  await db.query(
    'insert into analytics_events (id, user_id, event, step) values ($1, $2, $3, $4)',
    [randomUUID(), userId, event, step],
  );
}
