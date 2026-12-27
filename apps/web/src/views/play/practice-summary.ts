/**
 * 演武复盘 prompt（core `finishPracticeCombat` → promptId 'practice-summary'）的读取模型。
 *
 * 只翻译 payload 已有的事实：对手、拍/回合数、收手时气血/灵力、资源不足首条、去向提示。
 * 不新造战果：胜 / 止步 / 退出直接来自 payload.outcome；缺失时不猜结局。
 */
export type PracticeOutcome = 'win' | 'lose' | 'exit';

export interface PracticeSummaryModel {
  outcome: PracticeOutcome | 'unknown';
  outcomeText: string;
  foeName: string;
  beats: number;
  rounds: number;
  facts: string[];
  /** 之后去向：来自 core payload.sameFoeHint（演武不发收益、不计过关）。 */
  next: string;
}

const OUTCOME_TEXT: Record<PracticeOutcome | 'unknown', string> = {
  win: '演武点到为止：你胜了这一场。',
  lose: '演武点到为止：你止步于此，演武不算真实战败。',
  exit: '你提前收手，退出了这场演武，不是战败。',
  unknown: '演武已结束。',
};

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

export function readPracticeSummary(payload: unknown): PracticeSummaryModel {
  const p = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const raw = p.outcome;
  const outcome: PracticeOutcome | 'unknown' =
    raw === 'win' || raw === 'lose' || raw === 'exit' ? raw : 'unknown';
  const foeName = typeof p.foeName === 'string' && p.foeName.trim() ? p.foeName.trim() : '演武对手';
  const facts = Array.isArray(p.facts)
    ? p.facts
        .filter((line): line is string => typeof line === 'string' && line.trim() !== '')
        .slice(0, 2)
    : [];
  return {
    outcome,
    outcomeText: OUTCOME_TEXT[outcome],
    foeName,
    beats: count(p.beats),
    rounds: count(p.rounds),
    facts,
    next: typeof p.sameFoeHint === 'string' ? p.sameFoeHint : '',
  };
}
