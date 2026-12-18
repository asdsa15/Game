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
  /** 时限等场景的截止/对象/代价摘要，排在插画之前。 */
  summary?: string;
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

/**
 * 时限事件结果分支 → `TIMED_STORIES.shots.stage` 映射（B2/D2/D3）。
 * 大比亲自上场的战果分支（meet_win / meet_retry_lose 等）取「擂台交手」镜，
 * 而非赴会观战镜；其余分支按既有口径回落。
 */
export function timedShotStage(branchId: string): string {
  if (['fate_enter', 'fate_warm', 'beast_scout'].includes(branchId)) return branchId;
  if (branchId.startsWith('meet_')) return 'manual';
  if (['go', 'rush', 'fate'].includes(branchId)) return 'go';
  return 'miss';
}

/** 从内容表的 `shots` 中按 stage 取图键（缺图返回 null，由调用方走回落链）。 */
export function timedShotArtKey(story: unknown, stage: string): string | null {
  if (!story || typeof story !== 'object') return null;
  const shots = (story as Record<string, unknown>).shots;
  if (!Array.isArray(shots)) return null;
  for (const raw of shots) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    if (row.stage === stage && typeof row.artKey === 'string' && row.artKey) return row.artKey;
  }
  return null;
}
