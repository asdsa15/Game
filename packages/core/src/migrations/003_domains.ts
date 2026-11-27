import { CoreError } from '../errors.ts';
import { DOMAIN_KEYS, isDomainRecord } from '../state/domains.ts';
import { STATE_VERSION, type GameState } from '../state/types.ts';
import type { Migration } from './index.ts';

/** 003 · v2 → v3：P2b/P2c 的剩余旧字段按十二域迁出。 */
export const m003Domains: Migration = {
  from: 2,
  to: 3,
  name: '003_domains',
  up(input) {
    const meta = isDomainRecord(input.meta) ? input.meta : {};
    const domains = isDomainRecord(input.domains) ? input.domains : {};
    const source = isDomainRecord(domains.legacy) ? domains.legacy : {};
    const remaining = { ...source };
    const nextDomains: Record<string, unknown> = { ...domains };
    for (const [domain, keys] of Object.entries(DOMAIN_KEYS)) {
      const value: Record<string, unknown> = isDomainRecord(nextDomains[domain])
        ? { ...(nextDomains[domain] as Record<string, unknown>) }
        : {};
      for (const key of keys) {
        if (!(key in source)) continue;
        value[key] = source[key];
        delete remaining[key];
      }
      if (Object.keys(value).length) nextDomains[domain] = value;
    }
    if (!isDomainRecord(domains.legacy) && Object.keys(source).length === 0) {
      throw new CoreError('SAVE_STATE_INVALID', 'v3 迁移缺少 domains.legacy');
    }
    nextDomains.legacy = remaining;
    const next: GameState = {
      meta: { ...meta, stateVersion: STATE_VERSION } as GameState['meta'],
      domains: nextDomains,
    };
    return next as unknown as Record<string, unknown>;
  },
};
