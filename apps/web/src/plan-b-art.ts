/** 方案 B 图片键注册表：组件只消费稳定键，不猜测生成目录或修订版本。 */
import { runtimeContent } from '@wendao/content';
import { resolveSceneAsset, SCENE_ASSETS } from './scene-loader';
import type { SceneAssetKey } from './scene-assets.generated';
const modules = import.meta.glob<string>(
  '../../../art/plan-b/{spirits,npcs,celestial,skills,badges,cave,cave_map,cave_vortex,realms,totems,achievements,shentong,combos,spirit_combos,cave_foundations,cave_facilities,cave_plants}/*.jpg',
  {
    query: '?url',
    import: 'default',
    eager: true,
  },
);

const assets = new Map<string, string>();
for (const [path, url] of Object.entries(modules)) {
  const match = path.match(
    /\/plan-b\/(?:spirits|npcs|celestial|skills|badges|cave|cave_map|cave_vortex|realms|totems|achievements|shentong|combos|spirit_combos|cave_foundations|cave_facilities|cave_plants)\/([^/]+)\.jpg$/,
  );
  if (match) assets.set(match[1]!, url);
}

const SAFE_KEY = /^[a-z][a-zA-Z0-9_]*$/;

/** 图片缺失时返回 null，由调用方显示文字回退，不阻塞游戏。 */
export async function resolvePlanBArt(key: string): Promise<string | null> {
  if (!SAFE_KEY.test(key)) return null;
  // D3 起人物/场景立绘走 scenes 管线注册键（front_npc_* / front_place_* 等），优先查注册表。
  if (Object.hasOwn(SCENE_ASSETS, key)) {
    const resolved = await resolveSceneAsset(key as SceneAssetKey);
    return resolved.src;
  }
  return assets.get(key) ?? null;
}

export function hasPlanBArt(key: string): boolean {
  return SAFE_KEY.test(key) && assets.has(key);
}

export function spiritArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `spirit_${id}` : null;
}

export function npcArtKey(id: string): string | null {
  if (!SAFE_KEY.test(id)) return null;
  // D3 起旧 19 位中 6 人的立绘升级为 scenes 注册键（front_npc_*），注册键优先于 plan-b jpg。
  return Object.hasOwn(SCENE_ASSETS, `front_npc_${id}`) ? `front_npc_${id}` : `npc_${id}`;
}

export function skillArtKey(id: string): string | null {
  if (!SAFE_KEY.test(id)) return null;
  return `skill_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}`;
}

export function titleArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `bdg_${id}` : null;
}

const CAVE_GRADE_KEYS = [
  'cave_grade_lower',
  'cave_grade_upper',
  'cave_grade_exalted',
  'cave_grade_special',
] as const;

export function caveGradeArtKey(grade: number): string | null {
  return Number.isInteger(grade) ? (CAVE_GRADE_KEYS[grade] ?? null) : null;
}

export function caveMapArtKey(): string {
  return 'cave_map_base';
}

export function caveVortexArtKey(): string {
  return 'cave_foundation_vortex';
}

const REALM_KEYS = ['taixi', 'lianqi', 'zhuji', 'zifu', 'jindan', 'daotai'] as const;

export function realmArtKey(gender: string, realm: number): string | null {
  if (!Number.isInteger(realm)) return null;
  const key = REALM_KEYS[realm];
  if (!key) return null;
  if (gender === '男') return `ava_nan_${key}`;
  if (gender === '女') return `ava_nv_${key}`;
  return null;
}

export function totemArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `tot_${id}` : null;
}

export const PLAN_B_TOTEMS = [
  { id: 'an', name: '暗影' },
  { id: 'bing', name: '冰魄' },
  { id: 'du', name: '毒瘴' },
  { id: 'feng', name: '风灵' },
  { id: 'guang', name: '明光' },
  { id: 'gushou', name: '古兽' },
  { id: 'hun', name: '幽魂' },
  { id: 'jian', name: '剑意' },
  { id: 'lei', name: '雷霆' },
  { id: 'lv', name: '青木' },
  { id: 'xue', name: '血煞' },
] as const;

export function comboArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `combo_${id}` : null;
}

export function spiritComboArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `spirit_${id}` : null;
}

export function caveFoundationArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `foundation_${id}` : null;
}

export function caveFacilityArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `cave_${id}` : null;
}

export function cavePlantArtKey(id: string): string | null {
  return SAFE_KEY.test(id) ? `plant_${id}` : null;
}

const ACHIEVEMENT_CLASS_IDS: Record<string, string[]> = {
  dao_realm: [
    'dao_start',
    'dao_taixi',
    'dao_lianqi',
    'dao_zhuji',
    'dao_zifu',
    'dao_jindan',
    'dao_daotai',
    'dao_4yin',
  ],
  dao_ascend: ['dao_ascend', 'dao_alone'],
  dao_authority: ['dao_lu', 'dao_lu2', 'dao_shentong', 'dao_guowei', 'dao_zheng', 'dao_zhi'],
  shen_pillars: ['shen_1', 'shen_5', 'shen_8'],
  shen_worship: ['shen_folks', 'shen_qian'],
  craft_dan: ['art_first', 'art_zhong', 'art_shang', 'art_ji', 'art_9', 'art_100'],
  craft_fourarts: ['art_all', 'art_fu10', 'art_zhen', 'art_master'],
  craft_trade: ['art_sell1', 'art_1000', 'art_3000', 'art_auct', 'art_black'],
  war_survival: [
    'war_first',
    'war_over',
    'war_escape',
    'war_one',
    'war_20',
    'war_hold',
    'war_nopill',
  ],
  war_conquest: ['war_king', 'war_miao', 'war_ji', 'war_master', 'war_zhenjun'],
  ren_bond: [
    'ren_first',
    'ren_zhi',
    'ren_daolv',
    'ren_tu',
    'ren_song',
    'ren_100y',
    'ren_talk100',
    'ren_all',
  ],
  ren_rift: ['ren_enemy', 'ren_hu'],
  shi_join: ['shi_join', 'shi_zhen', 'shi_feng', 'shi_leave'],
  shi_found: ['shi_found', 'shi_clan', 'shi_bigclan', 'shi_both'],
  shi_fame: ['shi_fame300', 'shi_fame800'],
  mi_wander: ['mi_first', 'mi_12', 'mi_gate', 'mi_9zhou'],
  mi_treasure: ['mi_book2', 'mi_book4', 'mi_relic'],
  guo_fall: [
    'guo_first',
    'guo_same',
    'guo_crush',
    'guo_hunger',
    'guo_sit',
    'guo_yi',
    'guo_pill3',
    'guo_zifu',
  ],
  guo_karma: ['guo_karma300', 'guo_fanren', 'guo_xueji', 'guo_daohua'],
  guo_legacy: ['guo_miao', 'guo_reinc', 'guo_lu', 'guo_quan', 'guo_lonely', 'guo_never'],
  ach_survival: ['ach_edge', 'ach_zero', 'ach_survive', 'ach_nopill', 'ach_king3'],
  ach_identity: ['ach_tu', 'ach_both1', 'ach_dt', 'ach_name', 'ach_pure', 'ach_reverse'],
  ach_longevity: ['ach_white', 'ach_old'],
  ach_mystery: ['ach_empty', 'ach_1gf'],
};
const achievementClass = new Map(
  Object.entries(ACHIEVEMENT_CLASS_IDS).flatMap(([key, ids]) =>
    ids.map((id) => [id, key] as const),
  ),
);

export function achievementArtKey(id: string): string | null {
  const key = achievementClass.get(id);
  return key ? `ach_${key}` : null;
}

const SHENTONG_GROUP_ART: Record<string, string> = {
  太阳: 'st_solar',
  少阳: 'st_solar',
  明阳: 'st_solar',
  太阴: 'st_lunar',
  少阴: 'st_lunar',
  厥阴: 'st_lunar',
  兑金: 'st_metal_blade',
  逍金: 'st_metal_blade',
  齐金: 'st_metal_blade',
  库金: 'st_metal_forge',
  庚金: 'st_metal_forge',
  正木: 'st_wood_vine',
  集木: 'st_wood_vine',
  角木: 'st_wood_vine',
  保木: 'st_wood_renew',
  更木: 'st_wood_renew',
  坎水: 'st_water_current',
  合水: 'st_water_current',
  渌水: 'st_water_current',
  府水: 'st_water_depth',
  牝水: 'st_water_depth',
  离火: 'st_fire_rising',
  真火: 'st_fire_rising',
  并火: 'st_fire_rising',
  牡火: 'st_fire_ember',
  灴火: 'st_fire_ember',
  艮土: 'st_earth_peak',
  戊土: 'st_earth_peak',
  青宣: 'st_earth_peak',
  归土: 'st_earth_vault',
  宝土: 'st_earth_vault',
  宣土: 'st_earth_vault',
  清炁: 'st_qi_clear',
  真炁: 'st_qi_clear',
  瑞炁: 'st_qi_clear',
  华炁: 'st_qi_clear',
  邃炁: 'st_qi_occult',
  紫炁: 'st_qi_occult',
  寒炁: 'st_qi_occult',
  晞炁: 'st_qi_occult',
  煞炁: 'st_qi_occult',
  谪炁: 'st_qi_occult',
  玄雷: 'st_thunder',
  霄雷: 'st_thunder',
  神雷: 'st_thunder',
  上仪: 'st_ritual',
  下仪: 'st_ritual',
  荒: 'st_wasteland',
  无相: 'st_formless',
};

export function shentongArtKey(name: string): string | null {
  const normalized = name.replace(/\s+/g, '');
  const groups = runtimeContent.SHENTONG as Record<string, string[]> | undefined;
  for (const [group, names] of Object.entries(groups ?? {})) {
    if (names.some((item) => item.replace(/\s+/g, '') === normalized)) {
      return SHENTONG_GROUP_ART[group.replace(/\s+/g, '')] ?? null;
    }
  }
  return SHENTONG_GROUP_ART[normalized] ?? null;
}

// TIANJIANG 内容顺序：甲、乙、丙、丁、戊、己、庚、辛、壬、癸。
const TIAN_GAN_KEYS = [
  'tian_a',
  'tian_bing',
  'tian_ding',
  'tian_wu',
  'tian_ji',
  'tian_geng',
  'tian_xin',
  'tian_ren',
  'tian_gui',
  'tian_yi',
] as const;

// DIZHA 内容顺序从寅开始；文件名按子丑寅卯常规顺序，不能直接按数组下标对应。
const DI_ZHI_KEYS = [
  'di_yin',
  'di_mao',
  'di_chen',
  'di_si',
  'di_wu',
  'di_wei',
  'di_shen',
  'di_you',
  'di_xu',
  'di_hai',
  'di_zi',
  'di_chou',
] as const;

export function celestialArtKey(kind: 'tian' | 'di', index: number): string | null {
  if (!Number.isInteger(index)) return null;
  const keys = kind === 'tian' ? TIAN_GAN_KEYS : DI_ZHI_KEYS;
  return keys[index] ?? null;
}

export const PLAN_B_ART_CELESTIAL_COUNT = TIAN_GAN_KEYS.length + DI_ZHI_KEYS.length;
