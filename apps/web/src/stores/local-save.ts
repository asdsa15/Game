/**
 * 本地存档层：localStorage 信封的读写与校验，不持有任何运行时状态。
 *
 * 从 `stores/game.ts` 拆出（架构优化方案 方向二）：此前存档、云同步、命令调度、
 * 事件消费混在一个 591 行的 setup store 里，改云同步要通读全文。
 * 本模块只回答两个问题：**信封长什么样**、**写失败/读失败怎么表达**。
 * 状态持有与命home调度仍留在 store。
 */
import {
  isGameState,
  migrateState,
  parseGameState,
  STATE_VERSION,
  type GameState,
} from '@wendao/core';

export const SAVE_KEY = 'wendao.play.v1';

/** 服务端 "/runs" 与云存档 meta 的硬上限；客户端必须提前拦住，不能等 400。 */
export const MAX_COMMAND_HISTORY = 5000;

export const COMMAND_HISTORY_LIMIT_MESSAGE = `本局命令记录已达 ${MAX_COMMAND_HISTORY} 条上限，无法继续记录。请先导出存档并重开新局。`;

/** 命令史是否还能完整重放；超过上限的旧档可以读，但不能继续写命令。 */
export function isCommandHistoryComplete(commands: readonly GameCommand[]): boolean {
  return commands.length <= MAX_COMMAND_HISTORY;
}

export type LocalSaveStatus = 'unsaved' | 'saved' | 'error';

export interface GameCommand {
  name: string;
  args?: unknown;
}

interface SaveEnvelope {
  format: 'wendao-play';
  version: 1;
  state: GameState;
  commands: GameCommand[];
}

/** 读取结果三段式：没有存档 / 存档损坏 / 正常。损坏与缺失必须能区分，否则会误报"格式无效"。 */
export type LocalSaveReadResult =
  | { kind: 'ok'; state: GameState; commands: GameCommand[] }
  | { kind: 'empty' }
  | { kind: 'invalid' };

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
 *
 * `isGameState` 只是外壳门禁；真正的迁移与域校验必须在这里完成，
 * 否则旧版本档会绕过迁移链直接进入规则层。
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

/** 写存档；失败抛错，由调用方决定用哪句玩家文案。 */
export function writeEnvelope(state: GameState, commands: GameCommand[]): void {
  const store = storage();
  if (!store) throw new Error('本地存储不可用');
  const envelope: SaveEnvelope = { format: 'wendao-play', version: 1, state, commands };
  store.setItem(SAVE_KEY, JSON.stringify(envelope));
}

export function readEnvelope(): LocalSaveReadResult {
  let raw: string | null;
  try {
    raw = storage()?.getItem(SAVE_KEY) ?? null;
  } catch {
    return { kind: 'invalid' };
  }
  if (!raw) return { kind: 'empty' };
  try {
    const data = JSON.parse(raw) as Partial<SaveEnvelope>;
    if (data.format !== 'wendao-play' || data.version !== 1 || !isGameState(data.state)) {
      return { kind: 'invalid' };
    }
    return { kind: 'ok', state: data.state, commands: readCommands(data.commands) };
  } catch {
    return { kind: 'invalid' };
  }
}

export function clearEnvelope(): void {
  try {
    storage()?.removeItem(SAVE_KEY);
  } catch {
    // 隐私模式下存储不可用，内存重开仍然可用
  }
}
