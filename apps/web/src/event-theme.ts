/**
 * 事件主题解析（F14）：把内容表 `EVENT_THEMES` 变成前端可用的「主题 + 专图」。
 *
 * 为什么单列一个文件而不是塞进 `scene-assets.ts`：后者是**纯注册表**，不 import 内容包；
 * 主题是数据驱动的，读的是 `runtimeContent`，混进注册表会让那张表也依赖内容快照。
 *
 * 主题表用 `sourceId` 而不是 `id` 做键：旧 `EVENTS` 与 `ENCOUNTERS` 里本来就有同名条目
 * （`storm` 两边都有），所以查表必须带上源表名。
 */
import { runtimeContent } from '@wendao/content';

export type EventSource = 'EVENTS' | 'ENCOUNTERS';

export interface EventThemeRow {
  table: string;
  sourceId: string;
  theme: string;
  art?: string;
}

export interface EventTheme {
  theme: string;
  /** 内容表指定的专图（`front_event_*`）；未指定时为空串。 */
  art: string;
}

const EMPTY: EventTheme = { theme: '', art: '' };

/**
 * 八主题 → 该主题有几张图（与 `front_event_<theme>_<n>` 的注册键一一对应）。
 * 与 `scene-assets.ts` 的 `eventThemeCounts` 必须一致，`event-theme.test.ts` 会比对。
 */
export const EVENT_THEME_SLOTS: Readonly<Record<string, number>> = {
  calamity: 2,
  danger: 3,
  enlighten: 2,
  hermit: 3,
  human: 3,
  market: 2,
  secret: 3,
  spirit: 3,
};

function rows(): EventThemeRow[] {
  const value = runtimeContent.EVENT_THEMES;
  return Array.isArray(value) ? (value as EventThemeRow[]) : [];
}

/** 按「源表 + 条目 id」查主题；查不到回空串，由调用方走关键词兜底（不猜图）。 */
export function eventThemeOf(source: EventSource, id: unknown): EventTheme {
  const key = String(id ?? '');
  if (!key) return EMPTY;
  const row = rows().find((item) => item.table === source && item.sourceId === key);
  if (!row) return EMPTY;
  return { theme: String(row.theme ?? ''), art: String(row.art ?? '') };
}

/**
 * 把主题表的结果**合并进**事件行，交给 `eventArtKey()` 解析。
 *
 * 内容表里写的 `theme` 覆盖行内自带字段，`art` 同理；两者都没有时原样返回，
 * 让下游继续按关键词判主题——宁可给一张"大致对"的图，也不出空白。
 */
export function withEventTheme<T extends Record<string, unknown>>(
  source: EventSource,
  row: T,
): T {
  const found = eventThemeOf(source, row.id);
  if (!found.theme && !found.art) return row;
  return {
    ...row,
    ...(found.theme ? { theme: found.theme } : {}),
    ...(found.art ? { art: found.art } : {}),
  };
}
