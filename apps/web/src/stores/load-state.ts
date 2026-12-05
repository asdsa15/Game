import { apply, cmdContinueAfterBreak, type GameEvent, type GameState } from '@wendao/core';
import { MAX_COMMAND_HISTORY, migrateLoadedState, type GameCommand } from './local-save';

export interface LoadedGameState {
  state: GameState;
  commands: GameCommand[];
  prompt: Extract<GameEvent, { type: 'prompt' }> | null;
}

/**
 * 读档后的统一整备：先迁移，再恢复破境续进与 prompt。
 *
 * 独立于 Pinia store，便于直接测试“旧档加载 / holdEvent / 命令史已满”等边界。
 * 失败时抛错，由 store 保留当前进度并给出玩家文案。
 */
export function loadGameState(
  input: GameState,
  history: GameCommand[],
  content: Readonly<Record<string, unknown>>,
): LoadedGameState {
  let next = migrateLoadedState(input, 'store');
  const cultivate =
    next.domains.cultivate && typeof next.domains.cultivate === 'object'
      ? (next.domains.cultivate as Record<string, unknown>)
      : {};
  const pop = cultivate.breakPop;
  const hasAfterBreak = Array.isArray(cultivate.afterBreak) && cultivate.afterBreak.length > 0;
  if (
    next.meta.phase === 'play' &&
    cultivate.holdEvent === true &&
    !hasAfterBreak &&
    (!pop || typeof pop !== 'object' || Array.isArray(pop)) &&
    history.length < MAX_COMMAND_HISTORY
  ) {
    next = apply(next, cmdContinueAfterBreak, undefined, { content }).state;
    history = [...history, { name: 'continue-after-break' }];
  }
  const pendingStep =
    hasAfterBreak && Array.isArray(cultivate.afterBreak)
      ? String(cultivate.afterBreak[0] ?? '')
      : '';
  const prompt: LoadedGameState['prompt'] =
    next.meta.phase === 'play' && cultivate.holdEvent === true
      ? pop && typeof pop === 'object' && !Array.isArray(pop)
        ? {
            type: 'prompt',
            promptId: 'break-result',
            title: String((pop as Record<string, unknown>).title ?? '破境结果'),
            payload: pop,
          }
        : pendingStep
          ? {
              type: 'prompt',
              promptId: `after-break:${pendingStep}`,
              title: '破境后续',
              payload: { step: pendingStep },
            }
          : null
      : null;

  return { state: next, commands: history, prompt };
}
