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
  // ── 批次 world_20261204（生图需求总表 P0：世界地图 / 地点类型 / 战斗背景 / 敌人立绘）──
  front_world_map: front('front_world_map', '九州舆图', '图', 1600, 900, 'banner'),
  front_kind_sect: front('front_kind_sect', '宗门山门', '门', 1320, 570, 'banner'),
  front_kind_market: front('front_kind_market', '修真坊市', '市', 1320, 570, 'banner'),
  front_kind_village: front('front_kind_village', '凡人村落', '村', 1320, 570, 'banner'),
  front_kind_cave: front('front_kind_cave', '洞天福地', '洞', 1320, 570, 'banner'),
  front_kind_dungeon_gate: front('front_kind_dungeon_gate', '秘境入口', '秘', 1320, 570, 'banner'),
  front_kind_ruin: front('front_kind_ruin', '上古遗迹', '迹', 1320, 570, 'banner'),
  front_kind_danger: front('front_kind_danger', '妖兽险地', '险', 1320, 570, 'banner'),
  front_combat_cave: front('front_combat_cave', '洞窟战场', '窟', 1600, 960, 'banner'),
  front_combat_ruin: front('front_combat_ruin', '遗迹战场', '阵', 1600, 960, 'banner'),
  front_combat_snow: front('front_combat_snow', '雪原战场', '雪', 1600, 960, 'banner'),
  front_combat_volcano: front('front_combat_volcano', '炎脉战场', '炎', 1600, 960, 'banner'),
  front_foe_sword_low: front('front_foe_sword_low', '低阶剑修', '剑', 512, 768, 'portrait'),
  front_foe_spell_mid: front('front_foe_spell_mid', '中阶法修', '法', 512, 768, 'portrait'),
  front_foe_beast_low: front('front_foe_beast_low', '低阶妖兽', '兽', 512, 768, 'portrait'),
  front_foe_ghost_mid: front('front_foe_ghost_mid', '中阶诡修', '诡', 512, 768, 'portrait'),
  front_boss_secret: front('front_boss_secret', '秘境古妖王', '王', 512, 768, 'portrait'),
  // ── 批次 world_ext_20261205（遗迹场景 / 遗迹守卫 / 战兽 / 事件插画；规格见 art/pipeline/specs/world-ext.json）──
  front_ruin_yaowang_gu: front('front_ruin_yaowang_gu', '药王谷遗址', '药', 1320, 570, 'banner'),
  front_ruin_jianzhong: front('front_ruin_jianzhong', '北原剑冢', '剑', 1320, 570, 'banner'),
  front_ruin_guixu: front('front_ruin_guixu', '归墟水眼', '墟', 1320, 570, 'banner'),
  front_ruin_tianji_ta: front('front_ruin_tianji_ta', '天机残塔', '塔', 1320, 570, 'banner'),
  front_ruin_leiyuan: front('front_ruin_leiyuan', '雷渊古台', '雷', 1320, 570, 'banner'),
  front_ruin_xuehe: front('front_ruin_xuehe', '血河古渡', '渡', 1320, 570, 'banner'),
  front_ruin_taixu_gong: front('front_ruin_taixu_gong', '太虚残宫', '虚', 1320, 570, 'banner'),
  front_ruin_guard_yaowang_gu: front(
    'front_ruin_guard_yaowang_gu',
    '药王谷枯骨',
    '骨',
    512,
    768,
    'portrait',
  ),
  front_ruin_guard_jianzhong: front(
    'front_ruin_guard_jianzhong',
    '剑冢守剑人',
    '守',
    512,
    768,
    'portrait',
  ),
  front_ruin_guard_guixu: front('front_ruin_guard_guixu', '水眼人形', '水', 512, 768, 'portrait'),
  front_ruin_guard_tianji_ta: front(
    'front_ruin_guard_tianji_ta',
    '天机铜人',
    '铜',
    512,
    768,
    'portrait',
  ),
  front_ruin_guard_leiyuan: front(
    'front_ruin_guard_leiyuan',
    '雷渊石俑',
    '俑',
    512,
    768,
    'portrait',
  ),
  front_ruin_guard_xuehe: front('front_ruin_guard_xuehe', '血河船夫', '篙', 512, 768, 'portrait'),
  front_ruin_guard_taixu_gong: front(
    'front_ruin_guard_taixu_gong',
    '太虚朝服人',
    '请',
    512,
    768,
    'portrait',
  ),
  front_beast_huyao: front('front_beast_huyao', '狐妖', '狐', 512, 512, 'square'),
  front_beast_jiaolong: front('front_beast_jiaolong', '蛟', '蛟', 512, 512, 'square'),
  front_beast_shixiong: front('front_beast_shixiong', '石熊', '熊', 512, 512, 'square'),
  front_beast_yanque: front('front_beast_yanque', '焰雀', '雀', 512, 512, 'square'),
  front_beast_xuangui: front('front_beast_xuangui', '玄龟', '龟', 512, 512, 'square'),
  front_beast_leiying: front('front_beast_leiying', '雷鹰', '鹰', 512, 512, 'square'),
  front_event_by_ghost_borrow: front(
    'front_event_by_ghost_borrow',
    '鬼修借体',
    '影',
    1320,
    570,
    'banner',
  ),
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
  // P3（§4.1）：既有场景旧 jpg 接线。横幅 1320×570，衬底 1600×900。
  break_0: {
    filename: 'break_0',
    alt: '凡尘破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  break_1: {
    filename: 'break_1',
    alt: '炼气破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  break_2: {
    filename: 'break_2',
    alt: '筑基破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  break_3: {
    filename: 'break_3',
    alt: '金丹破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  break_4: {
    filename: 'break_4',
    alt: '元婴破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  break_5: {
    filename: 'break_5',
    alt: '化神破境',
    mark: '破',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  trib_lei: {
    filename: 'trib_lei',
    alt: '雷劫',
    mark: '雷',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  trib_shui: {
    filename: 'trib_shui',
    alt: '水劫',
    mark: '水',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  trib_huo: {
    filename: 'trib_huo',
    alt: '火劫',
    mark: '火',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  trib_feng: {
    filename: 'trib_feng',
    alt: '风劫',
    mark: '风',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  trib_gu: {
    filename: 'trib_gu',
    alt: '蛊劫',
    mark: '蛊',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  end_ascend: {
    filename: 'end_ascend',
    alt: '登仙结局',
    mark: '仙',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_daotai: {
    filename: 'end_daotai',
    alt: '道胎结局',
    mark: '胎',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_guowei: {
    filename: 'end_guowei',
    alt: '果位结局',
    mark: '果',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_zhenjun: {
    filename: 'end_zhenjun',
    alt: '法相归位结局',
    mark: '相',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_shizun: {
    filename: 'end_shizun',
    alt: '世尊结局',
    mark: '尊',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_xianzun: {
    filename: 'end_xianzun',
    alt: '仙尊结局',
    mark: '尊',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_modao: {
    filename: 'end_modao',
    alt: '魔道至尊结局',
    mark: '魔',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_xiaoyao: {
    filename: 'end_xiaoyao',
    alt: '逍遥结局',
    mark: '遥',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_reinc: {
    filename: 'end_reinc',
    alt: '百世书结局',
    mark: '世',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_sit: {
    filename: 'end_sit',
    alt: '坐化结局',
    mark: '化',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_daohua: {
    filename: 'end_daohua',
    alt: '道化结局',
    mark: '道',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  end_fall: {
    filename: 'end_fall',
    alt: '陨落结局',
    mark: '陨',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  pillar_0: {
    filename: 'pillar_0',
    alt: '香火柱·一',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_1: {
    filename: 'pillar_1',
    alt: '香火柱·二',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_2: {
    filename: 'pillar_2',
    alt: '香火柱·三',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_3: {
    filename: 'pillar_3',
    alt: '香火柱·四',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_4: {
    filename: 'pillar_4',
    alt: '香火柱·五',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_5: {
    filename: 'pillar_5',
    alt: '香火柱·六',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_6: {
    filename: 'pillar_6',
    alt: '香火柱·七',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  pillar_7: {
    filename: 'pillar_7',
    alt: '香火柱·八',
    mark: '柱',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  zhou_qingyue: {
    filename: 'zhou_qingyue',
    alt: '青月州',
    mark: '青',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  zhou_nanyue: {
    filename: 'zhou_nanyue',
    alt: '南岳州',
    mark: '南',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  zhou_xisha: {
    filename: 'zhou_xisha',
    alt: '西煞州',
    mark: '西',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  zhou_beiyuan: {
    filename: 'zhou_beiyuan',
    alt: '北原州',
    mark: '北',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  zhou_zhongzhou: {
    filename: 'zhou_zhongzhou',
    alt: '中州',
    mark: '中',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  cave: {
    filename: 'cave',
    alt: '福地洞天',
    mark: '洞',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  sect: {
    filename: 'sect',
    alt: '宗门大殿',
    mark: '宗',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  market: {
    filename: 'market',
    alt: '坊市街景',
    mark: '市',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  temple: {
    filename: 'temple',
    alt: '家祠香火',
    mark: '祠',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  dongtian: {
    filename: 'dongtian',
    alt: '洞天福地',
    mark: '天',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
  dying: {
    filename: 'dying',
    alt: '油尽灯枯',
    mark: '灯',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  over: {
    filename: 'over',
    alt: '此世落幕',
    mark: '终',
    width: 1600,
    height: 900,
    shape: 'banner',
  },
  wild: {
    filename: 'wild',
    alt: '山野历练',
    mark: '野',
    width: 1320,
    height: 570,
    shape: 'banner',
  },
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
  '../../../art/scenes/{natal_*,tx_*,artifact_*,front_*,break_*,pillar_*,trib_*,end_*,zhou_*,cave,sect,market,temple,dongtian,dying,over,wild}.{avif,webp,png,jpeg,jpg}',
  { query: '?url', import: 'default', eager: true },
);

function findSceneSource(filename: string): string | null {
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
    findSceneSource(definitions[key].filename),
  ]),
) as Record<SceneAssetKey, string | null>;

export function hasSceneSource(key: SceneAssetKey): boolean {
  return sceneLoaders[key] !== null;
}

/** 单图缺失或网络失败只回退该图，不阻断游戏模块加载。 */
export async function resolveSceneAsset(key: SceneAssetKey): Promise<ResolvedSceneAsset> {
  return { ...SCENE_ASSETS[key], src: sceneLoaders[key] };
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

/* ===== 批次 world_ext_20261205：遗迹 / 守卫 / 战兽 / 事件插画映射。缺图一律回 null，由调用方回退。 ===== */

const ruinScenes: Record<string, SceneAssetKey> = {
  yaowang_gu: 'front_ruin_yaowang_gu',
  jianzhong: 'front_ruin_jianzhong',
  guixu: 'front_ruin_guixu',
  tianji_ta: 'front_ruin_tianji_ta',
  leiyuan: 'front_ruin_leiyuan',
  xuehe: 'front_ruin_xuehe',
  taixu_gong: 'front_ruin_taixu_gong',
};

const ruinGuardScenes: Record<string, SceneAssetKey> = {
  yaowang_gu: 'front_ruin_guard_yaowang_gu',
  jianzhong: 'front_ruin_guard_jianzhong',
  guixu: 'front_ruin_guard_guixu',
  tianji_ta: 'front_ruin_guard_tianji_ta',
  leiyuan: 'front_ruin_guard_leiyuan',
  xuehe: 'front_ruin_guard_xuehe',
  taixu_gong: 'front_ruin_guard_taixu_gong',
};

const beastScenes: Record<string, SceneAssetKey> = {
  huyao: 'front_beast_huyao',
  jiaolong: 'front_beast_jiaolong',
  shixiong: 'front_beast_shixiong',
  yanque: 'front_beast_yanque',
  xuangui: 'front_beast_xuangui',
  leiying: 'front_beast_leiying',
};

const eventScenes: Record<string, SceneAssetKey> = {
  byGhostBorrow: 'front_event_by_ghost_borrow',
};

/** 遗迹场景（RUIN_SITES.id）。 */
export function ruinSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(ruinScenes, value) ? ruinScenes[value]! : null;
}

/** 遗迹守卫立绘（RUIN_SITES.id）。 */
export function ruinGuardSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(ruinGuardScenes, value) ? ruinGuardScenes[value]! : null;
}

/** 战兽立绘（BEAST_STOCK.id）。 */
export function beastSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(beastScenes, value) ? beastScenes[value]! : null;
}

/** 事件 / 奇遇专属插画（EVENTS.id / ENCOUNTERS.id）。未配图回 null，调用方回退州图或类型图。 */
export function eventSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(eventScenes, value) ? eventScenes[value]! : null;
}

/* ===== P3（§4.1）：旧场景映射。键不存在或越界一律回 null，由调用方回退。 ===== */

const tribScenes: Record<string, SceneAssetKey> = {
  lei: 'trib_lei',
  shui: 'trib_shui',
  huo: 'trib_huo',
  feng: 'trib_feng',
  gu: 'trib_gu',
};

const endingScenes: Record<string, SceneAssetKey> = {
  ascend: 'end_ascend',
  daotai: 'end_daotai',
  guowei: 'end_guowei',
  zhenjun: 'end_zhenjun',
  shizun: 'end_shizun',
  xianzun: 'end_xianzun',
  modao: 'end_modao',
  xiaoyao: 'end_xiaoyao',
  reinc: 'end_reinc',
  sit: 'end_sit',
  daohua: 'end_daohua',
  fall: 'end_fall',
};

const regionScenes: Record<string, SceneAssetKey> = {
  qingyue: 'zhou_qingyue',
  nanyue: 'zhou_nanyue',
  xisha: 'zhou_xisha',
  beiyuan: 'zhou_beiyuan',
  zhongzhou: 'zhou_zhongzhou',
};

/** 破境弹窗横幅：按境界序（0-5）选图，越界取最高阶。 */
export function breakSceneKey(realmIndex: unknown): SceneAssetKey | null {
  const index = Math.trunc(Number(realmIndex ?? 0));
  if (!Number.isFinite(index) || index < 0) return null;
  return `break_${Math.min(index, 5)}` as SceneAssetKey;
}

export function tribSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(tribScenes, value) ? tribScenes[value]! : null;
}

/** 结局卡横幅：正道誓/魔道决无专图，回 null 由调用方兜底。 */
export function endingSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(endingScenes, value) ? endingScenes[value]! : null;
}

/** 香火柱衬底：按柱位（0-7）选图，越界取最高柱。 */
export function pillarSceneKey(pos: unknown): SceneAssetKey | null {
  const index = Math.trunc(Number(pos ?? 0));
  if (!Number.isFinite(index) || index < 0) return null;
  return `pillar_${Math.min(index, 7)}` as SceneAssetKey;
}

export function regionSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(regionScenes, value) ? regionScenes[value]! : null;
}
