import paperRaw from '../../../art/batch9/paper/pat_paper_raw.webp?url';
import paperInk from '../../../art/batch9/paper/pat_paper_ink.webp?url';
import brushInk from '../../../art/batch9/brush/ink.webp?url';
import brushGold from '../../../art/batch9/brush/gold.webp?url';
import brushCinnabar from '../../../art/batch9/brush/cinnabar.webp?url';
import brushJade from '../../../art/batch9/brush/jade.webp?url';
import dividerLine from '../../../art/batch9/line/divider.webp?url';
import closed0 from '../../../art/batch9/furnace/furn_closed_0.webp?url';
import closed1 from '../../../art/batch9/furnace/furn_closed_1.webp?url';
import closed2 from '../../../art/batch9/furnace/furn_closed_2.webp?url';
import closed3 from '../../../art/batch9/furnace/furn_closed_3.webp?url';
import closed4 from '../../../art/batch9/furnace/furn_closed_4.webp?url';
import closed5 from '../../../art/batch9/furnace/furn_closed_5.webp?url';
import open0 from '../../../art/batch9/furnace/furn_open_0.webp?url';
import open1 from '../../../art/batch9/furnace/furn_open_1.webp?url';
import open2 from '../../../art/batch9/furnace/furn_open_2.webp?url';
import open3 from '../../../art/batch9/furnace/furn_open_3.webp?url';
import open4 from '../../../art/batch9/furnace/furn_open_4.webp?url';
import open5 from '../../../art/batch9/furnace/furn_open_5.webp?url';
import cornerBamboo from '../../../art/batch9/svg/corner_bamboo.svg?raw';
import cornerCloud from '../../../art/batch9/svg/corner_cloud.svg?raw';
import cornerHui from '../../../art/batch9/svg/corner_hui.svg?raw';
import cornerWater from '../../../art/batch9/svg/corner_water.svg?raw';
import dividerCloud from '../../../art/batch9/svg/divider_cloud.svg?raw';
import dividerDots from '../../../art/batch9/svg/divider_dots.svg?raw';
import seasonAutumn from '../../../art/batch9/svg/season_autumn.svg?raw';
import seasonSpring from '../../../art/batch9/svg/season_spring.svg?raw';
import seasonSummer from '../../../art/batch9/svg/season_summer.svg?raw';
import seasonWinter from '../../../art/batch9/svg/season_winter.svg?raw';
import weatherRain from '../../../art/batch9/svg/weather_rain.svg?raw';
import weatherSnow from '../../../art/batch9/svg/weather_snow.svg?raw';
import weatherSun from '../../../art/batch9/svg/weather_sun.svg?raw';
import weatherWind from '../../../art/batch9/svg/weather_wind.svg?raw';

export const BATCH9_PAPER = { raw: paperRaw, ink: paperInk } as const;
export const BATCH9_BRUSH = {
  ink: brushInk,
  gold: brushGold,
  cinnabar: brushCinnabar,
  jade: brushJade,
} as const;
export const BATCH9_DIVIDER_LINE = dividerLine;
export const BATCH9_FURNACE = {
  closed: [closed0, closed1, closed2, closed3, closed4, closed5],
  open: [open0, open1, open2, open3, open4, open5],
} as const;

export const BATCH9_SVG = {
  corner_bamboo: cornerBamboo,
  corner_cloud: cornerCloud,
  corner_hui: cornerHui,
  corner_water: cornerWater,
  divider_cloud: dividerCloud,
  divider_dots: dividerDots,
  season_autumn: seasonAutumn,
  season_spring: seasonSpring,
  season_summer: seasonSummer,
  season_winter: seasonWinter,
  weather_rain: weatherRain,
  weather_snow: weatherSnow,
  weather_sun: weatherSun,
  weather_wind: weatherWind,
} as const;

export type Batch9SvgName = keyof typeof BATCH9_SVG;
export type BrushTone = keyof typeof BATCH9_BRUSH;

export const SEASON_ICON = {
  春: 'season_spring',
  夏: 'season_summer',
  秋: 'season_autumn',
  冬: 'season_winter',
} as const satisfies Record<string, Batch9SvgName>;

export const WEATHER_ICONS = [
  'weather_sun',
  'weather_rain',
  'weather_snow',
  'weather_wind',
] as const satisfies readonly Batch9SvgName[];
