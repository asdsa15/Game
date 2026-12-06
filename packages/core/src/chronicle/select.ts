/**
 * 从 chronicle 年谱中筛选值得写进传记的条目。
 * 按显式规则打分，不搞玄学。同输入必同输出。
 */
import type { ChronicleEntry } from './types.ts';

const DANGER_BONUS = 25;
const GOOD_BONUS = 15;
const STORY_BONUS = 20;
const COMBAT_KEYWORD_BONUS = 15;
const NPC_KEYWORD_BONUS = 15;
const FIRST_REALM_BONUS = 20;
const DECADE_BONUS = 10;
const TOP_N = 24;

const COMBAT_KEYWORDS = /胜|败|死|逃|斩|伤|退/;
const NPC_KEYWORDS = /别|去|亡|赠|誓|恩|还|债|约|见|逢|遇/;

/** 稳定 stringify 用于去重 key */
function entryKey(e: ChronicleEntry): string {
  return `${e.cat}::${e.txt.slice(0, 8)}`;
}

/** 给一条年谱打分，返回 [score, entry] */
export function scoreEntry(entry: ChronicleEntry, firstTurnByCat: Map<string, number>): number {
  let score = 0;
  if (entry.cls === 'danger') score += DANGER_BONUS;
  if (entry.cls === 'good') score += GOOD_BONUS;
  if (entry.cat === 'story') score += STORY_BONUS;
  if (entry.cat === 'combat' && COMBAT_KEYWORDS.test(entry.txt)) score += COMBAT_KEYWORD_BONUS;
  if (entry.cat === 'npc' && NPC_KEYWORDS.test(entry.txt)) score += NPC_KEYWORD_BONUS;
  if (entry.turn === firstTurnByCat.get(entry.cat)) score += FIRST_REALM_BONUS;
  const age = typeof entry.age === 'number' ? entry.age : null;
  if (age !== null && age > 0 && age % 10 === 0) score += DECADE_BONUS;
  return score;
}

/** 计算每个 cat 首次出现的 turn，用于"第一次"加分 */
function buildFirstTurnMap(entries: ChronicleEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const e of entries) {
    const existing = map.get(e.cat);
    if (existing === undefined || e.turn < existing) map.set(e.cat, e.turn);
  }
  return map;
}

/** 解析 chronicle 原始数据为 ChronicleEntry 数组，容忍缺失字段 */
export function parseChronicle(raw: unknown): ChronicleEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        item !== null &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).txt === 'string',
    )
    .map((item) => ({
      age: item.age ?? null,
      cat: typeof item.cat === 'string' ? item.cat : 'misc',
      cls: item.cls === 'good' || item.cls === 'danger' || item.cls === 'combo' ? item.cls : '',
      month: typeof item.month === 'number' ? item.month : 1,
      realm: typeof item.realm === 'string' ? item.realm : '',
      turn: typeof item.turn === 'number' ? item.turn : 0,
      txt: String(item.txt),
      year: typeof item.year === 'number' ? item.year : 389,
    }));
}

/** 从年谱中选出最重要的 Top N 条，按 turn 升序排列。 */
export function selectEntries(entries: ChronicleEntry[], limit: number = TOP_N): ChronicleEntry[] {
  if (entries.length === 0) return [];
  const firstTurnByCat = buildFirstTurnMap(entries);
  const seen = new Set<string>();
  const scored: { entry: ChronicleEntry; score: number }[] = [];

  for (const entry of entries) {
    const key = entryKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    const score = scoreEntry(entry, firstTurnByCat);
    if (score > 0) scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.turn - b.entry.turn;
  });

  return scored
    .slice(0, limit)
    .map((s) => s.entry)
    .sort((a, b) => a.turn - b.turn);
}
