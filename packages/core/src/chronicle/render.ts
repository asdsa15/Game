/**
 * 把选中的条目模板化成文言短句。
 * 三种句式轮换，避免机械。轻量润色，不编造事实。
 */
import type { ChronicleEntry, ChronicleLine } from './types.ts';

/** UI 口吻前缀 → 中性叙述的轻量替换（不是 AI 改写）。 */
const POLISH_RULES: [RegExp, string][] = [
  [/^你成功/, ''],
  [/^你获得/, '得'],
  [/^你失去/, '失'],
  [/^你遇见/, '遇'],
  [/^你决定/, '决意'],
  [/^你开始/, '始'],
  [/^你终于/, '终于'],
  [/^你/, ''],
  [/^成功/, ''],
  [/^获得/, '得'],
  [/^失去/, '失'],
  [/^遇见/, '遇'],
  [/^开始/, '始'],
];

function polish(txt: string): string {
  let result = txt.trim();
  for (const [pattern, replacement] of POLISH_RULES) {
    if (pattern.test(result)) {
      result = result.replace(pattern, replacement);
      break;
    }
  }
  result = result.replace(/[。！？.!??]+$/, '');
  return result;
}

function pickTemplate(entry: ChronicleEntry, index: number): ChronicleLine['template'] {
  const cycle = index % 3;
  if (entry.cls === 'danger') return 'exclaim';
  if (cycle === 0) return 'chronicle';
  if (cycle === 1) return 'exclaim';
  return 'ellipsis';
}

function formatAge(age: unknown): number | null {
  return typeof age === 'number' && Number.isFinite(age) && age > 0 ? Math.floor(age) : null;
}

/** 把一条年谱渲染成传记里的一行。 */
export function renderLine(entry: ChronicleEntry, index: number): ChronicleLine {
  const txt = polish(entry.txt);
  const age = formatAge(entry.age);
  const template = pickTemplate(entry, index);
  return {
    year: entry.year,
    age,
    realm: entry.realm,
    txt,
    template,
    cat: entry.cat,
    cls: entry.cls,
  };
}

/** 把整章条目渲染成传记行数组。 */
export function renderLines(entries: ChronicleEntry[]): ChronicleLine[] {
  return entries.map((entry, index) => renderLine(entry, index));
}
