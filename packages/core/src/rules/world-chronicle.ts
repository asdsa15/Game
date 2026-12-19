import { ledgerYearLines, worldLedgerView } from './world-ledger.ts';

/**
 * 修真界年谱只读模型（F2，纯展示批）。
 *
 * 年末 / 出关时从 `worldLedger` 生成一页「这一年」：只读已折叠摘要与明细窗口内事实，
 * 无记录年份显示「无事可记」，不推测、不补写。
 */

export interface ChronicleYearRow {
  year: number;
  lines: string[];
  empty: boolean;
  /** 该年是否仍有明细（false = 已折叠为摘要，仍永久可读）。 */
  hasDetail: boolean;
}

export interface WorldChronicleView {
  years: ChronicleYearRow[];
  selectedYear: number | null;
  current: ChronicleYearRow;
  empty: boolean;
}

export function worldChronicleView(
  view: Record<string, unknown>,
  preferredYear?: number,
): WorldChronicleView {
  const ledger = worldLedgerView(view);
  const currentYear = Number((view.year as number | undefined) ?? 0);
  const years = [
    ...new Set([...ledger.years, ...(preferredYear !== undefined ? [preferredYear] : [])]),
  ].sort((a, b) => b - a);
  const rows: ChronicleYearRow[] = years.map((year) => {
    const lines = ledgerYearLines(view, year);
    const hasDetail = ledger.detail.some((entry) => entry.year === year);
    return { year, lines, empty: lines.length === 0, hasDetail };
  });
  const selectedYear =
    preferredYear !== undefined && years.includes(preferredYear)
      ? preferredYear
      : (rows[0]?.year ?? (currentYear > 0 ? currentYear : null));
  const current = rows.find((row) => row.year === selectedYear) ?? {
    year: selectedYear ?? currentYear,
    lines: [],
    empty: true,
    hasDetail: false,
  };
  return { years: rows, selectedYear, current, empty: rows.length === 0 };
}
