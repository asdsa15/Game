import { z } from 'zod';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  apply,
  cmdAdvanceXun,
  cmdAnswerHeartDemon,
  cmdBreakXian,
  cmdCombatAction,
  cmdCombatPrepare,
  cmdCombatWait,
  cmdCompleteAfterBreak,
  cmdConfirmTribulation,
  cmdContinueAfterBreak,
  cmdCreate,
  cmdCultivate,
  cmdCultivateTo,
  cmdEquipShentong,
  cmdEquipSkill,
  cmdLog,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdSetFlag,
  cmdStart,
  cmdStartCombat,
  cmdUseTalisman,
  cmdWorldAction,
  CoreError,
  createGame,
  cultivateOf,
  hashState,
  toLegacyView,
  type Command,
  type GameState,
} from '@wendao/core';
import { badRequest, conflict, HttpError } from './errors.ts';

export const MAX_REPLAY_COMMANDS = 5000;
const MAX_ARG_CHARS = 65_536;
const MAX_ARG_DEPTH = 8;
const MAX_ARG_STRING = 4096;
const MAX_ARG_NODES = 10_000;
const REPLAY_NOW = 0;

function isBoundedJson(value: unknown, depth = 0, seen = new WeakSet<object>()): boolean {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.length <= MAX_ARG_STRING;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || depth > MAX_ARG_DEPTH || seen.has(value)) return false;
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') return false;

  seen.add(value);
  let nodes = 0;
  let valid = true;
  if (Array.isArray(value)) {
    for (const item of value) {
      nodes += 1;
      if (
        nodes > MAX_ARG_NODES ||
        (typeof item === 'string' && item.length > MAX_ARG_STRING) ||
        !isBoundedJson(item, depth + 1, seen)
      ) {
        valid = false;
        break;
      }
    }
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      valid = false;
    } else {
      for (const [key, item] of Object.entries(value)) {
        nodes += 1;
        if (
          nodes > MAX_ARG_NODES ||
          key.length > 256 ||
          (typeof item === 'string' && item.length > MAX_ARG_STRING) ||
          !isBoundedJson(item, depth + 1, seen)
        ) {
          valid = false;
          break;
        }
      }
    }
  }
  seen.delete(value);
  return valid;
}

const ReplayArgsSchema = z.unknown().superRefine((value, ctx) => {
  if (value === undefined) return;
  if (!isBoundedJson(value) || JSON.stringify(value).length > MAX_ARG_CHARS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: '命令参数必须是受限的 JSON 值' });
  }
});

export const ReplayCommandSchema = z
  .object({ name: z.string().min(1).max(64), args: ReplayArgsSchema.optional() })
  .strict();

export interface ReplayCommand {
  name: string;
  args?: unknown;
}

const COMMANDS: Record<string, Command<unknown>> = {
  create: cmdCreate as unknown as Command<unknown>,
  start: cmdStart as unknown as Command<unknown>,
  'advance-xun': cmdAdvanceXun as unknown as Command<unknown>,
  log: cmdLog as unknown as Command<unknown>,
  'set-flag': cmdSetFlag as unknown as Command<unknown>,
  cultivate: cmdCultivate as unknown as Command<unknown>,
  'cultivate-to': cmdCultivateTo as unknown as Command<unknown>,
  meditate: cmdMeditate as unknown as Command<unknown>,
  'break-xian': cmdBreakXian as unknown as Command<unknown>,
  'confirm-tribulation': cmdConfirmTribulation as unknown as Command<unknown>,
  'answer-heart-demon': cmdAnswerHeartDemon as unknown as Command<unknown>,
  'continue-after-break': cmdContinueAfterBreak as unknown as Command<unknown>,
  'complete-after-break': cmdCompleteAfterBreak as unknown as Command<unknown>,
  'world-action': cmdWorldAction as unknown as Command<unknown>,
  'start-combat': cmdStartCombat as unknown as Command<unknown>,
  'combat-action': cmdCombatAction as unknown as Command<unknown>,
  'combat-prepare': cmdCombatPrepare as unknown as Command<unknown>,
  'combat-wait': cmdCombatWait as unknown as Command<unknown>,
  'use-talisman': cmdUseTalisman as unknown as Command<unknown>,
  'equip-skill': cmdEquipSkill as unknown as Command<unknown>,
  'equip-shentong': cmdEquipShentong as unknown as Command<unknown>,
  'prepare-break': cmdPrepareBreak as unknown as Command<unknown>,
  quench: cmdQuench as unknown as Command<unknown>,
};

export interface ReplaySummary {
  ending: string;
  realm: number;
  age: number;
}

export interface ReplaySubmit {
  seed: string;
  ending: string;
  realm: number;
  age: number;
  commands: ReplayCommand[];
  contentVersion?: string;
}

export interface ReplayResult {
  summary: ReplaySummary;
  verified: true;
  replayHash: string;
  contentVersion: string;
}

function replayError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  const message = err instanceof Error ? err.message : '未知错误';
  return badRequest('REPLAY_INVALID', `结局重放失败：${message}`);
}

function applyCommand(
  state: GameState,
  command: ReplayCommand,
  content: Readonly<Record<string, unknown>>,
): GameState {
  const handler = COMMANDS[command.name];
  if (!handler) {
    throw badRequest('REPLAY_INVALID', `未知重放命令：${command.name}`);
  }
  return apply(state, handler, command.args, {
    content,
    now: () => REPLAY_NOW,
  }).state;
}

/** 用固定时钟和当前内容包重放一整局；任何CoreError/普通Error都在边界转成 400。 */
export function replayRun(
  input: ReplaySubmit,
  options: { content?: Readonly<Record<string, unknown>>; contentVersion?: string } = {},
): ReplayResult {
  const content = options.content ?? CONTENT;
  const contentVersion = options.contentVersion ?? CONTENT_VERSION;
  try {
    if (!Array.isArray(input.commands) || input.commands.length > MAX_REPLAY_COMMANDS) {
      throw badRequest('REPLAY_INVALID', `重放命令数不能超过 ${MAX_REPLAY_COMMANDS}`);
    }

    let state = createGame({
      seed: input.seed,
      contentVersion,
      now: REPLAY_NOW,
    });
    for (let index = 0; index < input.commands.length; index += 1) {
      const raw = input.commands[index];
      const parsed = ReplayCommandSchema.safeParse(raw);
      if (!parsed.success) {
        throw badRequest('REPLAY_INVALID', `第 ${index + 1} 条重放命令结构不合法`);
      }
      state = applyCommand(state, parsed.data, content);
    }

    if (state.meta.phase !== 'over') {
      throw badRequest('REPLAY_NOT_FINISHED', '重放结束时对局尚未结束');
    }

    const cultivate = cultivateOf(state);
    if (!cultivate) throw badRequest('REPLAY_INVALID', '重放结果缺少修炼状态');
    const legacy = toLegacyView(state);
    const endingId = legacy.endingId;
    const summary: ReplaySummary = {
      ending:
        state.meta.phase === 'over' && typeof endingId === 'string' && endingId ? endingId : 'fall',
      realm: cultivate.xRealm,
      age: cultivate.age,
    };

    if (
      input.ending !== summary.ending ||
      input.realm !== summary.realm ||
      input.age !== summary.age
    ) {
      throw conflict('REPLAY_MISMATCH', '提交摘要与重放结果不一致', { expected: summary });
    }

    return {
      summary,
      verified: true,
      replayHash: hashState(state),
      contentVersion,
    };
  } catch (err) {
    if (err instanceof CoreError) {
      throw badRequest('REPLAY_INVALID', `结局重放失败：${err.message}`);
    }
    throw replayError(err);
  }
}
