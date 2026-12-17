import type { SceneAssetKey } from '../../scene-assets';

/**
 * 统一叙事卡模型（v1.2 B1）。
 *
 * 四大叙事入口（奇遇 / 时限 / 多幕事件链 / drawEvent 正式事件）都收敛到这一份只读模型，
 * 由 `StoryCard.vue` 统一渲染「先图、再文、后选项」的阅读顺序；
 * 组件不写任何规则与概率，只把 core 给出的文案、选项与只读线索摆出来。
 */

export interface StoryClue {
  source: string;
  text: string;
}

export interface StoryOption {
  id: string;
  label: string;
  effect?: string;
  hint?: string;
  disabled?: boolean;
  disabledReason?: string;
  tone?: 'primary' | 'ghost' | 'danger';
  testId?: string;
}

export interface StoryActor {
  id: string;
  name: string;
  artKey?: string | null;
  alive?: boolean;
  note?: string;
  entries?: { year: number; month: number; summary: string }[];
}

export interface StoryBeast {
  id: string;
  name: string;
  artKey?: string | null;
  note?: string;
}

export interface StoryResult {
  title?: string;
  text: string;
  deltas?: { label: string; value: string }[];
}

export interface StoryCardModel {
  id: string;
  eyebrow: string;
  title: string;
  calendar?: string;
  artKey?: SceneAssetKey | null;
  artAlt?: string;
  prose?: string;
  poem?: string;
  verdict?: string;
  clues?: StoryClue[];
  options?: StoryOption[];
  note?: string;
  result?: StoryResult;
  actors?: StoryActor[];
  beasts?: StoryBeast[];
  wide?: boolean;
  testId?: string;
}

const MONTHS = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
];

/** 与 EncounterPanel 旧实现同口径的历日文本（只读 meta，不改时间）。 */
export function calendarTextOf(
  meta: { year: number; month: number; xun: number } | undefined,
): string {
  if (!meta) return '';
  return `${meta.year}年 · ${MONTHS[meta.month - 1] ?? meta.month}${['上旬', '中旬', '下旬'][meta.xun] ?? ''}`;
}

const DELTA_LABELS: Record<string, string> = {
  stones: '灵石',
  hp: '气血',
  fame: '声望',
  karma: '业力',
  merit: '功德',
  contrib: '宗门贡献',
  fav: '好感',
};

/** 把 `lastStoryOutcome.deltas` 转成只读收益/损失条目（无变化返回空数组）。 */
export function deltaEntries(deltas: unknown): { label: string; value: string }[] {
  if (!deltas || typeof deltas !== 'object' || Array.isArray(deltas)) return [];
  const out: { label: string; value: string }[] = [];
  for (const [key, raw] of Object.entries(deltas as Record<string, unknown>)) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value === 0) continue;
    const label = DELTA_LABELS[key] ?? key;
    out.push({ label, value: `${value > 0 ? '+' : ''}${value}` });
  }
  return out;
}

export const CLUE_SOURCE_LABELS: Record<string, string> = {
  sense: '神识',
  insight: '悟性',
  beast: '灵兽',
  body: '体质',
  root: '灵根',
  scar: '道伤',
  orthodoxy: '道统',
  auction: '行情',
  season: '时令',
};

export function clueLabel(source: string): string {
  return CLUE_SOURCE_LABELS[source] ?? '感应';
}
