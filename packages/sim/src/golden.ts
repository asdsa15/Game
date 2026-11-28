import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  apply,
  cmdAnswerHeartDemon,
  cmdBreakShenPillar,
  cmdBreakShenPosition,
  cmdBreakXian,
  cmdCombatAction,
  cmdCombatPill,
  cmdCombatPrepare,
  cmdCompleteAfterBreak,
  cmdContinueAfterBreak,
  cmdCultivate,
  cmdCultivateTo,
  cmdEstablishJindan,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdTransformDaotai,
  cmdWorldAction,
  WORLD_ACTIONS,
  DOMAIN_KEYS,
  CULTIVATE_DEFAULTS,
  CULTIVATE_KEYS,
  hashString,
  migrateState,
  stableStringify,
  toLegacyView,
  type Command,
  type GameState,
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
    ...Object.values(DOMAIN_KEYS).flat(),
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
  for (const key of SHARED_KEYS) result[key] = state[key];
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
    });
    state = result.state;
    for (const event of result.events) {
      if (event.type === 'log') logs.unshift(event.text);
    }
    if (logs.length > 200) logs.length = 200;
    const view = toLegacyView(state);
    frames.push(frameOf(index + 1, legacy, view, state.meta.rngState, logs));
    states.push(canonicalLegacyState(view));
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
