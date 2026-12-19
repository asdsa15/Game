import { arr, n, rec } from './base.ts';

/**
 * 地方短闻只读视图（v1.2 C2 首批 12 条）。
 *
 * 文本来自 `STORY_NEWS` 真源：每条都写在真实地点、真实人物与已存在的世界状态上，
 * 不编造 NPC 或事件。按「年 + 月 + 地点」确定性取一条，零 RNG、零状态、零奖励；
 * 玩家查看舆图、切图、读档都不会改变抽取结果。
 */

export interface LocalNewsRow {
  id: string;
  region: string;
  place: string;
  npcId: string;
  text: string;
}

export interface LocalNewsView {
  id: string;
  place: string;
  npcId: string;
  text: string;
}

function hash32(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function storyNewsRows(content: Readonly<Record<string, unknown>>): LocalNewsRow[] {
  return arr(content.STORY_NEWS).flatMap((value): LocalNewsRow[] => {
    const row = rec(value);
    if (typeof row.id !== 'string' || typeof row.text !== 'string') return [];
    return [
      {
        id: row.id,
        region: String(row.region ?? ''),
        place: String(row.place ?? ''),
        npcId: String(row.npcId ?? ''),
        text: row.text,
      },
    ];
  });
}

/** 按地点取当月见闻；没有登记该地点时安静返回 null（不硬编文案）。 */
export function localNewsOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  place: string,
): LocalNewsView | null {
  if (!place) return null;
  const rows = storyNewsRows(content).filter((row) => row.place === place);
  if (!rows.length) return null;
  const year = n(view.year);
  const month = n(view.month);
  const index = hash32(`${year}:${month}:${place}`) % rows.length;
  const row = rows[index]!;
  return { id: row.id, place: row.place, npcId: row.npcId, text: row.text };
}

/** 某州当前可见的短闻条数（巡检/测试用）。 */
export function localNewsCountOf(
  content: Readonly<Record<string, unknown>>,
  region: string,
): number {
  return storyNewsRows(content).filter((row) => row.region === region).length;
}
