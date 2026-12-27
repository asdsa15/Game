/**
 * 本机「下一世」桥接标记。
 *
 * 新 core 里只有 `doLife('rebor')` 会真正进入下一世（state 内 lifeCount +1）。
 * 但结局卡「再入轮回」/ 存档页「重开」走的是 `game.reset()`：清空本机存档后从
 * 创角阶段重新开始，状态对象整个重建 —— 上一世的世次只能先放进本机标记，
 * 由 `game.prepareCreate()` 新建状态时交给 `createGame({ lifeCount })`。
 *
 * 规则：
 *   - 没有标记（点「新游戏」、清站点数据、换设备新开）→ 新局第 1 世；
 *   - 标记带正整数 → 下一局使用该世次（再入轮回 = 上一世 +1；重开此世 = 保持）；
 *   - 标记为 null（上一世是旧档、缺 lifeCount）→ 下一局仍不写世次，绝不按时间猜；
 *   - 标记读完即删，只影响紧随其后的那一次新建，不会污染之后的新游戏。
 */
import type { CreateGameOptions, GameState } from '@wendao/core';
import { createGame, lifeOrdinal } from '@wendao/core';

export const NEXT_LIFE_KEY = 'wendao.next-life.v1';

export type LifeStep = 'next' | 'same';
export type StagedLife = { staged: false } | { staged: true; lifeCount: number | null };

export function stageNextLife(state: GameState | null, step: LifeStep = 'next'): void {
  if (!state) return;
  const current = lifeOrdinal(state);
  const lifeCount = current === null ? null : current + (step === 'next' ? 1 : 0);
  try {
    localStorage.setItem(NEXT_LIFE_KEY, JSON.stringify({ lifeCount }));
  } catch {
    // 本机存储不可用：下一局按新局默认第 1 世处理，不谎报世次。
  }
}

export function takeStagedLife(): StagedLife {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(NEXT_LIFE_KEY);
    if (raw !== null) localStorage.removeItem(NEXT_LIFE_KEY);
  } catch {
    return { staged: false };
  }
  if (raw === null) return { staged: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    const lifeCount =
      parsed && typeof parsed === 'object'
        ? (parsed as { lifeCount?: unknown }).lifeCount
        : undefined;
    if (typeof lifeCount === 'number' && Number.isSafeInteger(lifeCount) && lifeCount >= 1) {
      return { staged: true, lifeCount };
    }
  } catch {
    // 损坏的标记：世次不明，按「不写」处理。
  }
  return { staged: true, lifeCount: null };
}

/** 新建状态时消费一次性世次标记；普通新开不传 lifeCount，旧档未知传 null。 */
export function createGameWithStagedLife(options: Omit<CreateGameOptions, 'lifeCount'>): GameState {
  const staged = takeStagedLife();
  return createGame({ ...options, ...(staged.staged ? { lifeCount: staged.lifeCount } : {}) });
}
