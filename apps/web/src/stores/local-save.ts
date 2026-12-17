/**
 * 本地存档层：localStorage 信封的读写、备份轮换、修订号冲突检测与账号分槽。
 *
 * 保护原则：
 * 1. 损坏存档绝不静默覆盖，保留原文并支持从上次可用备份恢复；
 * 2. 游客与登录账号分槽存放，登出仅清内存不删本地档；
 * 3. 写入前核对修订号，阻止过期窗口回退新进度；
 * 4. 超过 5,000 条命令上限后不再阻断本地续玩，只标记命令史已截断。
 */
import {
  isGameState,
  migrateState,
  parseGameState,
  STATE_VERSION,
  type GameState,
} from '@wendao/core';

export const SAVE_KEY = 'wendao.play.v1';

/** 服务端 "/runs" 与云存档 meta 的硬上限；超过后本地仍可继续游玩，仅停止追加重放命令。 */
export const MAX_COMMAND_HISTORY = 5000;

export const COMMAND_HISTORY_LIMIT_MESSAGE = `本局命令记录已超过 ${MAX_COMMAND_HISTORY} 条，本地可继续游玩，但完整重放与云端榜单上报不再追加记录。`;

export class SaveConflictError extends Error {
  constructor(message = '检测到另一窗口已更新进度，未覆盖。请刷新载入最新进度或导出当前文本码。') {
    super(message);
    this.name = 'SaveConflictError';
  }
}

export function saveKeyFor(userId?: string | null): string {
  return userId ? `${SAVE_KEY}.u.${userId}` : SAVE_KEY;
}

export function backupKeyFor(userId?: string | null): string {
  return `${saveKeyFor(userId)}.bak`;
}

/** 命令史是否还能完整重放。 */
export function isCommandHistoryComplete(
  commands: readonly GameCommand[],
  truncated = false,
): boolean {
  return !truncated && commands.length <= MAX_COMMAND_HISTORY;
}

export type LocalSaveStatus = 'unsaved' | 'saved' | 'error';

export interface GameCommand {
  name: string;
  args?: unknown;
}

interface SaveEnvelope {
  format: 'wendao-play';
  version: 1;
  rev?: number;
  historyTruncated?: boolean;
  state: GameState;
  commands: GameCommand[];
}

/** 读取结果三段式：没有存档 / 存档损坏 / 正常。 */
export type LocalSaveReadResult =
  | {
      kind: 'ok';
      state: GameState;
      commands: GameCommand[];
      rev: number;
      historyTruncated: boolean;
    }
  | { kind: 'empty' }
  | { kind: 'invalid'; raw: string; hasBackup: boolean };

/** 隐私模式或 file:// 下 localStorage 可能抛错，统一收敛成一个可能为 null 的入口。 */
export function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 命令史里的脏数据（旧版本、手工改档）不应该让整份存档读不出来。 */
export function readCommands(value: unknown): GameCommand[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is GameCommand =>
          !!item && typeof item.name === 'string' && item.name.length <= 80,
      )
    : [];
}

/**
 * 把本地/云端读到的状态统一迁到当前版本。
 */
export function migrateLoadedState(state: GameState, from: string): GameState {
  if (state.meta.stateVersion === STATE_VERSION) return parseGameState(state);
  return parseGameState(
    migrateState(state, {
      contentVersion: state.meta.contentVersion,
      savedAt: state.meta.createdAt,
      from: `load/${from}`,
      seed: state.meta.seed,
    }),
  );
}

function parseEnvelopeRaw(raw: string): {
  state: GameState;
  commands: GameCommand[];
  rev: number;
  historyTruncated: boolean;
} | null {
  try {
    const data = JSON.parse(raw) as Partial<SaveEnvelope>;
    if (data.format !== 'wendao-play' || data.version !== 1 || !isGameState(data.state)) {
      return null;
    }
    const rev = typeof data.rev === 'number' && Number.isFinite(data.rev) ? data.rev : 0;
    return {
      state: data.state,
      commands: readCommands(data.commands),
      rev,
      historyTruncated: data.historyTruncated === true,
    };
  } catch {
    return null;
  }
}

export interface WriteEnvelopeOptions {
  userId?: string | null;
  expectedRev?: number | null;
  historyTruncated?: boolean;
}

/**
 * 写存档：先校验修订号防止旧窗口回退，再把上一份有效档轮换到 .bak，最后写入新档。
 * 返回新修订号；失败抛错（冲突抛 SaveConflictError）。
 */
export function writeEnvelope(
  state: GameState,
  commands: GameCommand[],
  options: WriteEnvelopeOptions = {},
): number {
  const store = storage();
  if (!store) throw new Error('本地存储不可用');
  const key = saveKeyFor(options.userId);
  let existingRaw: string | null = null;
  try {
    existingRaw = store.getItem(key);
  } catch {
    existingRaw = null;
  }
  const existing = existingRaw ? parseEnvelopeRaw(existingRaw) : null;
  if (
    options.expectedRev !== undefined &&
    options.expectedRev !== null &&
    existing &&
    existing.rev > options.expectedRev
  ) {
    throw new SaveConflictError();
  }
  const nextRev = Math.max(existing?.rev ?? 0, options.expectedRev ?? 0) + 1;
  const envelope: SaveEnvelope = {
    format: 'wendao-play',
    version: 1,
    rev: nextRev,
    ...(options.historyTruncated ? { historyTruncated: true } : {}),
    state,
    commands,
  };
  const serialized = JSON.stringify(envelope);
  if (existing && existingRaw) {
    try {
      store.setItem(backupKeyFor(options.userId), existingRaw);
    } catch {
      // 空间紧张时优先保证主槽写入成功，不因备份槽失败而放弃主槽。
    }
  }
  store.setItem(key, serialized);
  return nextRev;
}

export function readEnvelope(userId?: string | null): LocalSaveReadResult {
  const store = storage();
  if (!store) return { kind: 'empty' };
  const key = saveKeyFor(userId);
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return { kind: 'invalid', raw: '', hasBackup: false };
  }
  if (!raw) return { kind: 'empty' };
  const parsed = parseEnvelopeRaw(raw);
  if (!parsed) {
    let hasBackup = false;
    try {
      const bak = store.getItem(backupKeyFor(userId));
      hasBackup = !!bak && parseEnvelopeRaw(bak) !== null;
    } catch {
      hasBackup = false;
    }
    return { kind: 'invalid', raw, hasBackup };
  }
  return { kind: 'ok', ...parsed };
}

/**
 * 创角草稿（未开局）能否落盘。
 *
 * 损坏存档绝不静默覆盖（保护原则 1）：原档存在但无法解析时一律不写。
 * 其余情况照常落盘——「重开后本地留下新一世草稿」是 R2 既有契约，不能一刀切禁掉。
 */
export function canPersistCreationDraft(userId?: string | null): boolean {
  const store = storage();
  if (!store) return true;
  let raw: string | null;
  try {
    raw = store.getItem(saveKeyFor(userId));
  } catch {
    return true;
  }
  if (!raw) return true;
  return parseEnvelopeRaw(raw) !== null;
}

export function readBackupEnvelope(userId?: string | null): LocalSaveReadResult {
  const store = storage();
  if (!store) return { kind: 'empty' };
  let raw: string | null;
  try {
    raw = store.getItem(backupKeyFor(userId));
  } catch {
    return { kind: 'empty' };
  }
  if (!raw) return { kind: 'empty' };
  const parsed = parseEnvelopeRaw(raw);
  return parsed ? { kind: 'ok', ...parsed } : { kind: 'invalid', raw, hasBackup: false };
}

export function clearEnvelope(userId?: string | null): void {
  try {
    storage()?.removeItem(saveKeyFor(userId));
  } catch {
    // 隐私模式下存储不可用，内存重开仍然可用
  }
}
