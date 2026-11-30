import type { GameMeta } from '../state/types.ts';
import { XUN_PER_MONTH } from '../state/types.ts';

export const SEASONS = ['春', '夏', '秋', '冬'] as const;
export type Season = (typeof SEASONS)[number];

export interface SeasonFactors {
  gather: number;
  materialPrice: number;
  heal: number;
  encounter: number;
  drop: number;
  secludedCultivation: number;
}

const FACTORS: Record<Season, SeasonFactors> = {
  春: { gather: 1.05, materialPrice: 0.95, heal: 1, encounter: 1, drop: 1, secludedCultivation: 1 },
  夏: { gather: 1, materialPrice: 1, heal: 1.1, encounter: 1, drop: 1, secludedCultivation: 1 },
  秋: { gather: 1, materialPrice: 1, heal: 1, encounter: 1.05, drop: 1.05, secludedCultivation: 1 },
  冬: { gather: 1, materialPrice: 1, heal: 1, encounter: 0.95, drop: 1, secludedCultivation: 1.05 },
};

export function seasonOf(meta: Pick<GameMeta, 'month'>): Season {
  return SEASONS[Math.floor((meta.month - 1) / 3) % SEASONS.length] ?? '春';
}

export function seasonFactors(meta: Pick<GameMeta, 'month'>): SeasonFactors {
  return FACTORS[seasonOf(meta)];
}

export function calendarLabel(meta: Pick<GameMeta, 'year' | 'month' | 'xun'>): string {
  return `${meta.year}年·${meta.month}月·${Math.min(XUN_PER_MONTH, meta.xun + 1)}旬·${seasonOf(meta)}`;
}
