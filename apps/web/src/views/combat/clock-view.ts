/**
 * 斗法双游标战术时钟（Feat-3）：纯函数，把内核的逻辑拍映射成一条同刻度的进度条。
 *
 * 内核里的 `clock` / `playerNextAt` / `foeNextAt` 都是绝对拍数，且会随战斗推进不断变大；
 * 直接按 0–100 画会把游标全部挤到右端。这里取「当前拍 + 20 拍」与前后的下一个事件
 * 共同决定视野，保证两个游标始终看得见，同时不改变任何内核判定。
 */

export interface ClockBarInput {
  clock: number;
  playerNextAt: number;
  foeNextAt: number | null;
  intentAt?: number | null;
}

export interface ClockBarView {
  clock: number;
  span: number;
  clockPct: number;
  playerPct: number;
  foePct: number;
  playerAt: number;
  foeAt: number;
}

const finite = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const clampPct = (value: number): number => Math.min(100, Math.max(0, value));

export function combatClockView(input: ClockBarInput): ClockBarView {
  const clock = Math.max(0, finite(input.clock));
  const playerAt = Math.max(clock, finite(input.playerNextAt));
  const foeAt = Math.max(clock, finite(input.foeNextAt));
  const intentAt = Math.max(0, finite(input.intentAt));
  const span = Math.max(20, clock + 20, playerAt + 4, foeAt + 4, intentAt + 4);
  return {
    clock,
    span,
    clockPct: clampPct((clock / span) * 100),
    playerPct: clampPct((playerAt / span) * 100),
    foePct: clampPct((foeAt / span) * 100),
    playerAt,
    foeAt,
  };
}
