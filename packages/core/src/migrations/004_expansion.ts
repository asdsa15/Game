import { DAOTRACE_DEFAULTS } from '../state/daotrace.ts';
import { SPIRITS_DEFAULTS, type SpiritEntry } from '../state/spirits.ts';
import { TITLES_DEFAULTS } from '../state/titles.ts';
import type { GameState } from '../state/types.ts';
import type { Migration } from './index.ts';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function collectSeen(target: Record<string, number>, value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      const id = typeof item === 'string' ? item : String(record(item).id ?? '');
      if (id) target[id] = (target[id] ?? 0) + 1;
    }
    return;
  }
  for (const [id, count] of Object.entries(record(value))) {
    if (id) target[id] = (target[id] ?? 0) + Math.max(1, Math.trunc(num(count, 1)));
  }
}

export const m004Expansion: Migration = {
  from: 3,
  to: 4,
  name: '004_expansion',
  up(input) {
    const meta = record(input.meta);
    const domains = record(input.domains);
    const domainMeta = record(domains.meta);
    const legacy = record(domains.legacy);
    const cultivate = record(domains.cultivate);
    const nextDomains: Record<string, unknown> = { ...domains };
    const year = num(meta.year, 387);

    const titles = record(domainMeta.titles ?? legacy.titles);
    nextDomains.meta = {
      ...domainMeta,
      titles: {
        owned: Array.isArray(titles.owned)
          ? titles.owned.filter((id): id is string => typeof id === 'string')
          : [...TITLES_DEFAULTS.owned],
        worn: typeof titles.worn === 'string' ? titles.worn : TITLES_DEFAULTS.worn,
      },
    };

    const trace = record(domains.daotrace);
    const inferredMain =
      typeof cultivate.daotong === 'string' && cultivate.daotong
        ? cultivate.daotong
        : DAOTRACE_DEFAULTS.main;
    nextDomains.daotrace = {
      traces: record(trace.traces),
      main: typeof trace.main === 'string' ? trace.main : inferredMain,
      sub: typeof trace.sub === 'string' ? trace.sub : DAOTRACE_DEFAULTS.sub,
      mainReadyTurn: Math.max(0, Math.trunc(num(trace.mainReadyTurn))),
      subReadyTurn: Math.max(0, Math.trunc(num(trace.subReadyTurn))),
    };

    const seen: Record<string, number> = {};
    for (const [id, count] of Object.entries(record(record(domains.codex).seen)))
      seen[id] = Math.max(0, Math.trunc(num(count)));
    for (const [name, domain] of Object.entries(domains)) {
      if (name === 'legacy') continue;
      const value = record(domain);
      for (const key of [
        'bag',
        'bagMat',
        'arts',
        'disks',
        'books',
        'relics',
        'talismans',
        'learnedRecipes',
      ])
        collectSeen(seen, value[key]);
    }
    for (const key of ['bag', 'bagMat', 'arts', 'disks', 'books', 'relics', 'talismans'])
      collectSeen(seen, legacy[key]);
    nextDomains.codex = { seen };

    const existingSpirits = record(domains.spirits);
    const owned: Record<string, SpiritEntry> = record(existingSpirits.owned) as Record<
      string,
      SpiritEntry
    >;
    // 灵兽键位置随 DOMAIN_KEYS 演化：v3 固定形状在 encounter，新路由在 beasts，
    // v2 以前在 legacy。三个来源按优先级读取，保证灵虫推断不受域拆分影响。
    const beastsDomain = record(domains.beasts);
    const encounterDomain = record(domains.encounter);
    const barn = Array.isArray(legacy.barn)
      ? legacy.barn
      : Array.isArray(beastsDomain.barn)
        ? (beastsDomain.barn as unknown[])
        : Array.isArray(encounterDomain.barn)
          ? (encounterDomain.barn as unknown[])
          : [];
    const warBeast = Math.max(
      0,
      Math.trunc(num(beastsDomain.warBeast ?? encounterDomain.warBeast ?? legacy.warBeast)),
    );
    barn.forEach((value, index) => {
      const beast = record(value);
      const id = typeof beast.id === 'string' ? beast.id : '';
      if (!id) return;
      const old = owned[id];
      owned[id] = {
        count: Math.max(1, Math.trunc(num(old?.count)) + 1),
        hunger: num(old?.hunger),
        refined: old?.refined === true,
        equipped: old?.equipped === true || index === warBeast,
        xp: Math.max(num(old?.xp), Math.max(0, num(beast.bond))),
      };
    });
    nextDomains.spirits = {
      owned,
      natalOwned:
        typeof existingSpirits.natalOwned === 'string'
          ? existingSpirits.natalOwned
          : SPIRITS_DEFAULTS.natalOwned,
    };

    const oldCave = record(domains.cave ?? record(domains.economy).cave ?? legacy.cave);
    const disaster = record(oldCave.disaster);
    nextDomains.cave = {
      ...oldCave,
      grade: Math.max(0, Math.min(3, Math.trunc(num(oldCave.grade)))),
      foundation: Math.max(0, num(oldCave.foundation)),
      plants: record(oldCave.plants),
      facilities: record(oldCave.facilities),
      disaster: {
        dueYear: Math.trunc(num(disaster.dueYear, year + 10)),
        warned: disaster.warned === true,
        activeId: typeof disaster.activeId === 'string' ? disaster.activeId : null,
      },
      disastersSurvived: Math.max(0, Math.trunc(num(oldCave.disastersSurvived))),
    };

    const next: GameState = {
      meta: { ...meta, stateVersion: 4 } as GameState['meta'],
      domains: nextDomains,
    };
    return next as unknown as Record<string, unknown>;
  },
};
