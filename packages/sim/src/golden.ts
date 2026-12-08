import { CONTENT, CONTENT_DIGEST, CONTENT_VERSION } from '@wendao/content';
import {
  apply,
  cmdAnswerHeartDemon,
  cmdBreakShenPillar,
  cmdBreakShenPosition,
  cmdBreakXian,
  cmdCombatAction,
  cmdCombatPill,
  cmdCombatPrepare,
  cmdCombatWait,
  cmdCompleteAfterBreak,
  cmdContinueAfterBreak,
  cmdCultivate,
  cmdCultivateTo,
  cmdEstablishJindan,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdStartCombat,
  cmdTransformDaotai,
  cmdWorldAction,
  WORLD_ACTIONS,
  DOMAIN_KEYS,
  CULTIVATE_DEFAULTS,
  CULTIVATE_KEYS,
  hashState,
  hashString,
  migrateState,
  requireCombat,
  stableStringify,
  toLegacyView,
  type ApplyResult,
  type CombatActionArgs,
  type Command,
  type GameState,
  type StartCombatArgs,
} from '@wendao/core';
import {
  createLegacySession,
  expandLegacyScript,
  runLegacyFixture,
  type LegacyCommand,
  type LegacyFixture,
  type LegacyFrame,
} from './legacy.ts';

export interface GoldenFrame {
  step: number;
  cmd: string;
  args: unknown[];
  stateHash: string;
  rngState: number;
  logTail: string[];
}

export interface GoldenFile {
  fixture: string;
  seed: number;
  comparison?: 'legacy' | 'new';
  frames: GoldenFrame[];
}

export interface GoldenRun {
  frames: GoldenFrame[];
  states: Record<string, unknown>[];
}

export interface FieldDiff {
  path: string;
  expected: unknown;
  actual: unknown;
}

export interface GoldenMismatch {
  step: number;
  cmd: string;
  expectedHash: string;
  actualHash: string;
  expectedStateHash?: string;
  actualStateHash?: string;
  diffs: FieldDiff[];
  expectedLogTail: string[];
  actualLogTail: string[];
}

const PLAN_B_STATE_KEYS = new Set([
  'titles',
  'daotrace',
  'codex',
  'spirits',
  // v5 内部标记：只区分新旧命令链，不参与玩法；旧引擎帧没有它，进 canonical 会全量假漂移。
  'legacyCreate',
]);

const SHARED_KEYS = [
  ...new Set([
    'dao',
    'dao',
    'hp',
    'hpMax',
    'mp',
    'mpMax',
    'stones',
    'bag',
    'bagMat',
    'arts',
    'disks',
    'equipped',
    'craftedQ',
    'stats',
    'lingqi',
    'followers',
    'piety',
    'arrears',
    'templeBroken',
    'karma',
    'merit',
    'fame',
    'tally',
    'flags',
    'gfProf',
    'lastVerse',
    'lastLiturgy',
    'renGong',
    'miaoUp',
    'dArt',
    'lu',
    'fate',
    'hooks',
    'bookRead',
    'insightXp',
    'benming',
    'collapse',
    'combat',
    'pendingVengeance',
    'enemy',
    'enemyName',
    ...Object.values(DOMAIN_KEYS)
      .flat()
      .filter((key) => !PLAN_B_STATE_KEYS.has(key)),
  ]),
];

function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, compact(item)]),
    );
  }
  return value;
}

/** P2a 只比较修炼域及其直接依赖；行情/NPC/宗门等世界态留给 P2c。 */
export function canonicalLegacyState(state: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of ['seed', 'turn', 'year', 'month', 'xun', 'phase', 'started']) {
    result[key] = state[key];
  }
  for (const key of CULTIVATE_KEYS)
    result[key] = state[key] === undefined ? CULTIVATE_DEFAULTS[key] : state[key];
  for (const key of SHARED_KEYS) {
    if (key === 'cave') {
      const cave = state.cave;
      if (cave && typeof cave === 'object' && !Array.isArray(cave)) {
        const {
          grade: _grade,
          foundation: _foundation,
          plants: _plants,
          disaster: _disaster,
          disastersSurvived: _disastersSurvived,
          ...legacyCave
        } = cave as Record<string, unknown>;
        result.cave = legacyCave;
      } else result.cave = cave;
    } else result[key] = state[key];
  }
  return compact(result) as Record<string, unknown>;
}

function frameOf(
  step: number,
  command: LegacyCommand,
  state: Record<string, unknown>,
  rngState: number,
  logs: string[],
): GoldenFrame {
  const canonical = canonicalLegacyState(state);
  return {
    step,
    cmd: command.cmd,
    args: command.args ?? [],
    stateHash: hashString(stableStringify(canonical)),
    rngState,
    logTail: logs.slice(0, 8),
  };
}

function summarizeLegacy(frames: LegacyFrame[]): GoldenRun {
  return {
    frames: frames.map((frame) => ({
      step: frame.step,
      cmd: frame.cmd,
      args: frame.args,
      stateHash: hashString(stableStringify(canonicalLegacyState(frame.state))),
      rngState: frame.rngState,
      logTail: frame.logTail,
    })),
    states: frames.map((frame) => canonicalLegacyState(frame.state)),
  };
}

function commandFor(legacy: LegacyCommand): { command: Command<unknown>; args: unknown } {
  const arg = legacy.args?.[0];
  switch (legacy.cmd) {
    case 'do_cbt':
      return {
        command: cmdCombatAction as Command<unknown>,
        args: { sub: arg, arg: legacy.args?.[1] },
      };
    case 'do_cbtpre':
      return { command: cmdCombatPrepare as Command<unknown>, args: { id: String(arg ?? '') } };
    case 'do_cbtpill':
      return { command: cmdCombatPill as Command<unknown>, args: { id: String(arg ?? '') } };
    case 'cultivate':
      return { command: cmdCultivate as Command<unknown>, args: undefined };
    case 'cultivate_to':
      return { command: cmdCultivateTo as Command<unknown>, args: undefined };
    case 'do_med':
      return { command: cmdMeditate as Command<unknown>, args: { years: Number(arg) } };
    case 'do_quench':
      return { command: cmdQuench as Command<unknown>, args: undefined };
    case 'do_xbreak':
    case 'do_tribGo':
      return { command: cmdBreakXian as Command<unknown>, args: undefined };
    case 'do_hd':
      return { command: cmdAnswerHeartDemon as Command<unknown>, args: { choice: arg } };
    case 'do_afterbreak':
      return { command: cmdContinueAfterBreak as Command<unknown>, args: undefined };
    case 'do_afterbreak_done':
      return { command: cmdCompleteAfterBreak as Command<unknown>, args: { step: arg } };
    case 'do_posbreak':
      return { command: cmdBreakShenPosition as Command<unknown>, args: undefined };
    case 'do_pilbreak':
      return { command: cmdBreakShenPillar as Command<unknown>, args: { mode: arg } };
    case 'do_jindan':
      return {
        command: cmdEstablishJindan as Command<unknown>,
        args: { name: decodeURIComponent(String(arg ?? '')) },
      };
    case 'do_daotai':
      return { command: cmdTransformDaotai as Command<unknown>, args: undefined };
    case 'do_prep':
      return {
        command: cmdPrepareBreak as Command<unknown>,
        args: { kind: legacy.args?.[0], value: legacy.args?.[1] },
      };
    default: {
      if (!(WORLD_ACTIONS as readonly string[]).includes(legacy.cmd))
        throw new Error(`黄金脚本命令尚未映射：${legacy.cmd}`);
      return {
        command: cmdWorldAction as Command<unknown>,
        args: { name: legacy.cmd, args: legacy.args ?? [] },
      };
    }
  }
}

export function runNewFixture(fixture: LegacyFixture, reference?: GoldenRun): GoldenRun {
  const fullLegacyState = createLegacySession(fixture.state, {
    isolateWorld: fixture.isolateWorld,
  }).snapshot();
  let state = migrateState(fullLegacyState, {
    contentVersion: CONTENT_VERSION,
    savedAt: 0,
    from: 'legacy/bare',
    seed: String(fixture.seed),
  });
  // 旧 harness 用整数 setSeed；迁移后必须保持同一个 mulberry32 初值。
  state = {
    ...state,
    meta: { ...state.meta, seed: String(fixture.seed), rngState: fixture.seed >>> 0, rngDraws: 0 },
  };
  const logs: string[] = [];
  const frames: GoldenFrame[] = [];
  const states: Record<string, unknown>[] = [];
  const commands = expandLegacyScript(fixture.commands);
  for (let index = 0; index < commands.length; index++) {
    const legacy = commands[index];
    if (!legacy) throw new Error(`黄金脚本第 ${index + 1} 帧不存在`);
    const mapped = commandFor(legacy);
    // 单帧差分：每帧从旧引擎的帧前游标起步。旧引擎在 P2c 尚未迁移的
    // 行情/NPC 月度结算里也会掷骰；那些消耗不属于修炼域，不能污染破境结果。
    if (reference) {
      const frameRng = index === 0 ? fixture.seed >>> 0 : reference.frames[index - 1]?.rngState;
      if (frameRng !== undefined) {
        state = { ...state, meta: { ...state.meta, rngState: frameRng } };
      }
    }
    const result = apply(state, mapped.command, mapped.args, {
      content: CONTENT,
      now: () => 0,
      isolateWorld: fixture.isolateWorld !== false,
      // 黄金样本对照：内容抽取（奇遇/事件/因果钩）默认关，避免有意的抽取行为
      // 改变与冻结旧引擎的逐帧对齐。见方案 B §3.6"内容开关"。
      contentDraw: false,
    });
    state = result.state;
    for (const event of result.events) {
      if (event.type === 'log') logs.unshift(event.text);
    }
    if (logs.length > 200) logs.length = 200;
    const view = toLegacyView(state);
    // 可恢复的结果提示不属于旧引擎的即时弹窗基线。
    const gameplayView = { ...view, breakPop: null };
    frames.push(frameOf(index + 1, legacy, gameplayView, state.meta.rngState, logs));
    states.push(canonicalLegacyState(gameplayView));
  }
  return { frames, states };
}

export function runLegacyGolden(fixture: LegacyFixture): GoldenRun {
  return summarizeLegacy(runLegacyFixture(fixture).frames);
}

export function generateGoldenFile(fixtureName: string, fixture: LegacyFixture): GoldenFile {
  const run = runLegacyGolden(fixture);
  return { fixture: fixtureName, seed: fixture.seed, frames: run.frames };
}

export const TACTICAL_COMBAT_SEED = 20261133;

/** 固定旧档形状，由迁移链补全后再执行新战斗命令；不读取随机敌人或宿主时钟。 */
export const TACTICAL_COMBAT_STATE: Record<string, unknown> = {
  phase: 'play',
  started: true,
  cultivation: 'xian',
  root: 'true_',
  rootEls: ['metal', 'wood', 'water'],
  body: 'sword',
  gongfa: ['juqi'],
  daogong: 'juqi',
  ownedGongfa: ['juqi'],
  xRealm: 2,
  xStage: 1,
  xiuwei: 200,
  age: 60,
  lifeMax: 300,
  hp: 900,
  hpMax: 1000,
  mp: 500,
  mpMax: 600,
  stones: 10000,
  skillsKnown: ['liehuo', 'luoshi', 'zhenya', 'leiming'],
  skillsEquip: ['liehuo', 'luoshi', 'leiming'],
  talismans: { fuHuo: 20, fuJin: 10, fuZeng: 10, fuLei: 10, fuFu: 10 },
  bag: { pillHp: 20, pillMp: 20, huMai: 10 },
  bagMat: {},
  arts: [],
  disks: [],
  books: [],
  stats: { qualify: 12, insight: 12, sense: 12, speed: 12, heart: 12, fate: 12 },
  year: 388,
  month: 1,
  xun: 0,
  holdEvent: true,
};

export type TacticalCombatCommand =
  | { command: 'start-combat'; args: StartCombatArgs }
  | { command: 'combat-action'; args: CombatActionArgs }
  | { command: 'combat-wait'; args: null };

/**
 * 强基线脚本：首拍蓄力由雷术打断，随后覆盖位移、距离拒绝、护符/火符、
 * 灼烧跳拍、敌方蓄力释放与恢复。敌人所有身份字段均固定，避免随机姓名漂移。
 */
export const TACTICAL_COMBAT_COMMANDS = [
  {
    command: 'start-combat',
    args: {
      foe: {
        name: '固定剑修',
        rank: 13,
        power: 300,
        hp: 20000,
        hpMax: 20000,
        trait: 'normal',
        style: 'sword',
        el: 'metal',
      },
    },
  },
  { command: 'combat-action', args: { sub: 'move', arg: 'far' } },
  { command: 'combat-action', args: { sub: 'skill', arg: '落石诀' } },
  { command: 'combat-action', args: { sub: 'skill', arg: '惊雷引' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'defend' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'move', arg: 'mid' } },
  { command: 'combat-action', args: { sub: 'tal', arg: 'fuJin' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'observe' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'rest' } },
  { command: 'combat-action', args: { sub: 'tal', arg: 'fuHuo' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'attack' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'rest' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'defend' } },
  { command: 'combat-wait', args: null },
  { command: 'combat-action', args: { sub: 'rest' } },
] as const satisfies readonly TacticalCombatCommand[];

export interface TacticalCombatGoldenFrame {
  step: number;
  command: TacticalCombatCommand['command'];
  args: unknown;
  stateHash: string;
  rngState: number;
  rngDraws: number;
  logTail: string[];
  noticeTail: string[];
  clock: number;
  phase: string;
  gamePhase: string;
  playerNextAt: number;
  foeNextAt: number | null;
  round: number;
  player: { hp: number; mp: number };
  foe: { hp: number; hpMax: number };
  position: { me: string; foe: string };
  intentQueue: unknown[];
  effects: { me: unknown[]; foe: unknown[] };
}

export interface TacticalCombatGoldenFile {
  schemaVersion: 1;
  fixture: 'combat-tactical-clock';
  seed: number;
  contentVersion: string;
  contentDigest: string;
  generation: {
    command: string;
    format: string;
    script: string;
    state: string;
    now: number;
  };
  commands: readonly TacticalCombatCommand[];
  frames: TacticalCombatGoldenFrame[];
}

export interface TacticalCombatGoldenRun {
  frames: TacticalCombatGoldenFrame[];
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function applyTacticalCombatCommand(state: GameState, step: TacticalCombatCommand): ApplyResult {
  const options = { content: CONTENT, now: () => 0, isolateWorld: true };
  switch (step.command) {
    case 'start-combat':
      return apply(state, cmdStartCombat, step.args, options);
    case 'combat-action':
      return apply(state, cmdCombatAction, step.args, options);
    case 'combat-wait':
      return apply(state, cmdCombatWait, undefined, options);
  }
}

function tacticalStateHash(state: GameState): string {
  const compatible = structuredClone(state);
  compatible.meta.stateVersion = 3;
  delete compatible.domains.daotrace;
  delete compatible.domains.codex;
  delete compatible.domains.spirits;
  delete compatible.domains.cave;
  const meta = recordOf(compatible.domains.meta);
  delete meta.titles;
  return hashState(compatible);
}

function tacticalCombatFrame(
  step: number,
  command: TacticalCombatCommand,
  state: GameState,
  logs: string[],
  notices: string[],
): TacticalCombatGoldenFrame {
  const combat = requireCombat(state);
  const meta = recordOf(state.domains.meta);
  const foe = recordOf(combat.foe);
  const position = recordOf(combat.position);
  return {
    step,
    command: command.command,
    args: compact(command.args),
    // 完整状态哈希覆盖伤害、资源、行动实例、冷却、意图、效果、日志与命令副作用。
    stateHash: tacticalStateHash(state),
    rngState: state.meta.rngState,
    rngDraws: state.meta.rngDraws,
    logTail: logs.slice(0, 8),
    noticeTail: notices,
    clock: Number(combat.clock ?? 0),
    phase: combat.phase ?? 'player',
    gamePhase: state.meta.phase,
    playerNextAt: Number(combat.playerNextAt ?? 0),
    foeNextAt: typeof combat.foeNextAt === 'number' ? combat.foeNextAt : null,
    round: Number(combat.round ?? 0),
    player: { hp: Number(meta.hp ?? 0), mp: Number(meta.mp ?? 0) },
    foe: { hp: Number(foe.hp ?? 0), hpMax: Number(foe.hpMax ?? 0) },
    position: {
      me: String(position.me ?? 'mid'),
      foe: String(position.foe ?? 'mid'),
    },
    intentQueue: compact(combat.intentQueue ?? []) as unknown[],
    effects: {
      me: compact(combat.effects?.me ?? []) as unknown[],
      foe: compact(combat.effects?.foe ?? []) as unknown[],
    },
  };
}

export function runTacticalCombatGolden(): TacticalCombatGoldenRun {
  let state = migrateState(TACTICAL_COMBAT_STATE, {
    contentVersion: CONTENT_VERSION,
    savedAt: 0,
    from: 'legacy/bare',
    seed: String(TACTICAL_COMBAT_SEED),
  });
  // 与旧 harness 的整数 setSeed 对齐：迁移后的字符串种子哈希不参与本基线。
  state = {
    ...state,
    meta: {
      ...state.meta,
      seed: String(TACTICAL_COMBAT_SEED),
      rngState: TACTICAL_COMBAT_SEED >>> 0,
      rngDraws: 0,
    },
  };
  const logs: string[] = [];
  const frames: TacticalCombatGoldenFrame[] = [];
  for (let index = 0; index < TACTICAL_COMBAT_COMMANDS.length; index++) {
    const command = TACTICAL_COMBAT_COMMANDS[index];
    if (!command) throw new Error(`动态战斗脚本第 ${index + 1} 步不存在`);
    const result = applyTacticalCombatCommand(state, command);
    state = result.state;
    const notices: string[] = [];
    for (const event of result.events) {
      if (event.type === 'log') logs.unshift(event.text);
      else if (event.type === 'notice') notices.push(event.text);
    }
    if (logs.length > 200) logs.length = 200;
    frames.push(tacticalCombatFrame(index + 1, command, state, logs, notices));
  }
  return { frames };
}

export function generateTacticalCombatGoldenFile(): TacticalCombatGoldenFile {
  return {
    schemaVersion: 1,
    fixture: 'combat-tactical-clock',
    seed: TACTICAL_COMBAT_SEED,
    contentVersion: CONTENT_VERSION,
    contentDigest: CONTENT_DIGEST,
    generation: {
      command: 'node packages/sim/src/generate-golden.ts combat-tactical-clock',
      format: 'npm exec prettier -- --write packages/sim/golden/combat-tactical-clock.json',
      script: 'packages/sim/src/generate-golden.ts',
      state: 'packages/sim/src/golden.ts:TACTICAL_COMBAT_STATE',
      now: 0,
    },
    commands: structuredClone(TACTICAL_COMBAT_COMMANDS),
    frames: runTacticalCombatGolden().frames,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function firstFieldDiffs(expected: unknown, actual: unknown, limit = 20): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  const visit = (left: unknown, right: unknown, path: string): void => {
    if (diffs.length >= limit) return;
    if (Object.is(left, right)) return;
    if (Array.isArray(left) && Array.isArray(right)) {
      const length = Math.max(left.length, right.length);
      for (let i = 0; i < length; i++) visit(left[i], right[i], `${path}[${i}]`);
      return;
    }
    if (isObject(left) && isObject(right)) {
      const keys = Array.from(new Set([...Object.keys(left), ...Object.keys(right)])).sort();
      for (const key of keys) visit(left[key], right[key], path ? `${path}.${key}` : key);
      return;
    }
    diffs.push({ path, expected: left, actual: right });
  };
  visit(expected, actual, '');
  return diffs;
}

export function compareGoldenRuns(expected: GoldenRun, actual: GoldenRun): GoldenMismatch[] {
  const mismatches: GoldenMismatch[] = [];
  const count = Math.max(expected.frames.length, actual.frames.length);
  for (let i = 0; i < count; i++) {
    const left = expected.frames[i];
    const right = actual.frames[i];
    if (!left || !right) {
      mismatches.push({
        step: i + 1,
        cmd: left?.cmd ?? right?.cmd ?? '',
        expectedHash: left?.stateHash ?? '<missing>',
        actualHash: right?.stateHash ?? '<missing>',
        diffs: [{ path: 'frame', expected: left, actual: right }],
        expectedLogTail: left?.logTail ?? [],
        actualLogTail: right?.logTail ?? [],
      });
      continue;
    }
    const diffs = firstFieldDiffs(expected.states[i], actual.states[i]);
    const logsEqual = stableStringify(left.logTail) === stableStringify(right.logTail);
    if (diffs.length || !logsEqual || left.stateHash !== right.stateHash) {
      mismatches.push({
        step: left.step,
        cmd: left.cmd,
        expectedHash: left.stateHash,
        actualHash: right.stateHash,
        expectedStateHash: hashString(stableStringify(expected.states[i])),
        actualStateHash: hashString(stableStringify(actual.states[i])),
        diffs,
        expectedLogTail: left.logTail,
        actualLogTail: right.logTail,
      });
    }
  }
  return mismatches;
}

export function verifyGoldenFile(fixture: LegacyFixture, golden: GoldenFile): GoldenMismatch[] {
  if (golden.comparison === 'new') {
    const current = runNewFixture(fixture);
    const repeat = runNewFixture(fixture);
    const mismatches = compareGoldenRuns(current, repeat);
    const baselineMismatch = firstFieldDiffs(golden.frames, current.frames);
    if (baselineMismatch.length) {
      throw new Error(`新引擎黄金基线已漂移：${stableStringify(baselineMismatch)}`);
    }
    return mismatches;
  }
  const legacy = runLegacyGolden(fixture);
  const current = runNewFixture(fixture, legacy);
  const mismatches = compareGoldenRuns(legacy, current);
  const baselineMismatch = firstFieldDiffs(golden.frames, legacy.frames);
  if (baselineMismatch.length) {
    throw new Error(`黄金基线已漂移：${stableStringify(baselineMismatch)}`);
  }
  return mismatches;
}

export function stateForTest(state: GameState): Record<string, unknown> {
  return canonicalLegacyState(toLegacyView(state));
}
