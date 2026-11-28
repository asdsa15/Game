export type SceneShape = 'square' | 'banner' | 'portrait';

interface SceneDefinition {
  filename: string;
  alt: string;
  mark: string;
  width: number;
  height: number;
  shape: SceneShape;
}

function front(
  filename: string,
  alt: string,
  mark: string,
  width: number,
  height: number,
  shape: SceneShape,
): SceneDefinition {
  return { filename, alt, mark, width, height, shape };
}

const frontendDefinitions = {
  front_cover_main: front('front_cover_main', '问道长生封面', '道', 1600, 800, 'banner'),
  front_scene_dongfu: front('front_scene_dongfu', '灵机洞府', '府', 1600, 800, 'banner'),
  front_scene_fangshi: front('front_scene_fangshi', '修真坊市', '市', 1600, 800, 'banner'),
  front_scene_leijie_jing: front('front_scene_leijie_jing', '雷劫境', '劫', 1600, 800, 'banner'),
  front_scene_huanxin_jing: front('front_scene_huanxin_jing', '幻心境', '心', 1600, 800, 'banner'),
  front_scene_xianmeng_hunyuan: front(
    'front_scene_xianmeng_hunyuan',
    '仙盟大殿',
    '盟',
    1600,
    800,
    'banner',
  ),
  front_scene_chuancheng_mijing: front(
    'front_scene_chuancheng_mijing',
    '传承秘境',
    '传',
    1600,
    800,
    'banner',
  ),
  front_scene_lingyao_yuan: front('front_scene_lingyao_yuan', '灵药园', '药', 1600, 800, 'banner'),
  front_scene_youming_xueyuan: front(
    'front_scene_youming_xueyuan',
    '幽冥血渊',
    '冥',
    1600,
    800,
    'banner',
  ),
  front_scene_liandan_fang: front('front_scene_liandan_fang', '炼丹房', '丹', 1600, 800, 'banner'),
  front_dungeon_yaowang: front(
    'front_dungeon_yaowang',
    '药王谷百毒药圃',
    '药',
    1600,
    900,
    'banner',
  ),
  front_dungeon_yaowang_boss: front(
    'front_dungeon_yaowang_boss',
    '丹炉毒灵',
    '毒',
    512,
    768,
    'portrait',
  ),
  front_dungeon_jianzhong: front(
    'front_dungeon_jianzhong',
    '北原剑冢万剑归冢',
    '剑',
    1600,
    900,
    'banner',
  ),
  front_dungeon_jianzhong_boss: front(
    'front_dungeon_jianzhong_boss',
    '无鞘剑守',
    '守',
    512,
    768,
    'portrait',
  ),
  front_dungeon_guixu: front('front_dungeon_guixu', '归墟水眼倒天河窟', '水', 1600, 900, 'banner'),
  front_dungeon_guixu_boss: front(
    'front_dungeon_guixu_boss',
    '倒悬水灵',
    '灵',
    512,
    768,
    'portrait',
  ),
  front_character_protagonist: front(
    'front_character_protagonist',
    '坚韧散修',
    '修',
    512,
    768,
    'portrait',
  ),
  front_character_sword_immortal: front(
    'front_character_sword_immortal',
    '剑尊',
    '剑',
    512,
    768,
    'portrait',
  ),
  front_character_demon_lord: front(
    'front_character_demon_lord',
    '魔尊',
    '魔',
    512,
    768,
    'portrait',
  ),
  front_character_medicine_immortal: front(
    'front_character_medicine_immortal',
    '药仙',
    '药',
    512,
    768,
    'portrait',
  ),
  front_character_demon_emperor: front(
    'front_character_demon_emperor',
    '妖皇',
    '妖',
    512,
    768,
    'portrait',
  ),
  front_character_sect_master: front(
    'front_character_sect_master',
    '掌门长老',
    '长',
    512,
    768,
    'portrait',
  ),
  front_character_taoist_child: front(
    'front_character_taoist_child',
    '道童',
    '童',
    512,
    768,
    'portrait',
  ),
  front_character_demon_general: front(
    'front_character_demon_general',
    '魔将',
    '将',
    512,
    768,
    'portrait',
  ),
  front_character_sword_demon: front(
    'front_character_sword_demon',
    '剑魔',
    '煞',
    512,
    768,
    'portrait',
  ),
  front_character_nine_infant: front(
    'front_character_nine_infant',
    '九婴',
    '婴',
    512,
    768,
    'portrait',
  ),
  front_character_herb_spirit: front(
    'front_character_herb_spirit',
    '药灵',
    '灵',
    512,
    768,
    'portrait',
  ),
  front_character_sword_spirit: front(
    'front_character_sword_spirit',
    '剑灵',
    '魄',
    512,
    768,
    'portrait',
  ),
  front_hero_sword: front('front_hero_sword', '御剑修士', '侠', 512, 768, 'portrait'),
  front_foe_demon: front('front_foe_demon', '魔道强敌', '煞', 512, 768, 'portrait'),
  front_moment_breakthrough: front(
    'front_moment_breakthrough',
    '破境雷光',
    '破',
    512,
    768,
    'portrait',
  ),
  front_moment_combat: front('front_moment_combat', '仙侠战场', '战', 1600, 960, 'banner'),
  front_moment_create: front('front_moment_create', '问法残碑', '问', 1600, 900, 'banner'),
  front_moment_ascend: front('front_moment_ascend', '天门飞升', '升', 1600, 900, 'banner'),
  front_wuxing_jin: front('front_wuxing_jin', '五行金图腾', '金', 320, 320, 'square'),
  front_wuxing_shui: front('front_wuxing_shui', '五行水图腾', '水', 320, 320, 'square'),
  front_wuxing_mu: front('front_wuxing_mu', '五行木图腾', '木', 320, 320, 'square'),
  front_wuxing_huo: front('front_wuxing_huo', '五行火图腾', '火', 320, 320, 'square'),
  front_wuxing_tu: front('front_wuxing_tu', '五行土图腾', '土', 320, 320, 'square'),
} as const satisfies Record<string, SceneDefinition>;

/** 稳定 key 与文件名分离：素材后补、扩展名变化或暂时缺图都不影响调用方。 */
const definitions = {
  natal_sword: {
    filename: 'natal_sword',
    alt: '本命飞剑',
    mark: '剑',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_seal: {
    filename: 'natal_seal',
    alt: '本命法印',
    mark: '印',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_mirror: {
    filename: 'natal_mirror',
    alt: '本命宝镜',
    mark: '镜',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_bell: {
    filename: 'natal_bell',
    alt: '本命神钟',
    mark: '钟',
    width: 768,
    height: 768,
    shape: 'square',
  },
  natal_banner: {
    filename: 'natal_banner',
    alt: '本命魂幡',
    mark: '幡',
    width: 768,
    height: 768,
    shape: 'square',
  },
  tx_di: {
    filename: 'tx_di',
    alt: '残碑问法',
    mark: '碑',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_di2: {
    filename: 'tx_di2',
    alt: '雨中送伞人',
    mark: '伞',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_tian: {
    filename: 'tx_tian',
    alt: '洞天传音',
    mark: '音',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_tian2: {
    filename: 'tx_tian2',
    alt: '雪中授剑',
    mark: '雪',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  tx_xian: {
    filename: 'tx_xian',
    alt: '太阴垂照',
    mark: '月',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  artifact_jiuzhuan: {
    filename: 'artifact_jiuzhuan',
    alt: '九转飞剑',
    mark: '九',
    width: 640,
    height: 640,
    shape: 'square',
  },
  artifact_taiyin: {
    filename: 'artifact_taiyin',
    alt: '太阴宝鉴',
    mark: '阴',
    width: 640,
    height: 640,
    shape: 'square',
  },
  artifact_wanling: {
    filename: 'artifact_wanling',
    alt: '万灵幡',
    mark: '灵',
    width: 640,
    height: 640,
    shape: 'square',
  },
  ...frontendDefinitions,
} as const satisfies Record<string, SceneDefinition>;

export type SceneAssetKey = keyof typeof definitions;

export interface SceneAsset extends SceneDefinition {
  key: SceneAssetKey;
}

export interface ResolvedSceneAsset extends SceneAsset {
  src: string | null;
}

const extensions = ['avif', 'webp', 'png', 'jpeg', 'jpg'] as const;
const sceneModules = import.meta.glob<string>(
  '../../../art/scenes/{natal_*,tx_*,artifact_*,front_*}.{avif,webp,png,jpeg,jpg}',
  { query: '?url', import: 'default' },
);

function findSceneLoader(filename: string): (() => Promise<string>) | null {
  const entries = Object.entries(sceneModules);
  for (const extension of extensions) {
    const suffix = `/${filename}.${extension}`;
    const match = entries.find(([path]) => path.endsWith(suffix));
    if (match) return match[1];
  }
  return null;
}

export const SCENE_ASSETS = Object.fromEntries(
  (Object.keys(definitions) as SceneAssetKey[]).map((key) => [key, { key, ...definitions[key] }]),
) as Record<SceneAssetKey, SceneAsset>;

const sceneLoaders = Object.fromEntries(
  (Object.keys(definitions) as SceneAssetKey[]).map((key) => [
    key,
    findSceneLoader(definitions[key].filename),
  ]),
) as Record<SceneAssetKey, (() => Promise<string>) | null>;

export function hasSceneSource(key: SceneAssetKey): boolean {
  return sceneLoaders[key] !== null;
}

/** 单图缺失或网络失败只回退该图，不阻断游戏模块加载。 */
export async function resolveSceneAsset(key: SceneAssetKey): Promise<ResolvedSceneAsset> {
  const loader = sceneLoaders[key];
  if (!loader) return { ...SCENE_ASSETS[key], src: null };
  try {
    return { ...SCENE_ASSETS[key], src: await loader() };
  } catch {
    return { ...SCENE_ASSETS[key], src: null };
  }
}

export const CORE_ARTIFACT_SCENES = {
  jiuzhuan: 'artifact_jiuzhuan',
  taiyinBao: 'artifact_taiyin',
  wanlingfan: 'artifact_wanling',
} as const satisfies Record<string, SceneAssetKey>;

export const CORE_ARTIFACT_IDS = Object.keys(CORE_ARTIFACT_SCENES) as Array<
  keyof typeof CORE_ARTIFACT_SCENES
>;

const natalScenes: Record<string, SceneAssetKey> = {
  sword: 'natal_sword',
  seal: 'natal_seal',
  mirror: 'natal_mirror',
  bell: 'natal_bell',
  banner: 'natal_banner',
};

const transmissionScenes: Record<string, SceneAssetKey> = {
  tx_di: 'tx_di',
  tx_di2: 'tx_di2',
  tx_tian: 'tx_tian',
  tx_tian2: 'tx_tian2',
  tx_xian: 'tx_xian',
};

const wuxingScenes: Record<string, SceneAssetKey> = {
  metal: 'front_wuxing_jin',
  water: 'front_wuxing_shui',
  wood: 'front_wuxing_mu',
  fire: 'front_wuxing_huo',
  earth: 'front_wuxing_tu',
};

const dungeonScenes: Record<string, SceneAssetKey> = {
  yaowang_gu: 'front_dungeon_yaowang',
  jianzhong: 'front_dungeon_jianzhong',
  guixu: 'front_dungeon_guixu',
};

const dungeonBossScenes: Record<string, SceneAssetKey> = {
  yaowang_gu: 'front_dungeon_yaowang_boss',
  jianzhong: 'front_dungeon_jianzhong_boss',
  guixu: 'front_dungeon_guixu_boss',
};

function pendingId(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' ? row.id : '';
}

export function natalSceneKey(form: unknown): SceneAssetKey {
  const value = String(form ?? '');
  return Object.hasOwn(natalScenes, value) ? natalScenes[value]! : 'natal_sword';
}

export function transmissionSceneKey(value: unknown): SceneAssetKey | null {
  const id = pendingId(value);
  return Object.hasOwn(transmissionScenes, id) ? transmissionScenes[id]! : null;
}

export function artifactSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(CORE_ARTIFACT_SCENES, value)
    ? CORE_ARTIFACT_SCENES[value as keyof typeof CORE_ARTIFACT_SCENES]
    : null;
}

export function wuxingSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(wuxingScenes, value) ? wuxingScenes[value]! : null;
}

export function dungeonSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(dungeonScenes, value) ? dungeonScenes[value]! : null;
}

export function dungeonBossSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(dungeonBossScenes, value) ? dungeonBossScenes[value]! : null;
}
