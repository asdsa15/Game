/**
 * 世次（第几世）的单一真源。
 *
 * 只在 `domains.meta.lifeCount` 记一个正整数：
 *   - 新局由 `createGame()` 初始化（默认 1）；旧档没有该字段就保持缺失；
 *   - 只有真正进入下一世的入口才 +1（当前为 `doLife('rebor')` 空手转世）；
 *   - `meta.turn` / `meta.month` / `meta.year` 是时间，绝不是世次。
 *
 * 缺字段（旧档）时返回 null：不按 turn/month/year 反推，也不补 1。
 * `domains` 是松记录，加键不改 `SaveEnvelopeV2Schema` / `GameEvent` / 状态版本。
 */
import type { GameState } from './types.ts';

function metaRecord(state: GameState): Record<string, unknown> | null {
  const meta = state.domains.meta as unknown;
  return meta && typeof meta === 'object' && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : null;
}

/** 明确的世次；缺失或非法一律 null（表示“记录不到”，不是第 0 世）。 */
export function lifeOrdinal(state: GameState): number | null {
  const raw = metaRecord(state)?.lifeCount;
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1 ? raw : null;
}

/**
 * 进入下一世时调用：只在已有明确世次时 +1。
 * 旧档缺字段不猜、不补，继续保持未知。
 */
export function enterNextLife(state: GameState): void {
  const current = lifeOrdinal(state);
  const meta = metaRecord(state);
  if (current === null || !meta) return;
  meta.lifeCount = current + 1;
}
