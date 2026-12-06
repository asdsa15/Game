/**
 * 把筛选后的年谱条目按人生阶段组织成章节。
 * 每章 4-8 条，不足则跳过该章（避免空章节/凑数）。
 */
import { CHAPTER_TITLES, type ChapterId, type ChronicleEntry } from './types.ts';

const MIN_PER_CHAPTER = 3;
const MIN_SKELETON = 1;
const MAX_PER_CHAPTER = 8;

/** 入道与终章是骨架，只要有一条就收录；中间章不足 3 条则跳过（避免凑数）。 */
const MIN_BY_ID: Record<ChapterId, number> = {
  entry: MIN_SKELETON,
  cultivation: MIN_PER_CHAPTER,
  tribulation: MIN_PER_CHAPTER,
  relations: MIN_PER_CHAPTER,
  final: MIN_SKELETON,
};

/** 章节组织阶段的中间结构（entries 仍是原始年谱条目，尚未成文）。 */
export interface RawChapter {
  id: ChapterId;
  title: string;
  entries: ChronicleEntry[];
}

function makeChapter(id: ChapterId, picked: ChronicleEntry[]): RawChapter | null {
  if (picked.length < MIN_BY_ID[id]) return null;
  return { id, title: CHAPTER_TITLES[id], entries: picked.slice(0, MAX_PER_CHAPTER) };
}

function collect(
  pool: ChronicleEntry[],
  predicate: (e: ChronicleEntry) => boolean,
  used: Set<ChronicleEntry>,
): ChronicleEntry[] {
  const out: ChronicleEntry[] = [];
  for (const e of pool) {
    if (out.length >= MAX_PER_CHAPTER) break;
    if (used.has(e) || !predicate(e)) continue;
    out.push(e);
    used.add(e);
  }
  return out;
}

/** 按人生阶段分章。章节互斥：一条年谱只入一章。 */
export function composeChapters(entries: ChronicleEntry[]): RawChapter[] {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => a.turn - b.turn);
  const used = new Set<ChronicleEntry>();
  const chapters: RawChapter[] = [];

  const push = (chapter: RawChapter | null) => {
    if (chapter) chapters.push(chapter);
  };

  // 卷一·入道：最早发生的几条
  push(
    makeChapter(
      'entry',
      sorted.slice(0, MAX_PER_CHAPTER).filter((e) => {
        used.add(e);
        return true;
      }),
    ),
  );

  // 卷二·修行：修炼/手艺
  push(
    makeChapter(
      'cultivation',
      collect(sorted, (e) => e.cat === 'cult' || e.cat === 'craft', used),
    ),
  );

  // 卷三·劫难：危险与战斗
  push(
    makeChapter(
      'tribulation',
      collect(sorted, (e) => e.cls === 'danger' || e.cat === 'combat', used),
    ),
  );

  // 卷四·人情：NPC / 机缘 / 故事
  push(
    makeChapter(
      'relations',
      collect(sorted, (e) => e.cat === 'npc' || e.cat === 'enc' || e.cat === 'story', used),
    ),
  );

  // 卷五·终章：最靠后的几条（此生最后一段路）
  const tail = sorted.filter((e) => !used.has(e)).slice(-MAX_PER_CHAPTER);
  for (const e of tail) used.add(e);
  push(makeChapter('final', tail));

  return chapters;
}
