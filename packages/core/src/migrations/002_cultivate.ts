import { CoreError } from '../errors.ts';
import { CULTIVATE_KEYS, LEGACY_META_KEYS, normalizeCultivateState } from '../state/cultivate.ts';
import type { GameState } from '../state/types.ts';
import type { Migration } from './index.ts';

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** 002 · v1 外壳 → v2：把修炼域从 legacy 迁出，meta 字段只保留一份。 */
export const m002Cultivate: Migration = {
  from: 1,
  to: 2,
  name: '002_cultivate',
  up(input) {
    const meta = isObject(input.meta) ? input.meta : {};
    const domains = isObject(input.domains) ? input.domains : {};
    const legacy = isObject(domains.legacy) ? domains.legacy : null;

    if (!legacy) {
      return {
        ...input,
        meta: { ...meta, stateVersion: 2 },
        domains: { ...domains },
      };
    }

    let cultivate;
    try {
      cultivate = normalizeCultivateState(legacy);
    } catch (error) {
      throw new CoreError('SAVE_STATE_INVALID', '修炼域迁移失败：旧档字段类型不合法', error);
    }

    const remaining: Record<string, unknown> = { ...legacy };
    for (const key of CULTIVATE_KEYS) delete remaining[key];
    for (const key of LEGACY_META_KEYS) delete remaining[key];

    const next: GameState = {
      meta: { ...meta, stateVersion: 2 } as GameState['meta'],
      domains: { ...domains, legacy: remaining, cultivate },
    };
    return next as unknown as Record<string, unknown>;
  },
};
