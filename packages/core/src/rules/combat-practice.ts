import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { log, n, rec, setv } from './combat-model.ts';
import { settleSectMeetCombat } from './sect-meet.ts';

/** 演武快照跳过 meta 域整块克隆（改为仅保日志字段、其余气血/灵力等字段完整回滚）。 */
const PRACTICE_META_KEY = '__practiceMeta';
const PRACTICE_META_DOMAIN_KEY = '__practiceMetaDomain';
const PRESERVED_META_KEYS = new Set(['log', 'logSeq', 'chronicle']);
const EXCLUDED_DOMAINS = new Set(['meta', PRACTICE_META_KEY, PRACTICE_META_DOMAIN_KEY]);

/** 用 JSON 往返替代 structuredClone，兼容 Vue 响应式代理且与存档格式一致。 */
function clonePlain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

export function isPracticeCombat(c: CombatState | null | undefined): boolean {
  return rec(c?.origin).kind === 'practice';
}

export function capturePracticeSnapshot(ctx: CmdCtx): Record<string, unknown> {
  const metaDomain = rec(ctx.s.domains.meta);
  const metaVitals: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metaDomain)) {
    if (PRESERVED_META_KEYS.has(key) || value === undefined) continue;
    metaVitals[key] = clonePlain(value);
  }
  const snapshot: Record<string, unknown> = {
    [PRACTICE_META_KEY]: {
      rngState: ctx.s.meta.rngState,
      rngDraws: ctx.s.meta.rngDraws,
    },
    [PRACTICE_META_DOMAIN_KEY]: metaVitals,
  };
  for (const [key, value] of Object.entries(ctx.s.domains)) {
    if (EXCLUDED_DOMAINS.has(key) || value === undefined) continue;
    snapshot[key] = clonePlain(value);
  }
  return snapshot;
}

export type PracticeOutcome = 'win' | 'lose' | 'exit';

export function finishPracticeCombat(
  ctx: CmdCtx,
  c: CombatState,
  outcome: PracticeOutcome,
  detail?: string,
): void {
  const foeName = String(rec(c.foe).name ?? '演武假想敌');
  const beats = n(c.clock);
  const rounds = n(c.round);
  const facts: string[] = [];
  const player = rec(c.player);
  if (rounds > 0 && n(player.hpMax) > 0) {
    facts.push(
      `收手时气血 ${Math.max(0, Math.round(n(player.hp)))}/${Math.round(n(player.hpMax))} · 灵力 ${Math.max(0, Math.round(n(player.mp)))}/${Math.round(n(player.mpMax))}`,
    );
  }
  const combatLogs = Array.isArray(c.log) ? c.log : [];
  const shortageEntry = combatLogs.find((item) => {
    const line = typeof item === 'string' ? item : String(rec(item).text ?? rec(item).txt ?? '');
    return /灵力不足|真元不足|资源不足/.test(line);
  });
  if (shortageEntry) {
    const text =
      typeof shortageEntry === 'string'
        ? shortageEntry
        : String(rec(shortageEntry).text ?? rec(shortageEntry).txt ?? '');
    if (text) facts.push(`首次资源不足：${text}`);
  }
  const raw = c.practiceSnapshot;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const snapshot = raw as Record<string, unknown>;
    for (const key of Object.keys(ctx.s.domains)) {
      if (EXCLUDED_DOMAINS.has(key)) continue;
      if (!(key in snapshot)) delete ctx.s.domains[key];
    }
    for (const [key, value] of Object.entries(snapshot)) {
      if (EXCLUDED_DOMAINS.has(key)) continue;
      ctx.s.domains[key] = clonePlain(value);
    }
    const savedMetaDomain = rec(snapshot[PRACTICE_META_DOMAIN_KEY]);
    if (Object.keys(savedMetaDomain).length > 0) {
      const currentMeta = rec(ctx.s.domains.meta);
      for (const key of Object.keys(currentMeta)) {
        if (PRESERVED_META_KEYS.has(key)) continue;
        if (!(key in savedMetaDomain)) delete currentMeta[key];
      }
      for (const [key, value] of Object.entries(savedMetaDomain)) {
        if (PRESERVED_META_KEYS.has(key)) continue;
        currentMeta[key] = clonePlain(value);
      }
      ctx.s.domains.meta = currentMeta;
    }
    const practiceMeta = rec(snapshot[PRACTICE_META_KEY]);
    if (typeof practiceMeta.rngState === 'number' && Number.isFinite(practiceMeta.rngState)) {
      ctx.s.meta.rngState = practiceMeta.rngState >>> 0;
      ctx.rng.restore?.(ctx.s.meta.rngState);
    }
    if (typeof practiceMeta.rngDraws === 'number' && Number.isFinite(practiceMeta.rngDraws)) {
      ctx.s.meta.rngDraws = Math.max(0, Math.trunc(practiceMeta.rngDraws));
    }
  }
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  ctx.emit({ type: 'phase', from: 'combat', to: 'play' });
  // D2：宗门大比手动参赛在快照还原之后再结算，战果/贡献才不会被演武回滚吞掉。
  settleSectMeetCombat(ctx, outcome);
  const tail = '气血、灵力、丹符、人情与寿元均已复原。';
  if (outcome === 'win') {
    log(ctx, `【演武胜出】击败${foeName}（历 ${beats} 拍 · ${rounds} 回合）；${tail}`, 'good');
  } else if (outcome === 'lose') {
    log(ctx, `【演武止步】败于${foeName}（历 ${beats} 拍 · ${rounds} 回合），点到为止；${tail}`);
  } else {
    log(ctx, `【退出演武】${detail ?? `已退出与${foeName}的演武`}；${tail}`, 'good');
  }
  ctx.emit({
    type: 'prompt',
    promptId: 'practice-summary',
    title:
      outcome === 'win'
        ? '演武胜出 · 复盘'
        : outcome === 'lose'
          ? '演武止步 · 复盘'
          : '退出演武 · 复盘',
    payload: {
      foeName,
      outcome,
      beats,
      rounds,
      facts: facts.slice(0, 2),
      sameFoeHint: '演武不发收益、不计过关，实战仍按当前关卡真实敌人与随机序列结算。',
    },
  });
}
