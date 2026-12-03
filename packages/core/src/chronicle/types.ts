/**
 * 修仙传记类型定义
 *
 * 传记系统从 chronicle 年谱生成文字，"只叙述，不虚构"。
 * 所有条目可追溯到真实 chronicle 记录，禁止模型自由生成。
 */

/** chronicle 年谱条目（与 apply.ts recordLogs 写入字段一致） */
export interface ChronicleEntry {
  age: unknown;
  cat: string;
  cls: '' | 'good' | 'danger' | 'combo';
  month: number;
  realm: string;
  turn: number;
  txt: string;
  year: number;
}

/** 传记章节标识 */
export type ChapterId = 'entry' | 'cultivation' | 'tribulation' | 'relations' | 'final';

/** 章节 */
export interface ChronicleChapter {
  id: ChapterId;
  title: string;
  entries: ChronicleLine[];
}

/** 传记中的一行 */
export interface ChronicleLine {
  year: number;
  age: number | null;
  realm: string;
  txt: string;
  template: 'chronicle' | 'exclaim' | 'ellipsis';
  cat: string;
  cls: string;
}

/** 完整传记 */
export interface ChronicleBook {
  title: string;
  subtitle: string;
  chapters: ChronicleChapter[];
  totalEntries: number;
  selectedEntries: number;
}

export const CHAPTER_TITLES: Record<ChapterId, string> = {
  entry: '卷一·初入仙门',
  cultivation: '卷二·坐忘炼气',
  tribulation: '卷三·劫火余生',
  relations: '卷四·故人相逢',
  final: '卷五·此生终章',
};
