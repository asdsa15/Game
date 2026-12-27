/**
 * 大改版复跑/验收：story + combat 的无头确定性复跑。
 *
 * 只读调用 @wendao/core 的 apply / 纯函数，不读写任何真实存档，不依赖浏览器或 dev server。
 * 口径是「策略重算（policy re-simulation）」：从新局按当前规则与脚本内置确定性策略逐步选择命令重新推演，
 * 不读取历史存档、不回放历史命令流；与命令流回放 / 真实玩家操作记录 / 浏览器 e2e 不同。
 * 口径见 docs/07_落地执行/问道长生_大改版复跑基线_20261227.md。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '@wendao/core';
import type { CmdCtx, CombatPolicyId, GameState } from '@wendao/core';
import { CONTENT_VERSION, runtimeContent as CONTENT } from '@wendao/content';

const {
  apply,
  breakGate,
  breakReady,
  combatPolicyHandover,
  combatPolicyView,
  commandOf,
  createGame,
  deriveGoal,
  deriveGoalOverview,
  eventChainView,
  gameView,
  hashState,
  shenBreakGateRows,
} = core;

export type ReplayCultivation = 'xian' | 'shen' | 'both';
export type ReplayPolicy = 'attack-first' | 'defend-first';
export type WaitKind = 'recovering' | 'enemy' | 'active' | 'other';

/** 工具口径声明：写进 JSON 顶层与基线快照，避免把策略重算误读成命令流回放。 */
export const REPLAY_METHOD = {
  id: 'policy-resimulation',
  label: '策略重算（policy re-simulation）',
  what: '从新局起按当前代码规则和脚本内置确定性策略（attack-first / defend-first）逐步选择合法命令重新推演。',
  not: '不是历史存档/历史命令流回放，不是浏览器 e2e，也不是真实玩家操作记录。',
} as const;
export type BaselineOutcome =
  'act4' | 'still-act3' | 'broken-injury' | 'broken-other' | 'dying' | 'in-combat' | 'other';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const BASELINE_SNAPSHOT_REL = 'packages/sim/golden/story-baseline.json';
export const YAOLU_ID = 'qingyue_yaolu';
export const QINGFU_ID = 'qingfu';
/** 每局在战斗命令之前固定执行：create、start、do_chain(start/advance/advance/fight)。 */
export const SETUP_COMMANDS_PER_RUN = 6;

const OPTS = { content: CONTENT, now: () => 0 };
const CHAIN_SETUP: unknown[][] = [['start', YAOLU_ID], ['advance'], ['advance'], ['fight']];

function exec(state: GameState, name: string, args?: unknown) {
  const cmd = commandOf(name);
  if (!cmd) throw new Error(`未知命令：${name}`);
  return apply(state, cmd, args, OPTS);
}

function logsOf(events: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const raw of events) {
    const ev = raw as { type?: string; text?: string };
    if (ev.type === 'log' && typeof ev.text === 'string') out.push(ev.text);
  }
  return out;
}

function viewNum(state: GameState, key: string): number {
  const value = gameView(state)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function flagsOf(state: GameState): Record<string, unknown> {
  const meta = state.domains.meta as Record<string, unknown> | undefined;
  const flags = meta?.flags;
  return flags && typeof flags === 'object' ? (flags as Record<string, unknown>) : {};
}

export interface CombatActionRow {
  sub?: string;
  arg?: unknown;
  label?: string;
  ready?: boolean;
  disabled?: boolean;
  fitsWindow?: boolean;
  cost?: { ticks?: number; mp?: number };
}

export interface CombatEffectRow {
  type?: string;
  value?: number;
  ticksLeft?: number;
  source?: string;
}

export interface CombatIntentRow {
  at?: number;
  type?: string;
  name?: string;
}

export interface CombatView {
  clock?: number;
  phase?: string;
  playerNextAt?: number;
  foeNextAt?: number;
  actions?: CombatActionRow[];
  effects?: { me?: CombatEffectRow[]; foe?: CombatEffectRow[] };
  intentQueue?: CombatIntentRow[];
  stance?: unknown;
  shiLayers?: number;
  foe?: { hp?: number; hpMax?: number; mp?: number; name?: string } | null;
  origin?: { kind?: string; chainId?: string; step?: number };
}

export function combatOf(state: GameState): CombatView | null {
  const domain = state.domains.combat as { combat?: CombatView } | undefined;
  return domain?.combat ?? null;
}

function chainOf(state: GameState) {
  return eventChainView(gameView(state), CONTENT);
}

function chainSummary(state: GameState) {
  const ch = chainOf(state);
  if (!ch) return { id: '', title: '', active: false, done: false, step: 0, stepsTotal: 0 };
  return {
    id: ch.id,
    title: ch.title,
    active: ch.active,
    done: ch.done,
    step: ch.step,
    stepsTotal: ch.stepsTotal,
  };
}

// ---------------------------------------------------------------------------
// 新局 / 进入药路战斗
// ---------------------------------------------------------------------------

export function newGame(seed: string, cultivation: ReplayCultivation = 'xian'): GameState {
  let state = createGame({ seed, contentVersion: CONTENT_VERSION, now: 0 });
  state = exec(state, 'create', { mode: 'random', choiceIndex: 0, cultivation }).state;
  state = exec(state, 'start', undefined).state;
  return state;
}

/** 从新局走到《青岳药路》第三幕开战前（不含战斗命令）。 */
export function enterYaolu(state: GameState): GameState {
  let s = state;
  for (const args of CHAIN_SETUP) s = exec(s, 'world-action', { name: 'do_chain', args }).state;
  return s;
}

// ---------------------------------------------------------------------------
// 战斗策略：普攻优先 / 防御优先，不可出招则 combat-wait
// ---------------------------------------------------------------------------

export interface CombatDecision {
  command: 'combat-action' | 'combat-wait';
  args: { sub: string; arg: unknown } | undefined;
  sub: string;
  clock: number;
  phase: string;
  waitKind: WaitKind | null;
  readySubs: string[];
}

export function decideCombat(
  state: GameState,
  policy: ReplayPolicy = 'attack-first',
): CombatDecision {
  const c = combatOf(state);
  if (!c) throw new Error('当前局面不在战斗中');
  const clock = c.clock ?? 0;
  const phase = String(c.phase ?? '');
  const ready = (c.actions ?? []).filter((a) => a.ready === true);
  const order = policy === 'defend-first' ? ['defend', 'attack'] : ['attack', 'defend'];
  for (const sub of order) {
    const hit = ready.find((a) => a.sub === sub);
    if (hit) {
      return {
        command: 'combat-action',
        args: { sub: String(hit.sub), arg: hit.arg ?? null },
        sub: String(hit.sub),
        clock,
        phase,
        waitKind: null,
        readySubs: ready.map((a) => String(a.sub)),
      };
    }
  }
  // 主动等待 = 当前有可出招式，但打法仍选择等待；其余为角色无法出招的强制等待。
  let waitKind: WaitKind;
  if (ready.length > 0) waitKind = 'active';
  else if (phase === 'cast' || (c.playerNextAt ?? 0) > clock) waitKind = 'recovering';
  else if (
    phase === 'enemy' ||
    phase === 'settle' ||
    (c.foeNextAt ?? Number.POSITIVE_INFINITY) <= clock
  )
    waitKind = 'enemy';
  else waitKind = 'other';
  return {
    command: 'combat-wait',
    args: undefined,
    sub: 'wait',
    clock,
    phase,
    waitKind,
    readySubs: ready.map((a) => String(a.sub)),
  };
}

// ---------------------------------------------------------------------------
// 战斗快照 / 命令轨迹
// ---------------------------------------------------------------------------

export interface EffectSnapshot {
  type: string;
  value: number | null;
  ticksLeft: number | null;
  source: string | null;
}

export interface TickSnapshot {
  clock: number;
  phase: string;
  playerNextAt: number | null;
  foeNextAt: number | null;
  hp: number;
  mp: number;
  foeHp: number | null;
  foeMp: number | null;
  effects: { me: EffectSnapshot[]; foe: EffectSnapshot[] };
  effectTypes: { me: string[]; foe: string[] };
  defending: boolean;
  observed: boolean;
  shiLayers: number | null;
  stance: unknown;
  intentQueue: { at: number | null; type: string; name: string | null }[];
  readySubs: string[];
  attackFitsWindow: boolean | null;
  origin: CombatView['origin'] | null;
}

function effectSnap(rows: CombatEffectRow[] | undefined): EffectSnapshot[] {
  return (rows ?? []).map((e) => ({
    type: String(e.type ?? ''),
    value: typeof e.value === 'number' ? e.value : null,
    ticksLeft: typeof e.ticksLeft === 'number' ? e.ticksLeft : null,
    source: typeof e.source === 'string' ? e.source : null,
  }));
}

export function snapshotOf(state: GameState): TickSnapshot {
  const c = combatOf(state) ?? {};
  const me = effectSnap(c.effects?.me);
  const foe = effectSnap(c.effects?.foe);
  const ready = (c.actions ?? []).filter((a) => a.ready === true);
  const attack = (c.actions ?? []).find((a) => a.sub === 'attack');
  return {
    clock: c.clock ?? 0,
    phase: String(c.phase ?? ''),
    playerNextAt: typeof c.playerNextAt === 'number' ? c.playerNextAt : null,
    foeNextAt: typeof c.foeNextAt === 'number' ? c.foeNextAt : null,
    hp: viewNum(state, 'hp'),
    mp: viewNum(state, 'mp'),
    foeHp: typeof c.foe?.hp === 'number' ? c.foe.hp : null,
    foeMp: typeof c.foe?.mp === 'number' ? c.foe.mp : null,
    effects: { me, foe },
    effectTypes: { me: me.map((e) => e.type), foe: foe.map((e) => e.type) },
    defending: me.some((e) => e.type === 'defending'),
    observed: me.some((e) => e.type === 'observed'),
    shiLayers: typeof c.shiLayers === 'number' ? c.shiLayers : null,
    stance: c.stance ?? null,
    intentQueue: (c.intentQueue ?? []).map((i) => ({
      at: typeof i.at === 'number' ? i.at : null,
      type: String(i.type ?? ''),
      name: typeof i.name === 'string' ? i.name : null,
    })),
    readySubs: ready.map((a) => String(a.sub)),
    attackFitsWindow: typeof attack?.fitsWindow === 'boolean' ? attack.fitsWindow : null,
    origin: c.origin ?? null,
  };
}

export interface CommandTrace {
  index: number;
  clockBefore: number;
  phaseBefore: string;
  command: 'combat-action' | 'combat-wait';
  sub: string;
  arg: unknown;
  waitKind: WaitKind | null;
  readySubsBefore: string[];
  clockAfter: number;
  phaseAfter: string;
  hpAfter: number;
  foeHpAfter: number | null;
  logs: string[];
}

export interface WaitCounts {
  total: number;
  recovering: number;
  enemy: number;
  active: number;
  other: number;
}

export interface PlayResult {
  state: GameState;
  commands: number;
  waits: WaitCounts;
  trace: CommandTrace[];
  stopReason: 'left-combat' | 'max-commands' | 'stopped' | 'handover';
}

export interface PlayOptions {
  maxCommands?: number;
  stopWhen?: (state: GameState) => boolean;
  keepTrace?: boolean;
  /**
   * 传了就在内核策略给出「停手交还」时停下（stopReason = 'handover'）。
   * 停手 = 胜负未分、待玩家决定，不是战败；是否停手只由 core `combatPolicyHandover` 判定。
   */
  stopOnHandover?: CombatPolicyId;
}

export function playCombat(
  state: GameState,
  policy: ReplayPolicy = 'attack-first',
  opts: PlayOptions = {},
): PlayResult {
  let s = state;
  let commands = 0;
  const max = opts.maxCommands ?? 120;
  const waits: WaitCounts = { total: 0, recovering: 0, enemy: 0, active: 0, other: 0 };
  const trace: CommandTrace[] = [];
  let stopReason: PlayResult['stopReason'] = 'max-commands';
  while (combatOf(s) && s.meta.phase === 'combat') {
    if (
      opts.stopOnHandover &&
      combatPolicyHandover(combatPolicyView(s, CONTENT, { policy: opts.stopOnHandover }))
    ) {
      stopReason = 'handover';
      break;
    }
    if (opts.stopWhen?.(s)) {
      stopReason = 'stopped';
      break;
    }
    if (commands >= max) {
      stopReason = 'max-commands';
      break;
    }
    const d = decideCombat(s, policy);
    const before = snapshotOf(s);
    const out = exec(s, d.command, d.args);
    commands += 1;
    if (d.waitKind) {
      waits[d.waitKind] += 1;
      waits.total += 1;
    }
    if (opts.keepTrace !== false) {
      const afterC = combatOf(out.state);
      trace.push({
        index: commands,
        clockBefore: before.clock,
        phaseBefore: before.phase,
        command: d.command,
        sub: d.sub,
        arg: d.args?.arg ?? null,
        waitKind: d.waitKind,
        readySubsBefore: before.readySubs,
        clockAfter: afterC?.clock ?? -1,
        phaseAfter: String(afterC?.phase ?? out.state.meta.phase),
        hpAfter: viewNum(out.state, 'hp'),
        foeHpAfter: typeof afterC?.foe?.hp === 'number' ? afterC.foe.hp : null,
        logs: logsOf(out.events),
      });
    }
    s = out.state;
  }
  if (stopReason === 'max-commands' && (s.meta.phase !== 'combat' || !combatOf(s))) {
    stopReason = 'left-combat';
  }
  return { state: s, commands, waits, trace, stopReason };
}

// ---------------------------------------------------------------------------
// B0 基线：12 个仙道种子 × 普攻优先
// ---------------------------------------------------------------------------

export function baselineSeeds(count = 12): string[] {
  return Array.from({ length: count }, (_, i) => `yaolu-${String(i + 1).padStart(2, '0')}`);
}

export interface ClassifyOutcomeOptions {
  /**
   * 这局是在某套策略「停手交还」时停下的：只有仍在我方战斗态、且该策略此刻
   * 确实给出交还决策，才归为 'handover'（未分胜负、待玩家接管），不是战败。
   */
  handoverPolicy?: CombatPolicyId;
}

export function classifyOutcome(state: GameState): BaselineOutcome;
export function classifyOutcome(
  state: GameState,
  opts: ClassifyOutcomeOptions,
): BaselineOutcome | 'handover';
export function classifyOutcome(
  state: GameState,
  opts: ClassifyOutcomeOptions = {},
): BaselineOutcome | 'handover' {
  const phase = String(state.meta.phase ?? '');
  const ch = chainOf(state);
  const activeYaolu = ch?.active === true && ch.id === YAOLU_ID;
  const hp = viewNum(state, 'hp');
  if (phase === 'combat') {
    if (opts.handoverPolicy) {
      const view = combatPolicyView(state, CONTENT, { policy: opts.handoverPolicy });
      if (combatPolicyHandover(view)) return 'handover';
    }
    return 'in-combat';
  }
  if (activeYaolu && ch.step === 4) return 'act4';
  if (phase === 'dying') return 'dying';
  if (activeYaolu && ch.step === 3) return 'still-act3';
  if (!ch?.active && hp <= 1) return 'broken-injury';
  if (!ch?.active) return 'broken-other';
  return 'other';
}

export interface BaselineRun {
  seed: string;
  cultivation: 'xian';
  policy: ReplayPolicy;
  commands: number;
  waits: number;
  waitsRecovering: number;
  waitsEnemy: number;
  waitsActive: number;
  waitsOther: number;
  outcome: BaselineOutcome;
  hp: number;
  phase: string;
  turn: number;
  xun: number;
  chain: { id: string; active: boolean; done: boolean; step: number };
  stateHash: string;
}

export interface BaselineSummary {
  seeds: number;
  commands: number;
  waits: number;
  waitsRecovering: number;
  waitsEnemy: number;
  waitsActive: number;
  waitsOther: number;
  entersAct4: number;
  stillInAct3: number;
  brokenInjury: number;
  brokenOther: number;
  dying: number;
  inCombat: number;
  other: number;
  setupCommands: number;
}

export interface BaselineReport {
  schema: 'wendao.story-baseline.v1';
  /** 复跑口径：策略重算，不是命令流回放。 */
  method: typeof REPLAY_METHOD.id;
  policy: ReplayPolicy;
  seeds: string[];
  setupCommandsPerRun: number;
  summary: BaselineSummary;
  runs: BaselineRun[];
}

export function runBaseline(
  opts: { seeds?: number | string[]; policy?: ReplayPolicy } = {},
): BaselineReport {
  const policy = opts.policy ?? 'attack-first';
  const seeds = Array.isArray(opts.seeds)
    ? opts.seeds
    : baselineSeeds(typeof opts.seeds === 'number' ? opts.seeds : 12);
  const runs: BaselineRun[] = [];
  const summary: BaselineSummary = {
    seeds: 0,
    commands: 0,
    waits: 0,
    waitsRecovering: 0,
    waitsEnemy: 0,
    waitsActive: 0,
    waitsOther: 0,
    entersAct4: 0,
    stillInAct3: 0,
    brokenInjury: 0,
    brokenOther: 0,
    dying: 0,
    inCombat: 0,
    other: 0,
    setupCommands: SETUP_COMMANDS_PER_RUN,
  };
  for (const seed of seeds) {
    const start = enterYaolu(newGame(seed, 'xian'));
    const res = playCombat(start, policy, { keepTrace: false });
    const s = res.state;
    const outcome = classifyOutcome(s);
    const ch = chainSummary(s);
    const run: BaselineRun = {
      seed,
      cultivation: 'xian',
      policy,
      commands: res.commands,
      waits: res.waits.total,
      waitsRecovering: res.waits.recovering,
      waitsEnemy: res.waits.enemy,
      waitsActive: res.waits.active,
      waitsOther: res.waits.other,
      outcome,
      hp: viewNum(s, 'hp'),
      phase: String(s.meta.phase ?? ''),
      turn: Number(s.meta.turn ?? 0),
      xun: Number(s.meta.xun ?? 0),
      chain: { id: ch.id, active: ch.active, done: ch.done, step: ch.step },
      stateHash: hashState(s),
    };
    runs.push(run);
    summary.seeds += 1;
    summary.commands += run.commands;
    summary.waits += run.waits;
    summary.waitsRecovering += run.waitsRecovering;
    summary.waitsEnemy += run.waitsEnemy;
    summary.waitsActive += run.waitsActive;
    summary.waitsOther += run.waitsOther;
    if (outcome === 'act4') summary.entersAct4 += 1;
    else if (outcome === 'still-act3') summary.stillInAct3 += 1;
    else if (outcome === 'broken-injury') summary.brokenInjury += 1;
    else if (outcome === 'broken-other') summary.brokenOther += 1;
    else if (outcome === 'dying') summary.dying += 1;
    else if (outcome === 'in-combat') summary.inCombat += 1;
    else summary.other += 1;
  }
  return {
    schema: 'wendao.story-baseline.v1',
    method: REPLAY_METHOD.id,
    policy,
    seeds,
    setupCommandsPerRun: SETUP_COMMANDS_PER_RUN,
    summary,
    runs,
  };
}

// ---------------------------------------------------------------------------
// 基线快照对照
// ---------------------------------------------------------------------------

type NumericSummaryKey = {
  [K in keyof BaselineSummary]: BaselineSummary[K] extends number ? K : never;
}[keyof BaselineSummary];

const RUN_COMPARE_KEYS = [
  'commands',
  'waits',
  'waitsRecovering',
  'waitsEnemy',
  'waitsActive',
  'waitsOther',
  'outcome',
  'hp',
  'phase',
  'turn',
  'xun',
  'chain',
  'stateHash',
] as const;

export interface SnapshotDelta {
  previous: number;
  current: number;
  delta: number;
}

export interface RunDelta {
  seed: string;
  changes: Record<string, { previous: unknown; current: unknown }>;
}

export interface SnapshotComparison {
  found: boolean;
  identical: boolean;
  summaryDelta: Partial<Record<NumericSummaryKey, SnapshotDelta>>;
  changedRuns: RunDelta[];
  missingInCurrent: string[];
  newInCurrent: string[];
}

export function compareBaselineSnapshots(
  previous: BaselineReport | null | undefined,
  current: BaselineReport,
): SnapshotComparison {
  if (!previous) {
    return {
      found: false,
      identical: false,
      summaryDelta: {},
      changedRuns: [],
      missingInCurrent: [],
      newInCurrent: current.runs.map((r) => r.seed),
    };
  }
  const summaryDelta: Partial<Record<NumericSummaryKey, SnapshotDelta>> = {};
  for (const key of Object.keys(current.summary) as NumericSummaryKey[]) {
    const cur = current.summary[key];
    const prev = previous.summary[key];
    if (typeof cur === 'number' && typeof prev === 'number' && cur !== prev) {
      summaryDelta[key] = { previous: prev, current: cur, delta: cur - prev };
    }
  }
  const prevBySeed = new Map(previous.runs.map((r) => [r.seed, r]));
  const curBySeed = new Map(current.runs.map((r) => [r.seed, r]));
  const changedRuns: RunDelta[] = [];
  for (const cur of current.runs) {
    const prevRun = prevBySeed.get(cur.seed);
    if (!prevRun) continue;
    const changes: RunDelta['changes'] = {};
    for (const key of RUN_COMPARE_KEYS) {
      const prevVal = JSON.stringify(prevRun[key]);
      const curVal = JSON.stringify(cur[key]);
      if (prevVal !== curVal) changes[key] = { previous: prevRun[key], current: cur[key] };
    }
    if (Object.keys(changes).length) changedRuns.push({ seed: cur.seed, changes });
  }
  const missingInCurrent = previous.runs.filter((r) => !curBySeed.has(r.seed)).map((r) => r.seed);
  const newInCurrent = current.runs.filter((r) => !prevBySeed.has(r.seed)).map((r) => r.seed);
  return {
    found: true,
    identical:
      Object.keys(summaryDelta).length === 0 &&
      changedRuns.length === 0 &&
      missingInCurrent.length === 0 &&
      newInCurrent.length === 0 &&
      previous.policy === current.policy,
    summaryDelta,
    changedRuns,
    missingInCurrent,
    newInCurrent,
  };
}

// ---------------------------------------------------------------------------
// 关键战例：第 10 拍分岔（a 普攻 / b 防御 + 第 12 拍主动等待）
// ---------------------------------------------------------------------------

export interface KeyBattleReport {
  seed: string;
  policy: ReplayPolicy;
  reachedTick10: boolean;
  afterDefendAt10: TickSnapshot | null;
  at10: TickSnapshot | null;
  attackAt8: TickSnapshot | null;
  pre: CommandTrace[];
  pathA: { reachedTick14: boolean; at14: TickSnapshot; trace: CommandTrace[] };
  pathB: { reachedTick14: boolean; at14: TickSnapshot; trace: CommandTrace[] };
  activeWaitAt12: { clock: number; phase: string; readySubs: string[]; wasActive: boolean } | null;
  comparison: {
    hpGainB: number;
    foeHpGainB: number;
    observedOnlyInB: boolean;
    guardClearedAt10: boolean;
    guardPresentAfterDefend: boolean;
    pathsDiffer: boolean;
  };
}

function traceStep(
  index: number,
  stateBefore: GameState,
  command: 'combat-action' | 'combat-wait',
  args: { sub: string; arg: unknown } | undefined,
  waitKind: WaitKind | null,
  stateAfter: GameState,
  logs: string[],
): CommandTrace {
  const b = snapshotOf(stateBefore);
  const c = combatOf(stateAfter);
  return {
    index,
    clockBefore: b.clock,
    phaseBefore: b.phase,
    command,
    sub: args?.sub ?? 'wait',
    arg: args?.arg ?? null,
    waitKind,
    readySubsBefore: b.readySubs,
    clockAfter: c?.clock ?? -1,
    phaseAfter: String(c?.phase ?? stateAfter.meta.phase),
    hpAfter: viewNum(stateAfter, 'hp'),
    foeHpAfter: typeof c?.foe?.hp === 'number' ? c.foe.hp : null,
    logs,
  };
}

function finishAt14(
  state: GameState,
  trace: CommandTrace[],
): { reachedTick14: boolean; at14: TickSnapshot; trace: CommandTrace[] } {
  const c = combatOf(state);
  const at14 = snapshotOf(state);
  return {
    reachedTick14:
      !!c && at14.clock === 14 && at14.phase === 'player' && state.meta.phase === 'combat',
    at14,
    trace,
  };
}

export function runKeyBattle(seed = 'yaolu-01'): KeyBattleReport {
  const start = enterYaolu(newGame(seed, 'xian'));
  let s = start;
  const pre: CommandTrace[] = [];
  let tick = 0;
  let afterDefendAt10: TickSnapshot | null = null;
  let attackAt8: TickSnapshot | null = null;
  // 第 0、4 拍普攻，第 8 拍防御，第 10 拍敌方蓄势后等待到可行动；全部由 attack-first 策略自行选择。
  while (tick < 16) {
    const c = combatOf(s);
    if (!c || s.meta.phase !== 'combat') break;
    if ((c.clock ?? 0) >= 10 && c.phase === 'player') break;
    if ((c.clock ?? 0) === 8 && c.phase === 'player') attackAt8 = snapshotOf(s);
    const d = decideCombat(s, 'attack-first');
    const out = exec(s, d.command, d.args);
    tick += 1;
    pre.push(traceStep(tick, s, d.command, d.args, d.waitKind, out.state, logsOf(out.events)));
    s = out.state;
    const nc = combatOf(s);
    if (d.sub === 'defend' && (nc?.clock ?? -1) === 10) afterDefendAt10 = snapshotOf(s);
  }
  const reachedTick10 = (() => {
    const c = combatOf(s);
    return !!c && c.clock === 10 && c.phase === 'player';
  })();
  const at10 = reachedTick10 ? snapshotOf(s) : null;

  // 路径 a：第 10 拍普攻，之后按同一策略（恢复中强制等待）到第 14 拍。
  let a = s;
  const traceA: CommandTrace[] = [];
  let idxA = 0;
  {
    const c0 = combatOf(a);
    const attack = (c0?.actions ?? []).find((x) => x.sub === 'attack');
    if (c0 && c0.clock === 10 && c0.phase === 'player' && attack) {
      const args = { sub: 'attack', arg: attack.arg ?? null };
      const out = exec(a, 'combat-action', args);
      traceA.push(traceStep(++idxA, a, 'combat-action', args, null, out.state, logsOf(out.events)));
      a = out.state;
      const rest = playCombat(a, 'attack-first', {
        maxCommands: 8,
        stopWhen: (st) => {
          const c = combatOf(st);
          return !!c && (c.clock ?? 0) >= 14 && c.phase === 'player';
        },
      });
      traceA.push(...rest.trace.map((t) => ({ ...t, index: idxA + t.index })));
      idxA += rest.commands;
      a = rest.state;
    }
  }
  const pathA = finishAt14(a, traceA);

  // 路径 b：第 10 拍防御 → 第 12 拍主动等待 → 第 14 拍。
  let b = s;
  const traceB: CommandTrace[] = [];
  let idxB = 0;
  let activeWaitAt12: KeyBattleReport['activeWaitAt12'] = null;
  {
    const c0 = combatOf(b);
    const defend = (c0?.actions ?? []).find((x) => x.sub === 'defend');
    if (c0 && c0.clock === 10 && c0.phase === 'player' && defend) {
      const args = { sub: 'defend', arg: defend.arg ?? null };
      const out = exec(b, 'combat-action', args);
      traceB.push(traceStep(++idxB, b, 'combat-action', args, null, out.state, logsOf(out.events)));
      b = out.state;
      const c1 = combatOf(b);
      if (c1 && c1.clock === 12 && c1.phase === 'player') {
        const before = snapshotOf(b);
        // 策略在可行动且防御可用时仍主动选择等待（不自动出手）。
        const outWait = exec(b, 'combat-wait', undefined);
        const waitKind: WaitKind = before.readySubs.length > 0 ? 'active' : 'other';
        activeWaitAt12 = {
          clock: before.clock,
          phase: before.phase,
          readySubs: before.readySubs,
          wasActive: waitKind === 'active',
        };
        traceB.push(
          traceStep(
            ++idxB,
            b,
            'combat-wait',
            undefined,
            waitKind,
            outWait.state,
            logsOf(outWait.events),
          ),
        );
        b = outWait.state;
      }
    }
  }
  const pathB = finishAt14(b, traceB);

  const a14 = pathA.at14;
  const b14 = pathB.at14;
  return {
    seed,
    policy: 'attack-first',
    reachedTick10,
    afterDefendAt10,
    at10,
    attackAt8,
    pre,
    pathA,
    pathB,
    activeWaitAt12,
    comparison: {
      hpGainB: b14.hp - a14.hp,
      foeHpGainB: (b14.foeHp ?? 0) - (a14.foeHp ?? 0),
      observedOnlyInB: b14.observed && !a14.observed,
      guardClearedAt10: !!afterDefendAt10?.defending && at10 !== null && !at10.defending,
      guardPresentAfterDefend: !!afterDefendAt10?.defending,
      pathsDiffer: a14.hp !== b14.hp || a14.foeHp !== b14.foeHp || a14.observed !== b14.observed,
    },
  };
}

// ---------------------------------------------------------------------------
// B0：三路线目标 / 自然首篇 / 行事页排序 / 推进与放弃 / 两种收束
// ---------------------------------------------------------------------------

function gateCtx(state: GameState): CmdCtx {
  return {
    s: state,
    c: CONTENT,
    rng: { next: () => 0.5 },
    emit: () => {},
    now: () => 0,
  } as unknown as CmdCtx;
}

function readActionsTabOrder() {
  const source = 'apps/web/src/views/play/ActionsTab.vue';
  const text = readFileSync(path.join(REPO_ROOT, source), 'utf8');
  const tplStart = text.indexOf('<template>');
  const body = tplStart >= 0 ? text.slice(tplStart) : text;
  const lineOffset = tplStart >= 0 ? text.slice(0, tplStart).split('\n').length - 1 : 0;
  const lineAt = (idx: number) => lineOffset + body.slice(0, idx).split('\n').length;
  const cultivate = /<CultivateCard\b/.exec(body);
  const chain = /<EventChainCard\b/.exec(body);
  return {
    source,
    found: !!cultivate && !!chain,
    cultivateCardLine: cultivate ? lineAt(cultivate.index) : null,
    eventChainCardLine: chain ? lineAt(chain.index) : null,
    cultivateBeforeChain: !!cultivate && !!chain ? cultivate.index < chain.index : null,
  };
}

function chainStage(label: string, state: GameState) {
  const goal = deriveGoal(state, CONTENT);
  const ch = chainSummary(state);
  return {
    label,
    goal: { text: goal.text, cta: goal.cta },
    chain: ch,
    stones: viewNum(state, 'stones'),
    turn: Number(state.meta.turn ?? 0),
    xun: Number(state.meta.xun ?? 0),
  };
}

function endingSnapshot(state: GameState) {
  const ch = chainSummary(state);
  const done = flagsOf(state).eventChainDone;
  return {
    stones: viewNum(state, 'stones'),
    merit: viewNum(state, 'merit'),
    karma: viewNum(state, 'karma'),
    turn: Number(state.meta.turn ?? 0),
    xun: Number(state.meta.xun ?? 0),
    goal: deriveGoal(state, CONTENT).text,
    chain: ch,
    done: Array.isArray(done) ? done.map(String) : [],
    eventChainPresent: flagsOf(state).eventChain !== undefined,
  };
}

export function runB0(opts: { seed?: string; winnerSeed?: string } = {}) {
  const seed = opts.seed ?? 'yaolu-01';

  const routes = (['xian', 'shen', 'both'] as ReplayCultivation[]).map((cultivation) => {
    const state = newGame(seed, cultivation);
    const goal = deriveGoal(state, CONTENT);
    const overview = deriveGoalOverview(state, CONTENT);
    const ctx = gateCtx(state);
    const gate = breakGate(ctx);
    const shenRows = shenBreakGateRows(ctx);
    const cv = (state.domains.cultivate ?? {}) as Record<string, unknown>;
    return {
      cultivation,
      creationCultivation: cv.cultivation,
      stats: {
        xRealm: cv.xRealm ?? null,
        xiuwei: cv.xiuwei ?? null,
        pillar: cv.pillar ?? null,
        xianghuo: cv.xianghuo ?? null,
      },
      goal: { text: goal.text, cta: goal.cta },
      overview: { primaryText: overview.primary.text, urgent: overview.urgent },
      breakGate: {
        ok: gate.ok,
        blocked: gate.blocked.map((r) => r.id),
        rows: gate.rows.map((r) => ({ id: r.id, label: r.label, ok: r.ok, text: r.text })),
      },
      shenGateRows: shenRows.map((r) => ({ id: r.id, label: r.label, ok: r.ok, text: r.text })),
      breakReady: {
        any: breakReady(ctx),
        xian: breakReady(ctx, undefined, 'xian'),
        shen: breakReady(ctx, undefined, 'shen'),
      },
      naturalChain: chainSummary(state),
      stones: viewNum(state, 'stones'),
    };
  });

  const fresh = newGame(seed, 'xian');
  const naturalFirstChain = chainSummary(fresh);
  const staticOrder = readActionsTabOrder();

  // 接取（不扣灵石）→ 首次推进（首幕垫付/扣 20 灵石）→ 再次推进（不再扣）：目标是否随在途事件链变化。
  let chainState = fresh;
  const chainProgress = [chainStage('new-game', chainState)];
  for (const args of [['start', YAOLU_ID], ['advance'], ['advance']]) {
    chainState = exec(chainState, 'world-action', { name: 'do_chain', args }).state;
    chainProgress.push(
      chainStage(args[0] === 'start' ? 'started' : `advanced-${chainProgress.length}`, chainState),
    );
  }

  // 放弃损失：接取不扣，首次 advance 已垫付 20 灵石，放弃不退。
  let abandonState = exec(fresh, 'world-action', {
    name: 'do_chain',
    args: ['start', YAOLU_ID],
  }).state;
  abandonState = exec(abandonState, 'world-action', { name: 'do_chain', args: ['advance'] }).state;
  const beforeAbandon = chainStage('before-abandon', abandonState);
  const afterAbandonState = exec(abandonState, 'world-action', {
    name: 'do_chain',
    args: ['abandon'],
  }).state;
  const afterAbandon = chainStage('after-abandon', afterAbandonState);
  const initialStones = viewNum(fresh, 'stones');
  const abandonLoss = {
    before: beforeAbandon,
    after: afterAbandon,
    initialStones,
    spentStones: initialStones - afterAbandon.stones,
    refunded: afterAbandon.stones > beforeAbandon.stones,
    chainCleared: !afterAbandon.chain.active,
  };

  // 两种收束：从固定种子打出一个胜局（不依赖真实浏览器或存档）。
  let winnerSeed = opts.winnerSeed;
  if (!winnerSeed) {
    winnerSeed = runBaseline().runs.find((r) => r.outcome === 'act4')?.seed;
  }
  let endings: Record<string, unknown> | null = null;
  if (winnerSeed) {
    const played = playCombat(enterYaolu(newGame(winnerSeed, 'xian')), 'attack-first', {
      keepTrace: false,
    });
    if (classifyOutcome(played.state) === 'act4') {
      endings = {};
      for (const choice of ['deliver', 'keep']) {
        const before = endingSnapshot(played.state);
        const out = exec(played.state, 'world-action', {
          name: 'do_chain',
          args: ['choose', choice],
        });
        endings[choice] = {
          choice,
          before,
          after: { ...endingSnapshot(out.state), logs: logsOf(out.events) },
        };
      }
    }
  }

  return {
    schema: 'wendao.story-b0.v1',
    seed,
    routes,
    naturalFirstChain,
    staticOrder,
    chainProgress,
    abandonLoss,
    endings: { winnerSeed: winnerSeed ?? null, branches: endings },
  };
}

// ---------------------------------------------------------------------------
// 模式能力探测：auto policy / journey query（未实现时只报告“未实现”，不报错）
// ---------------------------------------------------------------------------

interface AutoPolicyBehaviorProbe {
  probeState: 'combat' | 'non-combat';
  exportedPolicies: string[];
  active: boolean | null;
  pace: string | null;
  decisionKind: string | null;
  legalActionCount: number | null;
  waitAuto: boolean | null;
  error?: string;
}

interface AutoProbe {
  implemented: boolean;
  symbols: string[];
  commandNames: string[];
  combatStateFields: string[];
  /** 仅当 core 导出 combatPolicyView 时做一次只读调用；未导出为 null。 */
  behavior: AutoPolicyBehaviorProbe | null;
  note: string;
}

interface JourneyProbe {
  implemented: boolean;
  symbols: string[];
  chainViewExtraFields: string[];
  goalMentionsChain: boolean;
  note: string;
}

const CHAIN_VIEW_BASELINE_KEYS = [
  'id',
  'title',
  'intro',
  'doneText',
  'active',
  'done',
  'step',
  'stepsTotal',
  'stepRow',
  'startedAt',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function detectFeatures(seed = 'yaolu-01') {
  const exportKeys = Object.keys(core);
  const coreExports = core as unknown as Record<string, unknown>;
  // 同时识别 auto 前缀命名与 combat policy 家族命名（如 COMBAT_POLICIES / combatPolicyView）。
  const autoSymbols = exportKeys.filter(
    (k) =>
      /auto.*(policy|combat|battle|turn|action|resolve|plan)|(combat|battle).*auto|chooseAuto|planAuto|autoPolicy|combat.*polic|polic.*combat/i.test(
        k,
      ) ||
      [
        'COMBAT_POLICIES',
        'combatPolicyView',
        'combatSemiKeyMoments',
        'describeCombatDecision',
      ].includes(k),
  );
  const commandNames = (
    Array.isArray(core.COMMAND_NAMES) ? (core.COMMAND_NAMES as string[]) : []
  ).filter((k) => /auto|policy|journey/i.test(k));

  const state = newGame(seed, 'xian');
  let combatStateFields: string[] = [];
  const inCombat = enterYaolu(state);
  const c = combatOf(inCombat);
  if (c) combatStateFields = Object.keys(c).filter((k) => /auto|policy/i.test(k));

  // 行为探测：只读调用 combatPolicyView（真实战斗态，不消耗随机、不写存档）。
  // 未导出该函数时保持 null，不因实现线尚未合并而报错。
  let behavior: AutoPolicyBehaviorProbe | null = null;
  const policyViewFn = coreExports.combatPolicyView;
  if (typeof policyViewFn === 'function') {
    const exportedPolicies = isRecord(coreExports.COMBAT_POLICIES)
      ? Object.keys(coreExports.COMBAT_POLICIES)
      : [];
    try {
      const rawView = (policyViewFn as (s: GameState, content: unknown, opts?: unknown) => unknown)(
        inCombat,
        CONTENT,
        { policy: 'steady' },
      );
      const view = isRecord(rawView) ? rawView : {};
      const decision = isRecord(view.decision) ? view.decision : {};
      const wait = isRecord(view.wait) ? view.wait : {};
      behavior = {
        probeState: c ? 'combat' : 'non-combat',
        exportedPolicies,
        active: typeof view.active === 'boolean' ? view.active : null,
        pace: typeof view.pace === 'string' ? view.pace : null,
        decisionKind: typeof decision.kind === 'string' ? decision.kind : null,
        legalActionCount: Array.isArray(view.legalActionIds) ? view.legalActionIds.length : null,
        waitAuto: typeof wait.auto === 'boolean' ? wait.auto : null,
      };
    } catch (err) {
      behavior = {
        probeState: c ? 'combat' : 'non-combat',
        exportedPolicies,
        active: null,
        pace: null,
        decisionKind: null,
        legalActionCount: null,
        waitAuto: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const autoImplemented =
    autoSymbols.length > 0 ||
    commandNames.length > 0 ||
    combatStateFields.length > 0 ||
    behavior !== null;
  const behaviorSummary = behavior
    ? `；只读行为探测 combatPolicyView(steady)：active=${behavior.active} pace=${behavior.pace} decision=${behavior.decisionKind}${behavior.error ? ` error=${behavior.error}` : ''}`
    : '';
  const autoPolicy: AutoProbe = {
    implemented: autoImplemented,
    symbols: autoSymbols,
    commandNames,
    combatStateFields,
    behavior,
    note: autoImplemented
      ? `检测到斗法策略相关导出/命令/状态字段${behaviorSummary}。core 已提供只读策略视图与决策；前端自动调度是否接线需结合源码/B9 复核。本工具的无头基线仍按脚本内置 attack-first / defend-first 策略重算，不调用该 API。`
      : '未发现 auto policy / 斗法策略相关导出、命令名或战斗状态字段：当前版本尚未实现自动战斗策略。',
  };

  const journeySymbols = exportKeys.filter((k) =>
    /journey|travelGuide|storyGuide|guideChain|recommend(ed)?(Chain|Journey|Story)|chainRecommend|eventChain(Order|Query|Recommend|List|Guide)|recommendedEventChain|featuredEventChain|story(Order|Query|Recommend)/i.test(
      k,
    ),
  );

  let chainViewExtraFields: string[] = [];
  const freshChain = chainOf(state);
  if (freshChain) {
    chainViewExtraFields = Object.keys(freshChain).filter(
      (k) => !CHAIN_VIEW_BASELINE_KEYS.includes(k),
    );
  }

  // 有在途事件链时，主目标是否已跟随事件链（文本含链名，或 CTA 指向 chain/story）。
  let goalMentionsChain = false;
  let goalAtChainStep: { text: string; ctaPreview: string } | null = null;
  let activeChainTitle = '';
  {
    let s = state;
    for (const args of [['start', YAOLU_ID], ['advance']]) {
      s = exec(s, 'world-action', { name: 'do_chain', args }).state;
    }
    const goal = deriveGoal(s, CONTENT);
    const ch = chainOf(s);
    activeChainTitle = ch?.title ?? '';
    goalAtChainStep = { text: goal.text, ctaPreview: JSON.stringify(goal.cta) };
    goalMentionsChain =
      (!!activeChainTitle && goal.text.includes(activeChainTitle)) ||
      /chain|story|journey/i.test(JSON.stringify(goal.cta));
  }

  const journeyQuery: JourneyProbe = {
    implemented: journeySymbols.length > 0 || chainViewExtraFields.length > 0 || goalMentionsChain,
    symbols: journeySymbols,
    chainViewExtraFields,
    goalMentionsChain,
    note:
      journeySymbols.length || chainViewExtraFields.length || goalMentionsChain
        ? '检测到 journey 查询或目标跟随事件链：主目标已随故事引导线阶段变化（药路在途时见 goalAtYaoluStep2）；eventChainView 未增字段，行程卡/排序是否接线需结合源码与 B9 复核。'
        : `未发现 journey/事件链查询相关导出；eventChainView 无新增字段；药路第 2 幕主目标仍为「${goalAtChainStep?.text ?? ''}」：尚未实现。`,
  };

  return {
    autoPolicy,
    journeyQuery,
    context: {
      activeYaoluTitle: activeChainTitle,
      goalAtYaoluStep2: goalAtChainStep,
      naturalChain: chainSummary(state),
    },
    note: '探测只报告能力是否存在及只读调用结果；未实现不视为错误。',
  };
}
