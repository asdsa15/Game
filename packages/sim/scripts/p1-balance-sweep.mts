/**
 * P1 数值防失衡对照（方案 §五.3 / 《战斗平衡口径定义》§2.1）。
 *
 * 3 先天体质 × 2 灵根 × 3 档敌人（FOE_BASE low/mid/high）× 100 种子，
 * 逐场统计：**玩家主动出招次数**（口径定义的 TTK 计数单位，不是拍数、不是敌人出手）、
 * 实际拍数、敌方有效行动次数、胜率。
 *
 * 判定：击杀出招数落在 4–8 区间，且任一路线胜率领先不超过 10%。
 *
 * 运行：npx tsx packages/sim/scripts/p1-balance-sweep.mts
 */
import { apply, commandOf, createGame, type GameState } from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';

const BODIES = ['sword', 'ice', 'plain'] as const;
const ROOTS = ['earth', 'pseudo'] as const;
const TIERS = [
  { name: 'low', power: 6, hp: 60 },
  { name: 'mid', power: 8, hp: 60 },
  { name: 'high', power: 10, hp: 62 },
] as const;
const SEEDS = 100;
/** 《战斗平衡口径定义》§2.1 目标区间。 */
const TTK_MIN = 4;
const TTK_MAX = 8;
/** 方案 §五.3：任一路线胜率领先不得超过 10 个百分点。 */
const WIN_GAP_MAX = 0.1;

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * 灵根主行 → 该根型适配的入门术法。
 *
 * 必须选**同一道脉档位都可用**的招，否则两组不可比：
 * SKILL_ALLOWLIST 里 jianqi 有 t1、luoshi 最低 t2——若 earth 组在 1 转
 * 只能用普攻、pseudo 组能用剑气纵横，TTK 差一倍是**对照设计**造成的，
 * 不是平衡缺陷。故两组统一取 t1 可用的招。
 */
const SKILL_BY_ROOT: Record<string, string> = { earth: 'hanshui', pseudo: 'jianqi' };

function buildState(body: string, root: string, seed: string): GameState {
  let state = createGame({ seed, contentVersion: '0.3.0', now: 0 });
  const opts = { content: CONTENT, now: () => 0 };
  state = apply(
    state,
    commandOf('create')!,
    { mode: 'legacy', name: '对照', body, root },
    opts,
  ).state;
  state = apply(state, commandOf('start')!, undefined, opts).state;

  const cult = rec(state.domains.cultivate);
  cult.body = body;
  cult.root = root;
  cult.rootEls = root === 'earth' ? ['metal', 'water'] : ['metal', 'fire'];
  cult.xRealm = 0;
  cult.xStage = 1;
  cult.xiuwei = 30;

  // 装配术法：skillsEquip / skillsKnown 在 **combat 域**（不在 legacy、不在 cultivate）。
  // 不装配则全程只出普攻，TTK 会虚高近一倍（普攻 mul 1.0 < 术法 1.35–1.4）。
  const combatData = rec(state.domains.combat);
  const equipped = [SKILL_BY_ROOT[root] ?? 'jianqi'];
  combatData.skillsKnown = equipped;
  combatData.skillsEquip = equipped;

  // hp / mp 落在 legacy 域（写进 cultivate 会被 schema 拒收）。
  const legacy = rec(state.domains.legacy);
  legacy.hp = 100;
  legacy.hpMax = 100;
  legacy.mp = 100;
  legacy.mpMax = 100;
  return state;
}

interface FightResult {
  killed: boolean;
  strikes: number;
  clock: number;
  foeActions: number;
}

function fight(state: GameState, tier: (typeof TIERS)[number]): FightResult {
  const opts = { content: CONTENT, now: () => 0 };
  let cur = apply(
    state,
    commandOf('start-combat')!,
    { foe: { power: tier.power, hpMax: tier.hp, hp: tier.hp } },
    opts,
  ).state;

  let strikes = 0;
  let clock = 0;
  const foeActions = 0;
  let guard = 0;
  while (cur.meta.phase === 'combat' && guard < 600) {
    guard += 1;
    const combat = rec(rec(cur.domains.combat).combat);
    clock = num(combat.clock);
    const list =
      (combat.actions as
        | {
            id: string;
            sub: string;
            arg?: string;
            source: string;
            ready: boolean;
            reason: string | null;
          }[]
        | undefined) ?? [];
    const ready = list.filter((a) => a && a.ready);
    const usableSkill = ready.find((a) => a.source === 'skill');
    if (usableSkill) {
      // 术法可用：出术法（真实玩家策略：术法伤害高于普攻）。
      cur = apply(
        cur,
        commandOf('combat-action')!,
        { id: usableSkill.id, sub: usableSkill.sub, arg: usableSkill.arg ?? '' },
        opts,
      ).state;
      strikes += 1;
      if (num(rec(rec(rec(cur.domains.combat).combat).foe).hp) <= 0) break;
      continue;
    }
    // 术法不可用：若因距离不够，先移动到位（剑气纵横等需近身）。
    const blockedByRange = list.some(
      (a) => a.source === 'skill' && !a.ready && String(a.reason ?? '').includes('距离'),
    );
    const move = blockedByRange ? list.find((a) => a.sub === 'move' && a.ready) : undefined;
    if (move) {
      cur = apply(
        cur,
        commandOf('combat-action')!,
        { id: move.id, sub: move.sub, arg: move.arg ?? '' },
        opts,
      ).state;
      continue;
    }
    // 其余情况：普攻兜底。
    const attack = ready.find((a) => a.sub === 'attack');
    if (attack) {
      cur = apply(cur, commandOf('combat-action')!, { id: attack.id, sub: attack.sub }, opts).state;
      strikes += 1;
      if (num(rec(rec(rec(cur.domains.combat).combat).foe).hp) <= 0) break;
      continue;
    }
    // 无可用动作：等一拍让战术时钟推进。
    cur = apply(cur, commandOf('combat-wait')!, undefined, opts).state;
  }
  const foe = rec(rec(rec(cur.domains.combat).combat).foe);
  return { killed: num(foe.hp) <= 0, strikes, clock, foeActions };
}

interface Row {
  body: string;
  root: string;
  tier: string;
  winRate: number;
  avgTtk: number;
  p90Ttk: number;
  avgClock: number;
}

const rows: Row[] = [];
for (const body of BODIES) {
  for (const root of ROOTS) {
    for (const tier of TIERS) {
      const ttks: number[] = [];
      const clocks: number[] = [];
      let wins = 0;
      for (let i = 0; i < SEEDS; i += 1) {
        const seed = `p1-${body}-${root}-${tier.name}-${i}`;
        const r = fight(buildState(body, root, seed), tier);
        if (r.killed) wins += 1;
        ttks.push(r.strikes);
        clocks.push(r.clock);
      }
      ttks.sort((a, b) => a - b);
      rows.push({
        body,
        root,
        tier: tier.name,
        winRate: wins / SEEDS,
        avgTtk: ttks.reduce((s, v) => s + v, 0) / ttks.length,
        p90Ttk: ttks[Math.min(ttks.length - 1, Math.floor(ttks.length * 0.9))] ?? 0,
        avgClock: clocks.reduce((s, v) => s + v, 0) / clocks.length,
      });
    }
  }
}

console.log('| 体质 | 灵根 | 敌档 | 胜率 | TTK均 | TTK P90 | 平均拍数 |');
console.log('|---|---|---|---|---|---|---|');
for (const r of rows) {
  console.log(
    `| ${r.body} | ${r.root} | ${r.tier} | ${(r.winRate * 100).toFixed(0)}% | ${r.avgTtk.toFixed(1)} | ${r.p90Ttk} | ${r.avgClock.toFixed(0)} |`,
  );
}

const winGap = Math.max(...rows.map((r) => r.winRate)) - Math.min(...rows.map((r) => r.winRate));
const ttkOut = rows.filter((r) => r.avgTtk < TTK_MIN || r.avgTtk > TTK_MAX);
console.log(`\n组合数：${rows.length} × ${SEEDS} 种子 = ${rows.length * SEEDS} 场`);
console.log(`TTK 越界组合：${ttkOut.length}（目标区间 ${TTK_MIN}–${TTK_MAX}）`);
for (const r of ttkOut) {
  console.log(
    `  · ${r.body}/${r.root}/${r.tier}：TTK ${r.avgTtk.toFixed(1)}（胜率 ${(r.winRate * 100).toFixed(0)}%）`,
  );
}
console.log(`路线间最大胜率差：${(winGap * 100).toFixed(0)}%（阈值 ≤${WIN_GAP_MAX * 100}%）`);
console.log(
  ttkOut.length === 0 && winGap <= WIN_GAP_MAX
    ? '结论：PASS（TTK 在区间内且胜率差达标）'
    : '结论：需复核（见上方越界组合）',
);
