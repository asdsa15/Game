import { createHash } from 'node:crypto';
import { Worker, type WorkerOptions } from 'node:worker_threads';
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
  parseGameState,
  stableStringify,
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

export interface ReplayRunOptions {
  content?: Readonly<Record<string, unknown>>;
  contentVersion?: string;
  /** @internal 兼容逐命令校验；生产重放默认关闭，只在循环末尾校验一次。 */
  validateEach?: boolean;
}

export interface ReplayWorkerRequest {
  input: ReplaySubmit;
  content: Readonly<Record<string, unknown>>;
  contentVersion: string;
}

export interface SerializedReplayError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export type ReplayWorkerResponse =
  { ok: true; result: ReplayResult } | { ok: false; error: SerializedReplayError };

export interface ReplayAsyncOptions {
  content?: Readonly<Record<string, unknown>>;
  contentVersion?: string;
  /** 墙钟上限，包含线程启动与结构化克隆时间。 */
  timeoutMs?: number;
  /** @internal 用可控线程替代真实线程测试启动、退出与超时。 */
  workerFactory?: (filename: URL, options?: WorkerOptions) => Worker;
}

export const DEFAULT_REPLAY_TIMEOUT_MS = 30_000;

function replayError(err: unknown): HttpError {
  if (err instanceof HttpError) return err;
  // 非 CoreError 的内部异常原文（TypeError 等）不直接上屏；原始信息只进 details。
  const message = err instanceof Error ? err.message : '未知错误';
  return badRequest('REPLAY_INVALID', '结局重放失败：命令链未通过校验', { reason: message });
}

function applyCommand(
  state: GameState,
  command: ReplayCommand,
  content: Readonly<Record<string, unknown>>,
  validate: boolean,
): GameState {
  const handler = COMMANDS[command.name];
  if (!handler) {
    throw badRequest('REPLAY_INVALID', `未知重放命令：${command.name}`);
  }
  return apply(state, handler, command.args, {
    content,
    now: () => REPLAY_NOW,
    validate,
  }).state;
}

/** 用固定时钟和当前内容包重放一整局；任何CoreError/普通Error都在边界转成 400。 */
export function replayRun(input: ReplaySubmit, options: ReplayRunOptions = {}): ReplayResult {
  const content = options.content ?? CONTENT;
  const contentVersion = options.contentVersion ?? input.contentVersion ?? CONTENT_VERSION;
  const validateEach = options.validateEach ?? false;
  try {
    if (!Array.isArray(input.commands) || input.commands.length > MAX_REPLAY_COMMANDS) {
      throw badRequest('REPLAY_INVALID', `重放命令数不能超过 ${MAX_REPLAY_COMMANDS}`);
    }

    let state = createGame({
      seed: input.seed,
      contentVersion,
      now: REPLAY_NOW,
    });
    const commands: ReplayCommand[] = [];
    for (let index = 0; index < input.commands.length; index += 1) {
      const raw = input.commands[index];
      const parsed = ReplayCommandSchema.safeParse(raw);
      if (!parsed.success) {
        throw badRequest('REPLAY_INVALID', `第 ${index + 1} 条重放命令结构不合法`);
      }
      commands.push(parsed.data);
      state = applyCommand(state, parsed.data, content, validateEach);
    }

    // 逐命令跳过的 schema 校验必须在这里补回，避免坏状态流入摘要与榜单。
    state = parseGameState(state);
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

    // 身份由可复现输入决定，而非最终状态：同状态不同历史不能误合并。
    // stableStringify 排序对象键但保留数组顺序，SHA-256 避免 FNV 碰撞导致幂等误判。
    const canonicalCommands = commands.map((command) =>
      command.args === undefined
        ? { name: command.name }
        : { name: command.name, args: command.args },
    );
    const replayHash = createHash('sha256')
      .update(stableStringify({ seed: input.seed, contentVersion, commands: canonicalCommands }))
      .digest('hex');
    return {
      summary,
      verified: true,
      replayHash,
      contentVersion,
    };
  } catch (err) {
    if (err instanceof CoreError) {
      throw badRequest('REPLAY_INVALID', `结局重放失败：${err.message}`);
    }
    throw replayError(err);
  }
}

function isReplayWorkerResponse(value: unknown): value is ReplayWorkerResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as Partial<ReplayWorkerResponse>;
  if (response.ok === true) return Boolean(response.result);
  if (response.ok !== false || !response.error) return false;
  const error = response.error;
  return (
    Number.isInteger(error.status) &&
    error.status >= 400 &&
    error.status <= 599 &&
    typeof error.code === 'string' &&
    error.code.length > 0 &&
    typeof error.message === 'string'
  );
}

function workerFailure(_err: unknown, _exitCode?: number): HttpError {
  return new HttpError(503, 'REPLAY_WORKER_ERROR', '结局重放线程异常，请稍后重试');
}

/**
 * 把 CPU 密集重放移到独立线程。输入、历史内容与输出都经 structured clone，
 * 不把 GameState、CoreError 实例或不可序列化对象带过线程边界。
 */
export async function replayRunAsync(
  input: ReplaySubmit,
  options: ReplayAsyncOptions = {},
): Promise<ReplayResult> {
  const content = options.content ?? CONTENT;
  const contentVersion = options.contentVersion ?? input.contentVersion ?? CONTENT_VERSION;
  const timeoutMs = options.timeoutMs ?? DEFAULT_REPLAY_TIMEOUT_MS;
  const request: ReplayWorkerRequest = { input, content, contentVersion };
  const createWorker =
    options.workerFactory ??
    ((filename: URL, workerOptions?: WorkerOptions) => new Worker(filename, workerOptions));
  let worker: Worker | undefined;

  try {
    return await new Promise<ReplayResult>((resolve, reject) => {
      let settled = false;
      const finish = (callback: () => void): void => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        callback();
      };
      const fail = (error: HttpError): void => finish(() => reject(error));

      const timer = setTimeout(() => {
        fail(new HttpError(504, 'REPLAY_TIMEOUT', '结局重放超时，请缩短命令链后重试'));
      }, timeoutMs);
      try {
        worker = createWorker(new URL('./replay.worker.ts', import.meta.url), {
          workerData: request,
        });
        const thread = worker;
        // 三个终止路径都必须在 Promise 结算前注册，避免 error/exit 成为未处理事件。
        thread.once('message', (value: unknown) => {
          if (!isReplayWorkerResponse(value)) {
            fail(new HttpError(503, 'REPLAY_WORKER_ERROR', '结局重放线程返回了无效响应'));
            return;
          }
          if (value.ok) {
            finish(() => resolve(value.result));
          } else {
            finish(() =>
              reject(
                new HttpError(
                  value.error.status,
                  value.error.code,
                  value.error.message,
                  value.error.details,
                ),
              ),
            );
          }
        });
        thread.on('error', (error) => fail(workerFailure(error)));
        thread.on('exit', (code) => {
          if (!settled) fail(workerFailure(new Error('线程提前退出'), code));
        });
      } catch (err) {
        fail(workerFailure(err));
      }
    });
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // 结果/错误已经结算；清理失败不能覆盖业务响应或产生未处理拒绝。
      }
    }
  }
}
