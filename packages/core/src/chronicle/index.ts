/**
 * 修仙传记系统 · 唯一对外入口
 *
 * 核心命题：把已经记下的年谱，写成玩家自己的一生。
 *
 * 铁律（写进代码注释，防止后续 AI 接手时跑偏）：
 *   1. **只叙述，不虚构**：所有条目可追溯到真实 chronicle 记录。
 *      传记是"把你做过的事讲出来"，不是"替你编故事"。
 *   2. **纯函数**：输入 GameState，输出 ChronicleBook，同输入必同输出。
 *      不修改输入 state，不读时钟，不用 Math.random，不碰 DOM，不引框架。
 *   3. **不新增采集点**：素材来自 state.domains.meta.chronicle（已有，最多 4000 条）。
 *      缺失时按空数组处理，不报错。
 */
import type { GameState } from '../state/types.ts';
import { lifeOrdinal } from '../state/life-count.ts';
import { composeChapters } from './compose.ts';
import { parseChronicle, selectEntries } from './select.ts';
import { renderLines } from './render.ts';
import type { ChronicleBook, ChronicleChapter } from './types.ts';

export type {
  ChronicleBook,
  ChronicleChapter,
  ChronicleEntry,
  ChronicleLine,
  ChapterId,
} from './types.ts';

/** 从 GameState 生成《问道长生·起居注》。 */
export function buildChronicle(state: GameState): ChronicleBook {
  const meta =
    state.domains.meta &&
    typeof state.domains.meta === 'object' &&
    !Array.isArray(state.domains.meta)
      ? (state.domains.meta as Record<string, unknown>)
      : {};

  const raw = meta.chronicle;
  const all = parseChronicle(raw);
  const selected = selectEntries(all);

  const composed: ChronicleChapter[] = composeChapters(selected).map((chapter) => ({
    ...chapter,
    entries: renderLines(chapter.entries),
  }));

  // 世次只认明确的 lifeCount：turn 是流逝的回合/月，不是转世次数。
  // 旧档缺字段时留空世次（只写年份），不猜、不补 1、不按 turn/year 反推。
  const life = lifeOrdinal(state);
  const subtitle =
    life === null ? `天玄历 ${state.meta.year} 年` : `天玄历 ${state.meta.year} 年 · 第 ${life} 世`;

  return {
    title: '问道长生·起居注',
    subtitle,
    chapters: composed,
    totalEntries: all.length,
    selectedEntries: selected.length,
  };
}
