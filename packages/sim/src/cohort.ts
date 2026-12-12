import {
  apply,
  commandOf,
  createGame,
  toLegacyView,
  type GameEvent,
  type GameState,
} from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';
import { combatOf } from './autoplay.ts';

export type CohortArchetype = 'pure-xiuwei' | 'balanced-xian' | 'pure-shen' | 'both';

export interface CohortRunOptions {
  seed: string;
  archetype: CohortArchetype;
  maxSteps?: number;
  contentVersion?: string;
}

export interface CohortRunSummary {
  seed: string;
  archetype: CohortArchetype;
  steps: number;
  maxXRealm: number;
  maxPillar: number;
  shenxingPoints: number;
  stones: number;
  age: number;
  ended: boolean;
  ending: string | null;
  blockedAtGate: boolean;
}

export interface CohortAggregate {
  archetype: CohortArchetype;
  lives: number;
  avgMaxXRealm: number;
  maxXRealmSeen: number;
  zifuOrHigherRate: number;
  jindanOrHigherRate: number;
  avgMaxPillar: number;
  avgShenxingPoints: number;
  blockedRate: number;
  endedRate: number;
}

const rec = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const num = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function dispatch(
  state: GameState,
  name: string,
  args: unknown,
  now = 0,
): { state: GameState; events: GameEvent[] } | null {
  const cmd = commandOf(name as never);
  if (!cmd) return null;
  try {
    return apply(state, cmd, args as never, { content: CONTENT, now: () => now });
  } catch {
    return null;
  }
}

function handleCombatStep(
  state: GameState,
  view: Record<string, unknown>,
): { name: string; args?: unknown } {
  const combat = combatOf(state);
  if (!combat || String(combat.phase ?? '') !== 'player') return { name: 'combat-wait' };
  const clock = num(combat.clock);
  const foeNextAt = num(combat.foeNextAt, Number.POSITIVE_INFINITY);
  const room = foeNextAt - clock;
  const hp = num(view.hp);
  const hpMax = Math.max(1, num(view.hpMax, 1));
  if (hp / hpMax < 0.3 && room >= 2) return { name: 'combat-action', args: { sub: 'defend' } };
  if (room >= 3) return { name: 'combat-action', args: { sub: 'attack' } };
  return { name: 'combat-wait' };
}

function pickBalancedDaogong(
  view: Record<string, unknown>,
): { name: string; args?: unknown } | null {
  const owned = arr(view.ownedGongfa).map(String);
  const current = String(view.daogong ?? '');
  const sect = rec(view.sect);
  const contrib = num(sect.contrib);
  const gfRows = arr(CONTENT.GONGFA).map(rec);
  const tierRank: Record<string, number> = { huang: 1, xuan: 2, di: 3, tian: 4, xian: 5 };
  const tierPrice: Record<string, number> = { huang: 200, xuan: 700, di: 2600, tian: 9000 };
  const currentTier = tierRank[String(gfRows.find((r) => r.id === current)?.tier ?? 'huang')] ?? 1;

  for (const id of owned) {
    const t = tierRank[String(gfRows.find((r) => r.id === id)?.tier ?? 'huang')] ?? 1;
    if (t > currentTier) return { name: 'world-action', args: { name: 'do_setgf', args: [id] } };
  }
  const realmIdx = num(view.xRealm);
  if (sect.sworn && realmIdx >= 1 && currentTier < 3) {
    const candidate = gfRows.find((gf) => {
      const tier = String(gf.tier ?? '');
      const t = tierRank[tier] ?? 1;
      return (
        gf.role === 'dao' && t > currentTier && t <= 3 && !gf.el && !owned.includes(String(gf.id))
      );
    });
    if (candidate) {
      const price = tierPrice[String(candidate.tier)] ?? 700;
      if (contrib >= price) {
        return { name: 'world-action', args: { name: 'do_libb', args: [String(candidate.id)] } };
      }
    }
  }
  return null;
}

function pickBalancedBookStep(
  view: Record<string, unknown>,
): { name: string; args?: unknown } | null {
  const realmIdx = num(view.xRealm);
  const books = arr(view.books).map(String);
  const bookRead = rec(view.bookRead);
  const stones = num(view.stones);
  const stats = rec(view.stats);
  const insight = num(stats.insight, 8) + Math.floor(num(view.insightXp) / 20);
  const daoshu = arr(CONTENT.DAOSHU).map(rec);

  for (const id of books) {
    const row = daoshu.find((b) => b.id === id);
    const layers = arr(row?.layers);
    const readCount = num(bookRead[id]);
    if (readCount < layers.length) {
      const need = rec(rec(layers[readCount]).need);
      if (
        num(stats.insight, 8) >= num(need.insight) &&
        num(stats.heart, 8) >= num(need.heart) &&
        realmIdx >= num(need.realm)
      ) {
        return { name: 'world-action', args: { name: 'do_readbook', args: [id] } };
      }
    }
  }
  if (realmIdx >= 1 && (books.length === 0 || insight < 12)) {
    const affordable = daoshu
      .filter((row) => !books.includes(String(row.id ?? '')) && stones >= num(row.price))
      .sort((a, b) => num(a.price) - num(b.price))[0];
    if (affordable) {
      return { name: 'world-action', args: { name: 'do_buybook', args: [String(affordable.id)] } };
    }
  }
  return null;
}

function nextPromptAction(
  promptId: string | null,
  archetype: CohortArchetype,
  view: Record<string, unknown>,
): { name: string; args?: unknown } | null {
  if (!promptId) return null;
  if (promptId === 'meditate-result' || promptId === 'cultivate-to-result') return null;
  if (promptId === 'break-phase:foundation') {
    const useShen = archetype === 'pure-shen' || archetype === 'both';
    return {
      name: 'world-action',
      args: { name: 'do_breakphase', args: [useShen ? 'shen' : 'xian'] },
    };
  }
  if (promptId === 'tribulation') {
    const useShen = archetype === 'pure-shen' || archetype === 'both';
    return {
      name: 'world-action',
      args: { name: 'do_breakphase', args: ['confirm', useShen ? 'shen' : 'xian'] },
    };
  }
  if (promptId === 'heart-demon') {
    return { name: 'answer-heart-demon', args: { choice: 'admit' } };
  }
  if (promptId === 'break-result') {
    return { name: 'continue-after-break' };
  }
  if (promptId.startsWith('after-break:')) {
    const step = promptId.slice('after-break:'.length);
    if (step === 'fate') {
      const firstFate = String(rec(arr(CONTENT.FATES)[0]).id ?? 'jianxin');
      return { name: 'world-action', args: { name: 'do_fatepick', args: [firstFate] } };
    }
    if (step === 'forge') {
      return { name: 'world-action', args: { name: 'do_bmforge', args: ['sword', 'metal'] } };
    }
    return { name: 'complete-after-break', args: { step } };
  }
  if (rec(view.breakPop).phase === 'settle') {
    return { name: 'continue-after-break' };
  }
  return null;
}

export function runCohortLife(options: CohortRunOptions): CohortRunSummary {
  const maxSteps = Math.max(10, Math.trunc(options.maxSteps ?? 120));
  const contentVersion = options.contentVersion ?? '0.3.0';
  const cultivation: 'xian' | 'shen' | 'both' =
    options.archetype === 'pure-shen' ? 'shen' : options.archetype === 'both' ? 'both' : 'xian';

  let state = createGame({ seed: options.seed, contentVersion, now: 0 });
  const initRes = dispatch(state, 'create', {
    mode: 'random',
    choiceIndex: 0,
    cultivation,
    name: '问道者',
  });
  if (!initRes) throw new Error(`Cohort create failed for ${options.seed}`);
  state = initRes.state;
  const startRes = dispatch(state, 'start', undefined);
  if (!startRes) throw new Error(`Cohort start failed for ${options.seed}`);
  state = startRes.state;

  let promptId: string | null = null;
  let maxXRealm = 0;
  let maxPillar = 0;
  let steps = 0;
  let blockedAtGate = false;
  let idleStreak = 0;
  let stagnantSteps = 0;
  let lastProgressKey = '';

  const trackState = (s: GameState, events: GameEvent[]): void => {
    const view = toLegacyView(s) as Record<string, unknown>;
    maxXRealm = Math.max(maxXRealm, num(view.xRealm));
    maxPillar = Math.max(maxPillar, num(view.pillar));
    for (const ev of events) {
      if (ev.type === 'prompt') promptId = ev.promptId;
      else if (ev.type === 'signal' && ev.signal === 'after-break') promptId = null;
      else if (ev.type === 'notice' && /未成|未读|门槛|极限|止于|供得起|止步/.test(ev.text))
        blockedAtGate = true;
    }
  };

  trackState(state, []);

  for (let i = 0; i < maxSteps; i += 1) {
    const phase = state.meta.phase;
    if (phase === 'over' || phase === 'dying') break;
    const view = toLegacyView(state) as Record<string, unknown>;
    const progressKey = `${num(view.xRealm)}:${num(view.xStage)}:${num(view.pillar)}:${num(view.shenxingPoints)}`;
    if (progressKey === lastProgressKey) stagnantSteps += 1;
    else {
      lastProgressKey = progressKey;
      stagnantSteps = 0;
    }
    if (stagnantSteps >= 40 && i >= 60 && options.archetype !== 'balanced-xian') break;

    let cmd: { name: string; args?: unknown } | null = null;
    if (phase === 'combat') {
      cmd = handleCombatStep(state, view);
    } else {
      cmd = nextPromptAction(promptId, options.archetype, view);
      if (!cmd) {
        promptId = null;
        const realms = arr(CONTENT.XIAN_REALMS).map(rec);
        const pillars = arr(CONTENT.PILLARS).map(rec);
        const realmIdx = num(view.xRealm);
        const pillarIdx = num(view.pillar);
        const needXiuwei = num(realms[realmIdx]?.need, 30);
        const needXianghuo = num(pillars[pillarIdx]?.need, 120);
        const tribLock = num(view.tribLock);

        if (options.archetype === 'pure-xiuwei') {
          if (blockedAtGate) break;
          if (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei && tribLock === 0) {
            cmd = view.prep
              ? { name: 'break-xian' }
              : { name: 'prepare-break', args: { kind: 'place', value: 'wild' } };
          } else if (tribLock > 0 || (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei)) {
            cmd = { name: 'cultivate' };
          } else {
            cmd = { name: 'meditate', args: { years: 3 } };
          }
        } else if (options.archetype === 'balanced-xian') {
          const sect = rec(view.sect);
          const turnYear = Math.floor((state.meta.turn - 1) / 12) + 1;
          const hadTourney = arr(sect.tournaments).some((t) => num(rec(t).year) === turnYear);
          const trials = arr(CONTENT.TRIALS).map(rec);
          const flags = rec(view.flags);
          const nextTrial = trials.find(
            (t) =>
              num(t.order) <= 4 && !flags[`trial:star:${String(t.id)}`] && realmIdx >= num(t.realm),
          );
          if (realmIdx >= 1 && !sect.sworn) {
            cmd = { name: 'world-action', args: { name: 'do_joinsect', args: [0] } };
          } else if (
            sect.sworn &&
            num(sect.rank) === 0 &&
            num(sect.contrib) >= 60 &&
            num(sect.prestige) >= 15 &&
            num(sect.tasksDone) >= 2 &&
            idleStreak === 0
          ) {
            cmd = { name: 'world-action', args: { name: 'do_sectup' } };
          } else if (
            sect.sworn &&
            realmIdx >= 1 &&
            !hadTourney &&
            num(view.stones) < 700 &&
            idleStreak === 0
          ) {
            cmd = { name: 'world-action', args: { name: 'do_secttournament' } };
          } else if (nextTrial && realmIdx >= 1 && num(view.stones) < 800 && idleStreak === 0) {
            cmd = {
              name: 'world-action',
              args: { name: 'do_trialenter', args: [String(nextTrial.id)] },
            };
          } else if (sect.sworn && realmIdx >= 1 && num(sect.tasksDone) < 3 && idleStreak === 0) {
            cmd = { name: 'world-action', args: { name: 'do_secttask', args: [0] } };
          } else {
            cmd =
              pickBalancedDaogong(view) ??
              pickBalancedBookStep(view) ??
              (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei && tribLock === 0
                ? view.prep
                  ? { name: 'break-xian' }
                  : {
                      name: 'prepare-break',
                      args: { kind: 'place', value: sect.sworn ? 'sect' : 'wild' },
                    }
                : tribLock > 0 || (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei)
                  ? { name: 'cultivate' }
                  : realmIdx >= 2 && arr(view.books).length === 0 && num(view.stones) < 600
                    ? { name: 'world-action', args: { name: 'do_secttask', args: [0] } }
                    : { name: 'meditate', args: { years: 5 } });
          }
        } else if (options.archetype === 'pure-shen') {
          if (blockedAtGate && maxPillar >= 1 && num(view.shenxingPoints) >= 10) break;
          const orderRank = num(rec(rec(view.miaoUp).order).rank);
          if (orderRank === 0 && num(view.merit) >= 50 && num(view.xianghuo) >= 200) {
            cmd = { name: 'world-action', args: { name: 'do_shenord', args: ['join'] } };
          } else if (num(view.followers) < 120) {
            cmd = { name: 'world-action', args: { name: 'do_preach' } };
          } else if (num(view.piety, 1) < 1.3 && num(view.xianghuo) >= 50) {
            cmd = { name: 'world-action', args: { name: 'do_xs', args: ['small'] } };
          } else if (
            num(view.xianghuo) >= needXianghuo &&
            pillarIdx < pillars.length - 1 &&
            tribLock === 0 &&
            !blockedAtGate
          ) {
            cmd = { name: 'world-action', args: { name: 'do_breakphase', args: ['shen-start'] } };
          } else if (tribLock > 0 || blockedAtGate || num(view.xianghuo) >= needXianghuo) {
            cmd = { name: 'world-action', args: { name: 'do_preach' } };
          } else {
            cmd = { name: 'meditate', args: { years: 2 } };
          }
        } else {
          // both 仙神双修
          if (maxXRealm >= 2 && num(view.shenxingPoints) >= 15 && i >= 120) break;
          const orderRank = num(rec(rec(view.miaoUp).order).rank);
          if (orderRank === 0 && num(view.merit) >= 50 && num(view.xianghuo) >= 200) {
            cmd = { name: 'world-action', args: { name: 'do_shenord', args: ['join'] } };
          } else if (num(view.followers) < 40) {
            cmd = { name: 'world-action', args: { name: 'do_preach' } };
          } else if (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei && tribLock === 0) {
            cmd = view.prep
              ? { name: 'break-xian' }
              : { name: 'prepare-break', args: { kind: 'place', value: 'wild' } };
          } else {
            cmd =
              pickBalancedBookStep(view) ??
              (tribLock > 0 || (needXiuwei > 0 && num(view.xiuwei) >= needXiuwei)
                ? { name: 'cultivate' }
                : { name: 'meditate', args: { years: 3 } });
          }
        }
      }
    }

    const beforeTurn = state.meta.turn;
    const beforePhase = state.meta.phase;
    let res = cmd ? dispatch(state, cmd.name, cmd.args) : null;
    if (!res) {
      promptId = null;
      res =
        dispatch(
          state,
          options.archetype === 'pure-shen' ? 'world-action' : 'cultivate',
          options.archetype === 'pure-shen' ? { name: 'do_preach' } : undefined,
        ) ?? dispatch(state, 'advance-xun', { n: 1 });
    }
    if (!res) break;
    const stayedSame =
      res.state.meta.turn === beforeTurn &&
      res.state.meta.phase === beforePhase &&
      !res.events.some((ev) => ev.type === 'prompt');
    idleStreak = stayedSame ? idleStreak + 1 : 0;
    if (idleStreak >= 3) {
      const nudge = dispatch(state, 'cultivate', undefined);
      if (nudge) {
        state = nudge.state;
        trackState(state, nudge.events);
        idleStreak = 0;
        steps += 1;
        continue;
      }
    }
    state = res.state;
    steps += 1;
    trackState(state, res.events);
  }

  const finalView = toLegacyView(state) as Record<string, unknown>;
  const ended = state.meta.phase === 'over';
  return {
    seed: options.seed,
    archetype: options.archetype,
    steps,
    maxXRealm: Math.max(maxXRealm, num(finalView.xRealm)),
    maxPillar: Math.max(maxPillar, num(finalView.pillar)),
    shenxingPoints: num(finalView.shenxingPoints),
    stones: num(finalView.stones),
    age: num(finalView.age),
    ended,
    ending: ended ? String(finalView.endingId ?? finalView.ending ?? '') || 'fall' : null,
    blockedAtGate,
  };
}

export function runCohortComparison(
  options: {
    livesPerPath?: number;
    maxSteps?: number;
  } = {},
): {
  livesPerPath: number;
  totalLives: number;
  aggregates: Record<CohortArchetype, CohortAggregate>;
} {
  const livesPerPath = Math.max(1, Math.trunc(options.livesPerPath ?? 25));
  const maxSteps = Math.max(20, Math.trunc(options.maxSteps ?? 120));
  const paths: CohortArchetype[] = ['pure-xiuwei', 'balanced-xian', 'pure-shen', 'both'];
  const aggregates = {} as Record<CohortArchetype, CohortAggregate>;

  for (const archetype of paths) {
    const runs: CohortRunSummary[] = [];
    for (let i = 0; i < livesPerPath; i += 1) {
      runs.push(
        runCohortLife({
          seed: `cohort-${archetype}-${i + 1}`,
          archetype,
          maxSteps,
        }),
      );
    }
    aggregates[archetype] = {
      archetype,
      lives: runs.length,
      avgMaxXRealm: Number((runs.reduce((s, r) => s + r.maxXRealm, 0) / runs.length).toFixed(2)),
      maxXRealmSeen: Math.max(...runs.map((r) => r.maxXRealm)),
      zifuOrHigherRate: Number(
        (runs.filter((r) => r.maxXRealm >= 3).length / runs.length).toFixed(2),
      ),
      jindanOrHigherRate: Number(
        (runs.filter((r) => r.maxXRealm >= 4).length / runs.length).toFixed(2),
      ),
      avgMaxPillar: Number((runs.reduce((s, r) => s + r.maxPillar, 0) / runs.length).toFixed(2)),
      avgShenxingPoints: Number(
        (runs.reduce((s, r) => s + r.shenxingPoints, 0) / runs.length).toFixed(1),
      ),
      blockedRate: Number((runs.filter((r) => r.blockedAtGate).length / runs.length).toFixed(2)),
      endedRate: Number((runs.filter((r) => r.ended).length / runs.length).toFixed(2)),
    };
  }

  return {
    livesPerPath,
    totalLives: livesPerPath * paths.length,
    aggregates,
  };
}
