import type { GameState } from './types.ts';
import { CULTIVATE_KEYS, LEGACY_META_KEYS } from './cultivate.ts';
import { domainOf, isDomainRecord } from './domains.ts';

const META_KEYS = new Set<string>(LEGACY_META_KEYS);
const CULTIVATE_SET = new Set<string>(CULTIVATE_KEYS);

function domainName(key: string): string | undefined {
  if (CULTIVATE_SET.has(key)) return 'cultivate';
  return domainOf(key);
}

function read(state: GameState, key: string): unknown {
  if (META_KEYS.has(key)) return state.meta[key as keyof typeof state.meta];
  const domain = domainName(key);
  if (domain) {
    const record = state.domains[domain];
    return isDomainRecord(record) ? record[key] : undefined;
  }
  const legacy = state.domains.legacy;
  return isDomainRecord(legacy) ? legacy[key] : undefined;
}

function write(state: GameState, key: string, value: unknown): void {
  if (META_KEYS.has(key)) {
    (state.meta as unknown as Record<string, unknown>)[key] = value;
    return;
  }
  const domain = domainName(key) ?? 'legacy';
  const current = state.domains[domain];
  const record = isDomainRecord(current) ? current : (state.domains[domain] = {});
  record[key] = value;
}

/** 命令内的可变旧 S 视图：读穿透各域，写按域路由，不产生字段副本。 */
export function gameView(state: GameState): Record<string, unknown> {
  return new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      return typeof key === 'string' ? read(state, key) : undefined;
    },
    set(_target, key, value) {
      if (typeof key === 'string') write(state, key, value);
      return true;
    },
    has(_target, key) {
      return typeof key === 'string' && read(state, key) !== undefined;
    },
    ownKeys() {
      const keys = new Set<string>(
        isDomainRecord(state.domains.legacy) ? Object.keys(state.domains.legacy) : [],
      );
      for (const value of Object.values(state.domains)) {
        if (isDomainRecord(value)) for (const key of Object.keys(value)) keys.add(key);
      }
      return [...keys];
    },
    getOwnPropertyDescriptor(_target, key) {
      if (typeof key === 'string' && read(state, key) !== undefined) {
        return { configurable: true, enumerable: true, writable: true, value: read(state, key) };
      }
      return undefined;
    },
  });
}
