import type { SceneAssetKey, SceneDefinition, SceneShape } from './scene-assets.generated';
import {
  SCENE_ASSETS,
  hasSceneSource,
  resolveSceneAsset,
  type ResolvedSceneAsset,
  type SceneAsset,
} from './scene-loader';

export { SCENE_ASSETS, hasSceneSource, resolveSceneAsset };
export type { ResolvedSceneAsset, SceneAsset, SceneAssetKey, SceneDefinition, SceneShape };
// P0 批次七/八的布局与玩法解析器下沉至 scene-art-front.ts（file-budget），此处再导出保持消费方 import 不变。
export {
  beastFormationSceneKey,
  mapCanvasSceneKey,
  shenOfficeSceneKey,
  shenTribSceneKey,
  workbenchSceneKey,
  xiesiActArtKey,
} from './scene-art-front';

const byKey = (k: string): SceneAssetKey | null =>
  Object.hasOwn(SCENE_ASSETS, k) ? (k as SceneAssetKey) : null;

const lookup = <T extends string>(map: Record<string, T>, value: unknown): T | null =>
  Object.hasOwn(map, String(value ?? '')) ? map[String(value ?? '')]! : null;

const prefixed = (p: string, value: unknown, re = /^[a-z0-9_]+$/): SceneAssetKey | null =>
  re.test(String(value ?? '')) ? byKey(`${p}${String(value ?? '')}`) : null;

function clamped(prefix: string, raw: unknown, min: number, max: number): SceneAssetKey | null {
  const n = Math.trunc(Number(raw ?? 0));
  return Number.isFinite(n) && n >= min ? (`${prefix}${Math.min(n, max)}` as SceneAssetKey) : null;
}

export const CORE_ARTIFACT_SCENES = {
  jiuzhuan: 'artifact_jiuzhuan',
  taiyinBao: 'artifact_taiyin',
  wanlingfan: 'artifact_wanling',
} as const satisfies Record<string, SceneAssetKey>;

export const CORE_ARTIFACT_IDS = Object.keys(CORE_ARTIFACT_SCENES) as Array<
  keyof typeof CORE_ARTIFACT_SCENES
>;

const wuxingMap = { metal: 'jin', water: 'shui', wood: 'mu', fire: 'huo', earth: 'tu' };
const dungeonMap = { yaowang_gu: 'yaowang', jianzhong: 'jianzhong', guixu: 'guixu' };
const craftBannerMap = { dan: 'alchemy', qi: 'forge', fu: 'talisman', zhen: 'formation' };
const craftProductMap = { dan: 'pill', qi: 'tool', fu: 'talisman', zhen: 'tool' };
const fixedMap: Record<string, string> = {
  dongfu: 'dongfu',
  fangshi: 'fangshi',
  leijie: 'leijie_jing',
  huanxin: 'huanxin_jing',
  xianmeng: 'xianmeng_hunyuan',
  chuancheng: 'chuancheng_mijing',
  lingyao: 'lingyao_yuan',
  youming: 'youming_xueyuan',
  liandan: 'liandan_fang',
};
const SECT_DIRS = ['east', 'south', 'west', 'north'] as const;
const EVENT_THEME_COUNTS: Record<string, number> = {
  calamity: 2,
  danger: 3,
  enlighten: 2,
  hermit: 3,
  human: 3,
  market: 2,
  secret: 3,
  spirit: 3,
};
const EVENT_THEME_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/劫|雷|天谴|灾|厄/, 'calamity'],
  [/妖|魔|煞|杀|战|仇|怨|险|毒/, 'danger'],
  [/悟|参悟|道|碑|诀|讲经|授/, 'enlighten'],
  [/隐|叟|翁|樵|钓|僧|道长/, 'hermit'],
  [/市|坊|商|卖|拍|易|铺/, 'market'],
  [/秘|遗|古|墓|窟|藏|殿|塔/, 'secret'],
  [/灵|药|丹|兽|虫|泉|花/, 'spirit'],
  [/人|情|故|友|恩|托|旧/, 'human'],
];

function stableIndex(id: string, count: number): number {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash % count) + 1;
}

export const natalSceneKey = (form: unknown): SceneAssetKey =>
  byKey(`natal_${String(form ?? '')}`) ?? 'natal_sword';

export function transmissionSceneKey(value: unknown): SceneAssetKey | null {
  const obj =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const id = typeof value === 'string' ? value : obj ? String(obj.id ?? '') : '';
  return id.startsWith('tx_') ? byKey(id) : null;
}

export const artifactSceneKey = (id: unknown): SceneAssetKey | null =>
  lookup(CORE_ARTIFACT_SCENES, id);

export function wuxingSceneKey(id: unknown): SceneAssetKey | null {
  const s = lookup(wuxingMap, id);
  return s ? byKey(`front_wuxing_${s}`) : null;
}
export function dungeonSceneKey(id: unknown): SceneAssetKey | null {
  const s = lookup(dungeonMap, id);
  return s ? byKey(`front_dungeon_${s}`) : null;
}
export function dungeonBossSceneKey(id: unknown): SceneAssetKey | null {
  const s = lookup(dungeonMap, id);
  return s ? byKey(`front_dungeon_${s}_boss`) : null;
}
export function craftArtBannerKey(id: unknown): SceneAssetKey | null {
  const s = lookup(craftBannerMap, id);
  return s ? byKey(`front_craft_${s}`) : null;
}
export function craftProductSceneKey(artId: unknown, tier: unknown): SceneAssetKey | null {
  const kind = lookup(craftProductMap, artId);
  const step = { huang: 1, xuan: 2, di: 3 }[String(tier ?? '')] ?? 1;
  return kind ? byKey(`front_craft_${kind}_${step}`) : null;
}
export function sectBannerKey(): SceneAssetKey {
  return 'front_sect_center';
}
export function caveDisasterSceneKey(severity: unknown): SceneAssetKey | null {
  return clamped('front_cave_disaster_', severity, 1, 4);
}
export function ruinSceneKey(id: unknown): SceneAssetKey | null {
  return String(id ?? '').startsWith('guard_') ? null : prefixed('front_ruin_', id);
}
export function ruinGuardSceneKey(id: unknown): SceneAssetKey | null {
  return prefixed('front_ruin_guard_', id);
}
export function beastSceneKey(id: unknown): SceneAssetKey | null {
  const v = String(id ?? '');
  return v.startsWith('class_') || v.startsWith('evol_') ? null : prefixed('front_beast_', v);
}
export function eventSceneKey(id: unknown): SceneAssetKey | null {
  return String(id ?? '') === 'byGhostBorrow' ? 'front_event_by_ghost_borrow' : null;
}
export function npcExtSceneKey(id: unknown): SceneAssetKey | null {
  return prefixed('front_npc_', id);
}
export function eventArtKey(row: unknown): SceneAssetKey | null {
  const v =
    row && typeof row === 'object' && !Array.isArray(row) ? (row as Record<string, unknown>) : {};
  const id = String(v.id ?? '');
  const theme = String(v.theme ?? '');
  const tc = EVENT_THEME_COUNTS[theme] ?? 0;
  const hit =
    sceneKey(v.art) ??
    (tc ? eventThemeSceneKey(theme, v.themeIndex ?? stableIndex(id, tc)) : null) ??
    eventSceneKey(id);
  if (hit) return hit;
  const text = `${String(v.name ?? '')} ${String(v.text ?? '')} ${String(v.poem ?? '')}`;
  for (const [pat, matched] of EVENT_THEME_RULES) {
    const count = EVENT_THEME_COUNTS[matched] ?? 0;
    const key =
      pat.test(text) && count ? eventThemeSceneKey(matched, stableIndex(id, count)) : null;
    if (key) return key;
  }
  return String(v.kind ?? '') === 'xian'
    ? byKey(`front_event_fortune_${stableIndex(id, 2)}`)
    : null;
}
export function locationKindSceneKey(kind: unknown): SceneAssetKey | null {
  return prefixed('front_kind_', kind);
}
export function locationSceneKey(place: {
  id?: unknown;
  kind?: unknown;
  art?: unknown;
}): SceneAssetKey | null {
  return sceneKey(place.art) ?? placeSceneKey(place.id) ?? locationKindSceneKey(place.kind);
}
export function sectDirectionSceneKey(index: unknown): SceneAssetKey {
  const dir = SECT_DIRS[Math.trunc(Number(index ?? -1))];
  return dir ? (`front_sect_${dir}` as SceneAssetKey) : 'front_sect_center';
}
export function sectEmblemSceneKey(index: unknown): SceneAssetKey {
  const dir = SECT_DIRS[Math.trunc(Number(index ?? -1))];
  return dir ? (`front_sect_emblem_${dir}` as SceneAssetKey) : 'front_sect_emblem_center';
}
export function caveCardinalSceneKey(cardinal: unknown): SceneAssetKey | null {
  const v = String(cardinal ?? '');
  return ['east', 'south', 'west', 'north', 'center'].includes(v) ? byKey(`front_cave_${v}`) : null;
}
export function daotongSceneKey(index: unknown): SceneAssetKey {
  const step = Math.trunc(Number(index ?? 0));
  return `front_daotong_${Number.isFinite(step) && step >= 0 && step < 3 ? step + 1 : 1}` as SceneAssetKey;
}
export function transitionSceneKey(): SceneAssetKey {
  return 'front_ui_transition';
}
export function loadingSceneKey(): SceneAssetKey {
  return 'front_ui_loading';
}
export function fixedSceneKey(id: unknown): SceneAssetKey | null {
  const s = lookup(fixedMap, id);
  return s ? byKey(`front_scene_${s}`) : null;
}
export function placeSceneKey(id: unknown): SceneAssetKey | null {
  return prefixed('front_place_', id);
}
export function eventThemeSceneKey(theme: unknown, index: unknown): SceneAssetKey | null {
  const name = String(theme ?? '');
  const n = Number(index);
  const max = EVENT_THEME_COUNTS[name] ?? 0;
  return max && Number.isInteger(n) && n >= 1 && n <= max
    ? byKey(`front_event_${name}_${n}`)
    : null;
}
export const sceneKey = (name: unknown): SceneAssetKey | null => byKey(String(name ?? ''));
export const breakSceneKey = (realmIndex: unknown): SceneAssetKey | null =>
  clamped('break_', realmIndex, 0, 5);
export const tribSceneKey = (id: unknown): SceneAssetKey | null =>
  prefixed('trib_', id, /^[a-z]+$/);
export function endingSceneKey(id: unknown): SceneAssetKey | null {
  if (String(id ?? '') === 'yinsi') return 'front_ending_xieju';
  return prefixed('end_', id, /^[a-z]+$/) ?? prefixed('front_ending_', id, /^[a-z]+$/);
}
export function beastEvolSceneKey(id: unknown, stage: unknown): SceneAssetKey | null {
  const b = String(id ?? '');
  const s = String(stage ?? '');
  return /^[a-z][a-z0-9_]*$/.test(b) && /^[23]$/.test(s)
    ? byKey(`front_beast_evol_${b}_${s}`)
    : null;
}
export function tianjiangSceneKey(id: unknown): SceneAssetKey | null {
  return prefixed('front_tianjiang_', id, /^[a-z][a-z0-9_]*$/);
}
export const pillarSceneKey = (pos: unknown): SceneAssetKey | null => clamped('pillar_', pos, 0, 7);
export const regionSceneKey = (id: unknown): SceneAssetKey | null =>
  prefixed('zhou_', id, /^[a-z]+$/);
