/**
 * ui_20261201 生图注册表（契约 §3.4）：E 管线 `art:ui` 产物 `art/ui/` 的唯一取图口。
 * 组件禁猜路径；键缺失时回 null，由调用方回退场景图 / CSS / 纯纸面，不得白屏。
 *
 * 键清单在这里是唯一真源，`ui-art.test.ts` 拿 `art/ui/manifest.json` 反向核对：
 * 少一帧、多一套、frameCount 写错都会在单测阶段变红，而不是上线后缺图静默回退。
 */
import { obsCount } from './observability';

export const UI_BANNER_KEYS = [
  'ui_banner_xingshi',
  'ui_banner_renwu',
  'ui_banner_guchao',
  'ui_banner_fangshi',
  'ui_banner_xingnang',
  'ui_banner_daozang',
  'ui_banner_renshi',
  /* P0 批次二：敕封面板横幅（天将敕封视图，W6-3 CelestialGallery 升级时接线消费）。 */
  'ui_banner_shen',
] as const;
export type UiBannerKey = (typeof UI_BANNER_KEYS)[number];

export const UI_EMPTY_KEYS = [
  'ui_empty_bag',
  'ui_empty_chronicle',
  'ui_empty_fortune',
  'ui_empty_gu',
  'ui_empty_relation',
  'ui_empty_ruin',
  /* P0 批次八：宗门/神道空态（场景式衍生，prepare_ui_art.py SCENE_EMPTY_KEYS 通道）。 */
  'ui_empty_sect',
  'ui_empty_shinto',
] as const;
export type UiEmptyKey = (typeof UI_EMPTY_KEYS)[number];

export const UI_FX_EVENTS = [
  'fx_hit',
  'fx_crit',
  'fx_heal',
  'fx_guard',
  'fx_breakthrough',
  'fx_tribulation',
  'fx_spirit_activate',
  'fx_ascend',
] as const;
export type UiFxEvent = (typeof UI_FX_EVENTS)[number];

/**
 * S56 语义图标 4 枚（批次 v3_batchS56_icons_20261207，方案 §三 B3）：
 * 替换借位表——寿元 weather_sun / 灵气 season_spring / 声望 corner_hui / 灵石 divider_dots。
 */
export const UI_ICON_KEYS = ['icon_life', 'icon_lingqi', 'icon_fame', 'icon_stone'] as const;
export type UiIconKey = (typeof UI_ICON_KEYS)[number];

/** S56 风格样张 2 张：C8 ringstat 环心美术候选（修为/境界），风格经用户确认后启用。 */
export const UI_SAMPLE_KEYS = ['sample_xiuwei', 'sample_jingjie'] as const;
export type UiSampleKey = (typeof UI_SAMPLE_KEYS)[number];

/** P1 舞台/横幅资源（ui/stage/）：坊市轻横幅、人物立绘挂轴底框、行囊器物展窗。 */
export const UI_STAGE_KEYS = [
  'ui_header_market_strip',
  'ui_stage_portrait_scroll',
  'ui_stage_bag_tray',
] as const;
export type UiStageKey = (typeof UI_STAGE_KEYS)[number];

export interface UiFxSheet {
  event: UiFxEvent;
  frameCount: number;
  /** 光效峰值帧（D 交付 §4.3 实测），reduced-motion 静态帧取此帧。 */
  peakFrame: number;
}

export const UI_FX_SHEETS: Record<UiFxEvent, UiFxSheet> = {
  fx_hit: { event: 'fx_hit', frameCount: 9, peakFrame: 3 },
  fx_crit: { event: 'fx_crit', frameCount: 9, peakFrame: 2 },
  fx_heal: { event: 'fx_heal', frameCount: 9, peakFrame: 3 },
  fx_guard: { event: 'fx_guard', frameCount: 9, peakFrame: 3 },
  fx_breakthrough: { event: 'fx_breakthrough', frameCount: 9, peakFrame: 3 },
  fx_tribulation: { event: 'fx_tribulation', frameCount: 9, peakFrame: 4 },
  fx_spirit_activate: { event: 'fx_spirit_activate', frameCount: 9, peakFrame: 3 },
  fx_ascend: { event: 'fx_ascend', frameCount: 9, peakFrame: 4 },
};

const bannerSources = import.meta.glob<string>('../../../art/ui/banner/*.webp', {
  query: '?url',
  import: 'default',
  eager: true,
});

const emptySources = import.meta.glob<string>('../../../art/ui/empty/*.webp', {
  query: '?url',
  import: 'default',
  eager: true,
});

const iconSources = import.meta.glob<string>('../../../art/ui/icon/*.webp', {
  query: '?url',
  import: 'default',
  eager: true,
});

const stageSources = import.meta.glob<string>('../../../art/ui/stage/*.webp', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** FX 帧惰性加载：首次触发事件才拉取该组 9 帧，平时不进网络与内存。 */
const fxFrameLoaders = import.meta.glob<string>('../../../art/ui/fx/*/fx_*_*.webp', {
  query: '?url',
  import: 'default',
});

/**
 * 键 → 产物 URL。缺键回 null 让调用方走回退（场景图 / CSS / 纯纸面），
 * 同时记一次"美术包漏项"计数（方向四）：缺图在线上是静默的，只有计数能暴露。
 */
function resolveFrom(sources: Record<string, string>, key: string, dir: string): string | null {
  const match = Object.entries(sources).find(([path]) => path.endsWith(`/${dir}/${key}.webp`));
  if (match) return match[1];
  obsCount('art.missing', { reason: 'resolve-null', key });
  return null;
}

export function resolveUiBanner(key: UiBannerKey): string | null {
  return resolveFrom(bannerSources, key, 'banner');
}

export function resolveUiEmpty(key: UiEmptyKey): string | null {
  return resolveFrom(emptySources, key, 'empty');
}

export function resolveUiIcon(key: UiIconKey): string | null {
  return resolveFrom(iconSources, key, 'icon');
}

export function resolveUiSample(key: UiSampleKey): string | null {
  return resolveFrom(iconSources, key, 'icon');
}

export function resolveUiStage(key: UiStageKey): string | null {
  return resolveFrom(stageSources, key, 'stage');
}

const fxCache = new Map<UiFxEvent, Promise<string[]>>();

/** 返回按帧序排列的 9 帧 URL；缺帧直接回空数组，调用方走无图回退。 */
export function loadUiFxFrames(event: UiFxEvent): Promise<string[]> {
  const cached = fxCache.get(event);
  if (cached) return cached;
  const sheet = UI_FX_SHEETS[event];
  const loaders: Array<Promise<string | undefined>> = [];
  for (let n = 1; n <= sheet.frameCount; n += 1) {
    const suffix = `/${event}/${event}_${String(n).padStart(2, '0')}.webp`;
    const loader = Object.entries(fxFrameLoaders).find(([path]) => path.endsWith(suffix))?.[1];
    loaders.push(loader ? loader().catch(() => undefined) : Promise.resolve(undefined));
  }
  const frames = Promise.all(loaders).then((urls) => {
    const list = urls.filter((url): url is string => typeof url === 'string');
    if (list.length === sheet.frameCount) {
      // 仅成功入缓存：失败（断网首刷）不留空数组占位，联网恢复后可重试。
      fxCache.set(event, Promise.resolve(list));
      return list;
    }
    // 缺帧一律整组回空（调用方走无图回退），并计数：半套帧比没帧更难查。
    obsCount('art.missing', {
      reason: 'frames-missing',
      key: event,
      message: `${list.length}/${sheet.frameCount}`,
    });
    return [];
  });
  return frames;
}
