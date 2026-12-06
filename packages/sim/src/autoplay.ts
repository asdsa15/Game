/**
 * 自动决策引擎：让无头模拟「自己会玩」，用于长局回归与数值分布统计。
 *
 * 为什么要有它（《战斗与经济优化方案》§5 第 4 周前置）：
 * runHeadless 只会推进旬，golden.ts 只会回放固定指令。两者都回答不了
 * 「这套数值长期跑下来正不正常」——那需要成百上千局**自主决策**的对局。
 * 没有这层能力，check:balance 只能做静态表校验，100 世模拟根本跑不起来。
 *
 * 设计约束：
 * 1. **只用公开命令**（apply + commandOf），不碰 core 内部状态。
 *    这样它验证的是玩家真能走的路径，而不是只有测试能走的捷径。
 * 2. **决策必须可复现**：给定状态 + 种子 → 同一串指令。可复现是长局统计的前提。
 * 3. **不在 core 里**：core 要保持纯净（不依赖随机决策策略），策略属于模拟层。
 */
import {
  apply,
  commandOf,
  createGame,
  hashState,
  type GameEvent,
  type GameState,
} from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';

/** 一局自动对局的配置。 */
export interface AutoplayOptions {
  seed: string;
  contentVersion?: string;
  now?: number;
  /** 最多推进多少个决策步（一步可能是修炼、也可能是一次战斗动作）。 */
  maxSteps?: number;
  /** 进入结局即停；设 false 可强行跑满 maxSteps。 */
  stopOnEnding?: boolean;
}

/** 单局统计——第 4 周看的就是这些分布。 */
export interface AutoplayStats {
  ended: boolean;
  steps: number;
  xun: number;
  realm: number;
  age: number;
  stones: number;
  combats: number;
  combatWins: number;
  avgCombatActions: number;
  ending: string | null;
  hash: string;
}

export interface AutoplayResult {
  state: GameState;
  events: GameEvent[];
  stats: AutoplayStats;
}

/**
 * 确定性随机源（xorshift）。
 *
 * 不用 Math.random 有两个原因：core 的 lint 边界规则禁止它；且长局统计必须可复现
 * ——「上一轮跑出 62% 胜率、这一轮 41%」这种漂移如果来自随机源，就永远查不清。
 */
export function makeRng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 4294967296;
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * 玩家可读视图字段在 `domains.meta` 顶层（hp / hpMax / stones / name …），
 * 不在 `meta.legacy` 里。这里踩过一次：读 legacy.hp 得到 undefined，
 * 决策逻辑把 hp/hpMax 算成 0/1，于是每步都判「低血」→ 永远防守 → 战斗永不结束。
 */
function metaOf(state: GameState): Record<string, unknown> {
  return record((state.domains as Record<string, unknown>).meta);
}

function legacyOf(state: GameState): Record<string, unknown> {
  return metaOf(state);
}

/** 取战斗域的 combat 快照；不在战斗返回 null。 */
export function combatOf(state: GameState): Record<string, unknown> | null {
  const domain = record((state.domains as Record<string, unknown>).combat);
  const combat = record(domain.combat);
  return Object.keys(combat).length ? combat : null;
}

export type Decision = { name: string; args?: unknown } | null;

/**
 * 一步决策。
 *
 * 优先级刻意做成「保命 > 打斗 > 修炼」：低血先守，战斗中优先攻击，
 * 平时修到当前境界满再破境。这是最笨但最能暴露数值问题的策略——
 * 它不加任何「聪明」判断，跑出来的 TTK 都是架构本身决定的。
 */
export function decide(state: GameState, rng: () => number): Decision {
  const phase = state.meta.phase;
  if (phase === 'over' || phase === 'dying') return null;

  if (phase === 'combat') {
    const combat = combatOf(state);
    /**
     * 只有 phase === 'player' 才能出招；其余（cast / enemy / settle）必须先推进时钟。
     * 踩过一次：不看 phase 直接 attack，得到「正在恢复，请先等待」，
     * 而每次 attack 都因后摇被拒，时钟不前进，战斗于是永远打不完
     * ——20 局样本里每局 400 步、combatActions 384+ 就是这个形态。
     */
    if (!combat) return { name: 'combat-wait' };
    if (String(combat.phase ?? '') !== 'player') return { name: 'combat-wait' };

    /**
     * 时序可行性判断：动作要占用 ticks 拍，必须在敌方意图到来**之前**完成，
     * 否则 core 直接拒绝（"此行动需 3 拍，赶不及敌方意图"）。
     * 攻击 3 拍、守势 2 拍；剩余拍数不够就只能 wait 等敌方出手。
     * 少了这一层，每一步攻击都被拒、时钟也不前进，战斗永远打不完——
     * 这正是 20 局样本每局 400 步全是 combat-action 的成因。
     */
    const clock = num(combat.clock);
    const foeNextAt = num(combat.foeNextAt, Number.POSITIVE_INFINITY);
    const room = foeNextAt - clock;

    const meta = metaOf(state);
    const hp = num(meta.hp);
    const hpMax = Math.max(1, num(meta.hpMax, 1));
    const lowHp = hp / hpMax < 0.3;

    // 低血且守势来得及（2 拍）→ 先守
    if (lowHp && room >= 2) return { name: 'combat-action', args: { sub: 'defend' } };
    // 攻击来得及（3 拍）→ 攻
    if (room >= 3) return { name: 'combat-action', args: { sub: 'attack' } };
    // 都来不及 → 等敌方出手，腾出新的时间窗
    return { name: 'combat-wait' };
  }

  const cultivate = record((state.domains as Record<string, unknown>).cultivate);
  const xiuwei = num(cultivate.xiuwei);
  const need = num(cultivate.need, 30);
  if (xiuwei >= need) {
    // 未备好准备项就先备一条：prepare-break 需要 {kind, value}，
    // 缺参数会抛「破境准备参数缺失」。选 wild + 无丹药，不消耗物品。
    return cultivate.prep
      ? { name: 'break-xian' }
      : { name: 'prepare-break', args: { kind: 'place', value: 'wild' } };
  }

  /**
   * 战斗频率随实力提升，而不是固定概率。
   *
   * 固定 18% 意味着胎息期（HP 100）也会频繁开战，结果 20 局里多数在
   * 第 20 步就打进 dying —— 那不是数值问题，是策略太莽。
   * 这里按境界分档：胎息期少打（练手感），练气后逐步加码。
   * 这样跑出来的 TTK 分布才是「正常玩家会走到的战斗」。
   */
  const realm = num(cultivate.xRealm);
  const combatChance = realm === 0 ? 0.05 : realm === 1 ? 0.1 : 0.15;
  if (rng() < combatChance) return { name: 'start-combat' };
  return { name: 'cultivate' };
}

/** 跑一局自动对局。命令被拒就换下一个决策，不做硬重试（否则会卡在某条命令上打转）。 */
export function runAutoplay(options: AutoplayOptions): AutoplayResult {
  const maxSteps = Math.max(1, Math.trunc(options.maxSteps ?? 200));
  const now = options.now ?? 0;
  const contentVersion = options.contentVersion ?? '0.1.0';
  const stopOnEnding = options.stopOnEnding !== false;
  const rng = makeRng(options.seed);
  // ApplyOptions.now 是「时钟函数」不是时间戳：固定返回同一个值即为冻结时钟，
  // 这正是无头模拟要的确定性（不读系统时间）。
  const gameOptions = { content: CONTENT, now: () => now };

  let state = createGame({ seed: options.seed, contentVersion, now });
  const events: GameEvent[] = [];
  // createGame 只造外壳（没有修炼域）；必须先走 create 立道籍，再 start 开局。
  // 少了 create 这一步，后续任何命令都会抛「当前状态没有修炼域」。
  for (const name of ['create', 'start'] as const) {
    const command = commandOf(name);
    if (!command) continue;
    const result = apply(state, command, name === 'create' ? {} : undefined, gameOptions);
    state = result.state;
    events.push(...result.events);
  }

  let steps = 0;
  let combats = 0;
  let combatWins = 0;
  let combatActions = 0;
  let wasInCombat = false;
  let prevPhase = state.meta.phase;

  for (let i = 0; i < maxSteps; i++) {
    if (stopOnEnding && (state.meta.phase === 'over' || state.meta.phase === 'dying')) break;
    const decision = decide(state, rng);
    if (!decision) break;

    const nowInCombat = state.meta.phase === 'combat';
    if (nowInCombat && !wasInCombat) combats += 1;
    if (nowInCombat) combatActions += 1;
    wasInCombat = nowInCombat;

    const command = commandOf(decision.name as never);
    if (!command) continue;
    const result = apply(state, command, decision.args, gameOptions);
    state = result.state;
    events.push(...result.events);
    steps += 1;

    if (prevPhase === 'combat' && state.meta.phase === 'play') combatWins += 1;
    prevPhase = state.meta.phase;
  }

  const cultivate = record((state.domains as Record<string, unknown>).cultivate);
  const meta = metaOf(state);
  const ending = state.meta.phase === 'over' ? String(meta.ending ?? '') : '';
  const stats: AutoplayStats = {
    ended: state.meta.phase === 'over',
    steps,
    xun: num(state.meta.xun),
    realm: num(cultivate.xRealm),
    age: num(cultivate.age),
    stones: num(legacyOf(state).stones),
    combats,
    combatWins,
    avgCombatActions: combats > 0 ? Math.round((combatActions / combats) * 10) / 10 : 0,
    ending: ending || null,
    hash: hashState(state),
  };
  return { state, events, stats };
}

/** 批量跑多局：check:balance 与 100 世模拟的入口。 */
export function runAutoplayBatch(
  seeds: readonly string[],
  options: Partial<AutoplayOptions> = {},
): AutoplayResult[] {
  return seeds.map((seed) => runAutoplay({ ...options, seed }));
}
