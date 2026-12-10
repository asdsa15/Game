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
  // ── 批次 v3（规格见 art/pipeline/specs/v3.json）：敌人立绘 / 地点 / 事件主题 / 福地 / 宗门 / 制作 ──
  front_boss_cave: front('front_boss_cave', '洞窟古妖王', '王', 512, 768, 'portrait'),
  front_boss_gate: front('front_boss_gate', '山门守卫', '卫', 512, 768, 'portrait'),
  front_foe_beast_elite: front('front_foe_beast_elite', '精英妖兽', '兽', 512, 768, 'portrait'),
  front_foe_beast_high: front('front_foe_beast_high', '高阶妖兽', '兽', 512, 768, 'portrait'),
  front_foe_beast_mid: front('front_foe_beast_mid', '中阶妖兽', '兽', 512, 768, 'portrait'),
  front_foe_body_high: front('front_foe_body_high', '高阶体修', '体', 512, 768, 'portrait'),
  front_foe_body_low: front('front_foe_body_low', '低阶体修', '体', 512, 768, 'portrait'),
  front_foe_body_mid: front('front_foe_body_mid', '中阶体修', '体', 512, 768, 'portrait'),
  front_foe_demon_high: front('front_foe_demon_high', '高阶魔修', '魔', 512, 768, 'portrait'),
  front_foe_demon_low: front('front_foe_demon_low', '低阶魔修', '魔', 512, 768, 'portrait'),
  front_foe_gui_high: front('front_foe_gui_high', '高阶诡修', '诡', 512, 768, 'portrait'),
  front_foe_gui_low: front('front_foe_gui_low', '低阶诡修', '诡', 512, 768, 'portrait'),
  front_foe_gui_mid: front('front_foe_gui_mid', '中阶诡修', '诡', 512, 768, 'portrait'),
  front_foe_spell_high: front('front_foe_spell_high', '高阶法修', '法', 512, 768, 'portrait'),
  front_foe_spell_low: front('front_foe_spell_low', '低阶法修', '法', 512, 768, 'portrait'),
  front_foe_sword_high: front('front_foe_sword_high', '高阶剑修', '剑', 512, 768, 'portrait'),
  front_foe_sword_mid: front('front_foe_sword_mid', '中阶剑修', '剑', 512, 768, 'portrait'),
  front_kind_spirit_land: front('front_kind_spirit_land', '灵虫栖息地', '灵', 1320, 570, 'banner'),
  front_place_bingfeng_ruin: front(
    'front_place_bingfeng_ruin',
    '冰封遗迹',
    '冰',
    1320,
    570,
    'banner',
  ),
  front_place_chiyang_sect: front('front_place_chiyang_sect', '赤阳宗', '赤', 1320, 570, 'banner'),
  front_place_fentian_cliff: front(
    'front_place_fentian_cliff',
    '焚天崖',
    '焚',
    1320,
    570,
    'banner',
  ),
  front_place_futu_temple: front('front_place_futu_temple', '浮屠寺', '屠', 1320, 570, 'banner'),
  front_place_gufo_cave: front('front_place_gufo_cave', '古佛窟', '佛', 1320, 570, 'banner'),
  front_place_hantan: front('front_place_hantan', '寒潭', '潭', 1320, 570, 'banner'),
  front_place_huomai_village: front(
    'front_place_huomai_village',
    '火脉村',
    '火',
    1320,
    570,
    'banner',
  ),
  front_place_liusha_city: front('front_place_liusha_city', '流沙城', '沙', 1320, 570, 'banner'),
  front_place_luoyan_valley: front(
    'front_place_luoyan_valley',
    '落雁谷',
    '雁',
    1320,
    570,
    'banner',
  ),
  front_place_mountain_village: front(
    'front_place_mountain_village',
    '山村',
    '村',
    1320,
    570,
    'banner',
  ),
  front_place_moyuan_gate: front('front_place_moyuan_gate', '魔渊门', '渊', 1320, 570, 'banner'),
  front_place_paimai_hall: front('front_place_paimai_hall', '拍卖行', '拍', 1320, 570, 'banner'),
  front_place_qingmao_village: front(
    'front_place_qingmao_village',
    '青茅村',
    '茅',
    1320,
    570,
    'banner',
  ),
  front_place_qingyun_sect: front('front_place_qingyun_sect', '青云宗', '青', 1320, 570, 'banner'),
  front_place_shangdui_inn: front(
    'front_place_shangdui_inn',
    '商队客栈',
    '栈',
    1320,
    570,
    'banner',
  ),
  front_place_tianji_market: front(
    'front_place_tianji_market',
    '天机坊市',
    '市',
    1320,
    570,
    'banner',
  ),
  front_place_tianque_city: front('front_place_tianque_city', '天阙城', '阙', 1320, 570, 'banner'),
  front_place_tianque_secret: front(
    'front_place_tianque_secret',
    '天阙秘境',
    '秘',
    1320,
    570,
    'banner',
  ),
  front_place_wanshou_valley: front(
    'front_place_wanshou_valley',
    '万兽谷',
    '兽',
    1320,
    570,
    'banner',
  ),
  front_place_xueyuan_village: front(
    'front_place_xueyuan_village',
    '雪原村',
    '雪',
    1320,
    570,
    'banner',
  ),
  front_place_xuezu_territory: front(
    'front_place_xuezu_territory',
    '雪族领地',
    '族',
    1320,
    570,
    'banner',
  ),
  front_place_yanmai_mine: front('front_place_yanmai_mine', '炎脉矿场', '矿', 1320, 570, 'banner'),
  front_place_youming_palace: front(
    'front_place_youming_palace',
    '幽冥宫',
    '冥',
    1320,
    570,
    'banner',
  ),
  front_place_zhongyang_market: front(
    'front_place_zhongyang_market',
    '重阳坊市',
    '阳',
    1320,
    570,
    'banner',
  ),
  front_place_zhudaotong_shrine: front(
    'front_place_zhudaotong_shrine',
    '祝道童祠',
    '祝',
    1320,
    570,
    'banner',
  ),
  front_combat_nether: front('front_combat_nether', '幽冥战场', '冥', 1600, 960, 'banner'),
  front_event_calamity_1: front('front_event_calamity_1', '灾劫·其一', '劫', 1320, 570, 'banner'),
  front_event_calamity_2: front('front_event_calamity_2', '灾劫·其二', '劫', 1320, 570, 'banner'),
  front_event_danger_1: front('front_event_danger_1', '险情·其一', '险', 1320, 570, 'banner'),
  front_event_danger_2: front('front_event_danger_2', '险情·其二', '险', 1320, 570, 'banner'),
  front_event_danger_3: front('front_event_danger_3', '险情·其三', '险', 1320, 570, 'banner'),
  front_event_enlighten_1: front('front_event_enlighten_1', '顿悟·其一', '悟', 1320, 570, 'banner'),
  front_event_enlighten_2: front('front_event_enlighten_2', '顿悟·其二', '悟', 1320, 570, 'banner'),
  front_event_hermit_1: front('front_event_hermit_1', '隐修·其一', '隐', 1320, 570, 'banner'),
  front_event_hermit_2: front('front_event_hermit_2', '隐修·其二', '隐', 1320, 570, 'banner'),
  front_event_hermit_3: front('front_event_hermit_3', '隐修·其三', '隐', 1320, 570, 'banner'),
  front_event_human_1: front('front_event_human_1', '人情·其一', '情', 1320, 570, 'banner'),
  front_event_human_2: front('front_event_human_2', '人情·其二', '情', 1320, 570, 'banner'),
  front_event_human_3: front('front_event_human_3', '人情·其三', '情', 1320, 570, 'banner'),
  front_event_market_1: front('front_event_market_1', '坊市·其一', '市', 1320, 570, 'banner'),
  front_event_market_2: front('front_event_market_2', '坊市·其二', '市', 1320, 570, 'banner'),
  front_event_secret_1: front('front_event_secret_1', '秘闻·其一', '闻', 1320, 570, 'banner'),
  front_event_secret_2: front('front_event_secret_2', '秘闻·其二', '闻', 1320, 570, 'banner'),
  front_event_secret_3: front('front_event_secret_3', '秘闻·其三', '闻', 1320, 570, 'banner'),
  front_event_spirit_1: front('front_event_spirit_1', '灵异·其一', '灵', 1320, 570, 'banner'),
  front_event_spirit_2: front('front_event_spirit_2', '灵异·其二', '灵', 1320, 570, 'banner'),
  front_event_spirit_3: front('front_event_spirit_3', '灵异·其三', '灵', 1320, 570, 'banner'),
  front_cave_center: front('front_cave_center', '福地·中枢', '枢', 1320, 570, 'banner'),
  front_cave_east: front('front_cave_east', '福地·东', '东', 1320, 570, 'banner'),
  front_cave_north: front('front_cave_north', '福地·北', '北', 1320, 570, 'banner'),
  front_cave_south: front('front_cave_south', '福地·南', '南', 1320, 570, 'banner'),
  front_cave_west: front('front_cave_west', '福地·西', '西', 1320, 570, 'banner'),
  front_cave_disaster_1: front('front_cave_disaster_1', '福地灾变·其一', '灾', 1320, 570, 'banner'),
  front_cave_disaster_2: front('front_cave_disaster_2', '福地灾变·其二', '灾', 1320, 570, 'banner'),
  front_cave_disaster_3: front('front_cave_disaster_3', '福地灾变·其三', '灾', 1320, 570, 'banner'),
  front_cave_disaster_4: front('front_cave_disaster_4', '福地灾变·其四', '灾', 1320, 570, 'banner'),
  front_craft_alchemy: front('front_craft_alchemy', '炼丹', '丹', 1320, 570, 'banner'),
  front_craft_forge: front('front_craft_forge', '炼器', '器', 1320, 570, 'banner'),
  front_craft_formation: front('front_craft_formation', '阵法', '阵', 1320, 570, 'banner'),
  front_craft_talisman: front('front_craft_talisman', '符箓', '符', 1320, 570, 'banner'),
  front_craft_pill_1: front('front_craft_pill_1', '丹药·其一', '丹', 512, 512, 'square'),
  front_craft_pill_2: front('front_craft_pill_2', '丹药·其二', '丹', 512, 512, 'square'),
  front_craft_pill_3: front('front_craft_pill_3', '丹药·其三', '丹', 512, 512, 'square'),
  front_craft_pill_4: front('front_craft_pill_4', '丹药·其四', '丹', 512, 512, 'square'),
  front_craft_talisman_1: front('front_craft_talisman_1', '符箓·其一', '符', 512, 512, 'square'),
  front_craft_talisman_2: front('front_craft_talisman_2', '符箓·其二', '符', 512, 512, 'square'),
  front_craft_talisman_3: front('front_craft_talisman_3', '符箓·其三', '符', 512, 512, 'square'),
  front_craft_tool_1: front('front_craft_tool_1', '器具·其一', '具', 512, 512, 'square'),
  front_craft_tool_2: front('front_craft_tool_2', '器具·其二', '具', 512, 512, 'square'),
  front_craft_tool_3: front('front_craft_tool_3', '器具·其三', '具', 512, 512, 'square'),
  front_craft_tool_4: front('front_craft_tool_4', '器具·其四', '具', 512, 512, 'square'),
  front_daotong_1: front('front_daotong_1', '道童·其一', '童', 1320, 570, 'banner'),
  front_daotong_2: front('front_daotong_2', '道童·其二', '童', 1320, 570, 'banner'),
  front_daotong_3: front('front_daotong_3', '道童·其三', '童', 1320, 570, 'banner'),
  front_sect_center: front('front_sect_center', '宗门·中枢', '枢', 1320, 570, 'banner'),
  front_sect_east: front('front_sect_east', '宗门·东', '东', 1320, 570, 'banner'),
  front_sect_north: front('front_sect_north', '宗门·北', '北', 1320, 570, 'banner'),
  front_sect_south: front('front_sect_south', '宗门·南', '南', 1320, 570, 'banner'),
  front_sect_west: front('front_sect_west', '宗门·西', '西', 1320, 570, 'banner'),
  front_sect_emblem_center: front(
    'front_sect_emblem_center',
    '宗门徽记·中',
    '徽',
    512,
    512,
    'square',
  ),
  front_sect_emblem_east: front('front_sect_emblem_east', '宗门徽记·东', '徽', 512, 512, 'square'),
  front_sect_emblem_north: front(
    'front_sect_emblem_north',
    '宗门徽记·北',
    '徽',
    512,
    512,
    'square',
  ),
  front_sect_emblem_south: front(
    'front_sect_emblem_south',
    '宗门徽记·南',
    '徽',
    512,
    512,
    'square',
  ),
  front_sect_emblem_west: front('front_sect_emblem_west', '宗门徽记·西', '徽', 512, 512, 'square'),
  front_ui_auction: front('front_ui_auction', '拍卖行', '拍', 1320, 570, 'banner'),
  front_ui_ruins: front('front_ui_ruins', '遗迹', '迹', 1320, 570, 'banner'),
  front_ui_timed: front('front_ui_timed', '限时', '时', 1320, 570, 'banner'),
  // ===== trials 批（2026-12-05）：历练关卡 Boss 6 + 机缘/传道插画 4 + 加载/过渡 2 =====
  front_trial_boss_1: front('front_trial_boss_1', '裂风狼王', '狼', 512, 768, 'portrait'),
  front_trial_boss_2: front('front_trial_boss_2', '赤焰山魈', '魈', 512, 768, 'portrait'),
  front_trial_boss_3: front('front_trial_boss_3', '噬魂魔影', '魔', 512, 768, 'portrait'),
  front_trial_boss_4: front('front_trial_boss_4', '冰魄雪猿', '猿', 512, 768, 'portrait'),
  front_trial_boss_5: front('front_trial_boss_5', '天机残傀', '傀', 512, 768, 'portrait'),
  front_trial_boss_6: front('front_trial_boss_6', '天阙守将', '将', 512, 768, 'portrait'),
  front_event_fortune_1: front('front_event_fortune_1', '机缘·灵物现世', '缘', 1320, 570, 'banner'),
  front_event_fortune_2: front('front_event_fortune_2', '机缘·古修遗泽', '泽', 1320, 570, 'banner'),
  front_event_transmission_1: front(
    'front_event_transmission_1',
    '传道·残魂授法',
    '传',
    1320,
    570,
    'banner',
  ),
  front_event_transmission_2: front(
    'front_event_transmission_2',
    '传道·道统印记',
    '印',
    1320,
    570,
    'banner',
  ),
  front_ui_loading: front('front_ui_loading', '加载', '载', 1320, 570, 'banner'),
  front_ui_transition: front('front_ui_transition', '过渡', '渡', 1320, 570, 'banner'),
  // ===== npc-ext 批（2026-12-05）：方案B v2 §四 定稿的 26 位新 NPC 立绘（512×512）=====
  front_npc_luzhiwei: front('front_npc_luzhiwei', '陆知微·藏书阁守阁人', '陆', 512, 512, 'square'),
  front_npc_qinhenian: front('front_npc_qinhenian', '秦鹤年·戒律堂长老', '秦', 512, 512, 'square'),
  front_npc_liusanniang: front(
    'front_npc_liusanniang',
    '柳三娘·丹药铺掌事',
    '柳',
    512,
    512,
    'square',
  ),
  front_npc_gelaogen: front('front_npc_gelaogen', '葛老根·猎户头', '葛', 512, 512, 'square'),
  front_npc_miaoqinghe: front('front_npc_miaoqinghe', '苗青禾·采药女', '苗', 512, 512, 'square'),
  front_npc_yaochenzi: front('front_npc_yaochenzi', '药尘子·守谷药师', '药', 512, 512, 'square'),
  front_npc_yanwuji: front('front_npc_yanwuji', '炎无极·炼器堂首座', '炎', 512, 512, 'square'),
  front_npc_zhujiuli: front('front_npc_zhujiuli', '祝九黎·驯兽师', '祝', 512, 512, 'square'),
  front_npc_kuangnuashi: front('front_npc_kuangnuashi', '矿奴阿石·矿头', '石', 512, 512, 'square'),
  front_npc_fentiansanren: front(
    'front_npc_fentiansanren',
    '焚天散人·苦修士',
    '焚',
    512,
    512,
    'square',
  ),
  front_npc_ruanhongxiu: front(
    'front_npc_ruanhongxiu',
    '阮红袖·消息贩子',
    '阮',
    512,
    512,
    'square',
  ),
  front_npc_leiyuanshou: front(
    'front_npc_leiyuanshou',
    '雷渊守台人·守台残魂',
    '雷',
    512,
    512,
    'square',
  ),
  front_npc_liaochen: front('front_npc_liaochen', '了尘和尚·知客僧', '尘', 512, 512, 'square'),
  front_npc_batuoluo: front('front_npc_batuoluo', '跋陀罗·护法武僧', '跋', 512, 512, 'square'),
  front_npc_shalifei: front('front_npc_shalifei', '沙里飞·镖头', '沙', 512, 512, 'square'),
  front_npc_helianmingzhu: front(
    'front_npc_helianmingzhu',
    '赫连明珠·拍卖师',
    '珠',
    512,
    512,
    'square',
  ),
  front_npc_shoukulaoren: front(
    'front_npc_shoukulaoren',
    '守窟老人·古佛窟',
    '窟',
    512,
    512,
    'square',
  ),
  front_npc_guixubaidu: front(
    'front_npc_guixubaidu',
    '归墟摆渡人·归墟水眼',
    '渡',
    512,
    512,
    'square',
  ),
  front_npc_mingyuanzi: front('front_npc_mingyuanzi', '冥渊子·执事长老', '冥', 512, 512, 'square'),
  front_npc_xuejian: front('front_npc_xuejian', '雪见·少族长', '雪', 512, 512, 'square'),
  front_npc_bingyuanlaozu: front(
    'front_npc_bingyuanlaozu',
    '冰原老卒·古战场守墓',
    '卒',
    512,
    512,
    'square',
  ),
  front_npc_jianzhongshou: front('front_npc_jianzhongshou', '剑冢守剑人', '剑', 512, 512, 'square'),
  front_npc_shuangpopo: front('front_npc_shuangpopo', '霜婆婆·灵植人', '霜', 512, 512, 'square'),
  front_npc_hantandiaosou: front('front_npc_hantandiaosou', '寒潭钓叟', '叟', 512, 512, 'square'),
  front_npc_jitianshu: front(
    'front_npc_jitianshu',
    '姬天枢·天机塔守塔人',
    '枢',
    512,
    512,
    'square',
  ),
  front_npc_taixuzi: front('front_npc_taixuzi', '太虚子·残宫主', '虚', 512, 512, 'square'),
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

  /* ===== P0 批次一（三方案新增美术，商汤 20261207，52 张中的 46 个新键）：
   * 灵兽六类横幅 / BEAST_STOCK 兽种补图 / 家族项目 / 三关横幅 / 道果三选 /
   * 投胎帖与逆命符 / 五洲神祠 / 神域 / 显圣主题。消费方随内容批（W3-W7）逐步接线；
   * 未接线键登记在 scripts/art-wiring-allowlist.json。源目录 p0_batch1_20261207。 ===== */
  front_beast_class_combat: front(
    'front_beast_class_combat',
    '灵兽·战兽',
    '战',
    1320,
    570,
    'banner',
  ),
  front_beast_class_mount: front('front_beast_class_mount', '灵兽·坐骑', '骑', 1320, 570, 'banner'),
  front_beast_class_pet: front('front_beast_class_pet', '灵兽·灵宠', '宠', 1320, 570, 'banner'),
  front_beast_class_guard: front(
    'front_beast_class_guard',
    '灵兽·守山兽',
    '守',
    1320,
    570,
    'banner',
  ),
  front_beast_class_gather: front(
    'front_beast_class_gather',
    '灵兽·采集兽',
    '采',
    1320,
    570,
    'banner',
  ),
  front_beast_class_formation: front(
    'front_beast_class_formation',
    '灵兽·阵兽',
    '阵',
    1320,
    570,
    'banner',
  ),
  front_clan_project_marriage: front(
    'front_clan_project_marriage',
    '家族项目·姻亲',
    '姻',
    512,
    512,
    'square',
  ),
  front_clan_project_school: front(
    'front_clan_project_school',
    '家族项目·族学',
    '学',
    512,
    512,
    'square',
  ),
  front_clan_project_store: front(
    'front_clan_project_store',
    '家族项目·族库',
    '库',
    512,
    512,
    'square',
  ),
  front_clan_project_armory: front(
    'front_clan_project_armory',
    '家族项目·武备',
    '武',
    512,
    512,
    'square',
  ),
  front_clan_project_leyline: front(
    'front_clan_project_leyline',
    '家族项目·灵脉',
    '脉',
    512,
    512,
    'square',
  ),
  front_clan_project_shrine: front(
    'front_clan_project_shrine',
    '家族项目·祠堂',
    '祠',
    512,
    512,
    'square',
  ),
  front_moment_break_foundation: front(
    'front_moment_break_foundation',
    '破境三关·立基',
    '基',
    1320,
    570,
    'banner',
  ),
  front_moment_break_trib: front(
    'front_moment_break_trib',
    '破境三关·渡劫',
    '劫',
    1320,
    570,
    'banner',
  ),
  front_moment_break_settle: front(
    'front_moment_break_settle',
    '破境三关·定境',
    '定',
    1320,
    570,
    'banner',
  ),
  front_destiny_bold: front('front_destiny_bold', '道果三选·博', '博', 512, 512, 'square'),
  front_destiny_steady: front('front_destiny_steady', '道果三选·稳', '稳', 512, 512, 'square'),
  front_destiny_risk: front('front_destiny_risk', '道果三选·险', '险', 512, 512, 'square'),
  front_create_card_1: front('front_create_card_1', '投胎帖·其一', '帖', 512, 768, 'portrait'),
  front_create_card_2: front('front_create_card_2', '投胎帖·其二', '帖', 512, 768, 'portrait'),
  front_create_card_3: front('front_create_card_3', '投胎帖·其三', '帖', 512, 768, 'portrait'),
  front_create_reroll: front('front_create_reroll', '逆命符', '逆', 512, 512, 'square'),
  front_place_temple_dongzhou: front(
    'front_place_temple_dongzhou',
    '东洲·青岳城隍祠',
    '祠',
    1320,
    570,
    'banner',
  ),
  front_place_temple_nanjiang: front(
    'front_place_temple_nanjiang',
    '南疆·赤炎火神庙',
    '祠',
    1320,
    570,
    'banner',
  ),
  front_place_temple_ximo: front(
    'front_place_temple_ximo',
    '西漠·流沙浮屠别院',
    '祠',
    1320,
    570,
    'banner',
  ),
  front_place_temple_beiyuan: front(
    'front_place_temple_beiyuan',
    '北原·寒渊雪神祠',
    '祠',
    1320,
    570,
    'banner',
  ),
  front_place_temple_zhongzhou: front(
    'front_place_temple_zhongzhou',
    '中州·天阙神廷',
    '祠',
    1320,
    570,
    'banner',
  ),
  front_kind_shenrealm: front('front_kind_shenrealm', '神域', '神', 1320, 570, 'banner'),

  /* ===== P0 批次二（三方案新增美术，20261208 生图线直接落源仓，20 键）：
   * A3 兽劫预兆 / B1 器劫预兆 / B2 器域三层 / C1 宗门建筑 / C2 宗门小比 / D1 家族设施。
   * SECT_GROWTH 与 CLAN_GROWTH 设施行尚未落地（W4 批），键名以生图交付为准，
   * 内容批落地时按这些键回填 art 字段；未接线键登记在 scripts/art-wiring-allowlist.json。
   * 同批 ui_banner_shen 走 ui 管线（prepare_ui_art.py BANNER_KEYS dict 条目）。 ===== */
  front_event_beast_trib_1: front(
    'front_event_beast_trib_1',
    '兽劫预兆·血月',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_beast_trib_2: front(
    'front_event_beast_trib_2',
    '兽劫预兆·龙狼对峙',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_beast_trib_3: front(
    'front_event_beast_trib_3',
    '兽劫预兆·金鹿望月',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_natal_trib_1: front(
    'front_event_natal_trib_1',
    '器劫预兆·钟悬乌云',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_natal_trib_2: front(
    'front_event_natal_trib_2',
    '器劫预兆·金玺赤光',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_natal_trib_3: front(
    'front_event_natal_trib_3',
    '器劫预兆·法阵天象',
    '兆',
    1320,
    570,
    'banner',
  ),
  front_event_natal_domain_1: front(
    'front_event_natal_domain_1',
    '器域·冰澜剑界',
    '域',
    1320,
    570,
    'banner',
  ),
  front_event_natal_domain_2: front(
    'front_event_natal_domain_2',
    '器域·金剑圣环',
    '域',
    1320,
    570,
    'banner',
  ),
  front_event_natal_domain_3: front(
    'front_event_natal_domain_3',
    '器域·宝鼎云庭',
    '域',
    1320,
    570,
    'banner',
  ),
  front_sect_trial: front('front_sect_trial', '宗门小比', '比', 1320, 570, 'banner'),
  front_sect_build_alchemy: front(
    'front_sect_build_alchemy',
    '宗门·丹楼',
    '丹',
    512,
    512,
    'square',
  ),
  front_sect_build_arena: front('front_sect_build_arena', '宗门·斗法台', '斗', 512, 512, 'square'),
  front_sect_build_beast: front('front_sect_build_beast', '宗门·兽苑', '兽', 512, 512, 'square'),
  front_sect_build_forge: front('front_sect_build_forge', '宗门·器阁', '器', 512, 512, 'square'),
  front_sect_build_library: front(
    'front_sect_build_library',
    '宗门·藏经塔',
    '藏',
    512,
    512,
    'square',
  ),
  front_clan_facility_cangjing: front(
    'front_clan_facility_cangjing',
    '家族·藏经阁',
    '阁',
    512,
    512,
    'square',
  ),
  front_clan_facility_danfang: front(
    'front_clan_facility_danfang',
    '家族·丹房',
    '丹',
    512,
    512,
    'square',
  ),
  front_clan_facility_lianqi: front(
    'front_clan_facility_lianqi',
    '家族·炼器坊',
    '炼',
    512,
    512,
    'square',
  ),
  front_clan_facility_lingtian: front(
    'front_clan_facility_lingtian',
    '家族·灵田',
    '田',
    512,
    512,
    'square',
  ),
  front_clan_facility_yanwu: front(
    'front_clan_facility_yanwu',
    '家族·演武场',
    '武',
    512,
    512,
    'square',
  ),

  /* ===== P0 批次三（三方案新增美术，20261209 生图线直接落源仓，21 键）：
   * W4-4 灵兽进化 12（BEAST_STOCK 六兽 × 2/3 阶，beastEvolSceneKey 取图）/
   * W6-3 天将敕封 6（财斗火雷水瘟六部，tianjiangSceneKey 取图）/
   * W7 结局横幅 3（endingScenes 映射即刻可达，邪祀待 W7 结局登记）。\n   * 另 6 张 spirit_sp_* 新兽种走 plan-b 管线（SPIRITS 表 W6-2 回填 art 后生效）。 ===== */
  front_beast_evol_huyao_2: front(
    'front_beast_evol_huyao_2',
    '狐妖·二阶',
    '狐',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_huyao_3: front(
    'front_beast_evol_huyao_3',
    '狐妖·3阶',
    '狐',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_jiaolong_2: front(
    'front_beast_evol_jiaolong_2',
    '蛟·2阶',
    '蛟',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_jiaolong_3: front(
    'front_beast_evol_jiaolong_3',
    '蛟·3阶',
    '蛟',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_shixiong_2: front(
    'front_beast_evol_shixiong_2',
    '石熊·2阶',
    '熊',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_shixiong_3: front(
    'front_beast_evol_shixiong_3',
    '石熊·3阶',
    '熊',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_yanque_2: front(
    'front_beast_evol_yanque_2',
    '焰雀·2阶',
    '雀',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_yanque_3: front(
    'front_beast_evol_yanque_3',
    '焰雀·3阶',
    '雀',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_xuangui_2: front(
    'front_beast_evol_xuangui_2',
    '玄龟·2阶',
    '龟',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_xuangui_3: front(
    'front_beast_evol_xuangui_3',
    '玄龟·3阶',
    '龟',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_leiying_2: front(
    'front_beast_evol_leiying_2',
    '雷鹰·2阶',
    '鹰',
    512,
    768,
    'portrait',
  ),
  front_beast_evol_leiying_3: front(
    'front_beast_evol_leiying_3',
    '雷鹰·3阶',
    '鹰',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_cai: front('front_tianjiang_cai', '天将·财部', '财', 512, 768, 'portrait'),
  front_tianjiang_dou: front('front_tianjiang_dou', '天将·斗部', '斗', 512, 768, 'portrait'),
  front_tianjiang_huo: front('front_tianjiang_huo', '天将·火部', '火', 512, 768, 'portrait'),
  front_tianjiang_lei: front('front_tianjiang_lei', '天将·雷部', '雷', 512, 768, 'portrait'),
  front_tianjiang_shui: front('front_tianjiang_shui', '天将·水部', '水', 512, 768, 'portrait'),
  front_tianjiang_wen: front('front_tianjiang_wen', '天将·瘟部', '瘟', 512, 768, 'portrait'),
  front_ending_zhengjue: front('front_ending_zhengjue', '结局·正道誓', '正', 1320, 570, 'banner'),
  front_ending_mojue: front('front_ending_mojue', '结局·魔道决', '魔', 1320, 570, 'banner'),
  front_ending_xieju: front('front_ending_xieju', '结局·邪祀', '邪', 1320, 570, 'banner'),

  /* ===== P0 批次四（三方案新增美术，20261210 生图线直接落源仓，22 键）：
   * 神廷二十二员天将僚属立绘（巡天司 5 / 镇岳司 6 / 司命司 6 / 纠察司 5，司色 巡天青/镇岳黄/司命白/纠察黑）。
   * 键名 front_tianjiang_officer_<id> 与 tianjiangSceneKey 的 front_tianjiang_${value} 前缀兼容，
   * CelestialGallery.vue 已消费该函数——经 helper+prefix 途径自动可达，无需白名单；
   * 内容表 TIANJIANG_ROSTER（22 行 id/name/office/edict/bio/art）落地后入表生效。
   * 批次五 front_ending_shenjun / 批次六 front_ending_shenge 已出图并入 scenes，
   * endingScenes 即刻可达：结局卡（PlayView / endingSceneKey）直取，不需白名单。 ===== */
  front_ending_shenjun: front('front_ending_shenjun', '结局·真君临世', '真', 1320, 570, 'banner'),
  front_ending_shenge: front('front_ending_shenge', '结局·神格飞升', '神', 1320, 570, 'banner'),
  front_tianjiang_officer_xuan_tan: front(
    'front_tianjiang_officer_xuan_tan',
    '神廷·玄坛巡夜使',
    '巡',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_qing_feng: front(
    'front_tianjiang_officer_qing_feng',
    '神廷·青锋荡魔将',
    '锋',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_chi_yu: front(
    'front_tianjiang_officer_chi_yu',
    '神廷·赤羽传令官',
    '令',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_bai_ze: front(
    'front_tianjiang_officer_bai_ze',
    '神廷·白泽察微将',
    '泽',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_zhui_feng: front(
    'front_tianjiang_officer_zhui_feng',
    '神廷·追风擒拿使',
    '追',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_zhen_yue: front(
    'front_tianjiang_officer_zhen_yue',
    '神廷·镇岳搬山将',
    '岳',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_fen_shui: front(
    'front_tianjiang_officer_fen_shui',
    '神廷·分水定澜将',
    '澜',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_si_yu: front(
    'front_tianjiang_officer_si_yu',
    '神廷·司雨行云使',
    '雨',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_hou_tu: front(
    'front_tianjiang_officer_hou_tu',
    '神廷·厚土护疆将',
    '土',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_xi_yan: front(
    'front_tianjiang_officer_xi_yan',
    '神廷·熄焰镇火将',
    '熄',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_jing_hai: front(
    'front_tianjiang_officer_jing_hai',
    '神廷·靖海平波将',
    '海',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_si_ming: front(
    'front_tianjiang_officer_si_ming',
    '神廷·司命注生使',
    '命',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_yan_shou: front(
    'front_tianjiang_officer_yan_shou',
    '神廷·延寿增福官',
    '寿',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_du_e: front(
    'front_tianjiang_officer_du_e',
    '神廷·度厄解难使',
    '厄',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_yin_hun: front(
    'front_tianjiang_officer_yin_hun',
    '神廷·引魂渡津使',
    '魂',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_si_nong: front(
    'front_tianjiang_officer_si_nong',
    '神廷·司农百谷神',
    '谷',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_shou_cang: front(
    'front_tianjiang_officer_shou_cang',
    '神廷·守藏典籍官',
    '典',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_hei_mian: front(
    'front_tianjiang_officer_hei_mian',
    '神廷·黑面无私判',
    '判',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_zhi_bian: front(
    'front_tianjiang_officer_zhi_bian',
    '神廷·执鞭监祀使',
    '鞭',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_suan_ye: front(
    'front_tianjiang_officer_suan_ye',
    '神廷·算业司簿官',
    '簿',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_zheng_qi: front(
    'front_tianjiang_officer_zheng_qi',
    '神廷·正气除邪将',
    '正',
    512,
    768,
    'portrait',
  ),
  front_tianjiang_officer_tian_gu: front(
    'front_tianjiang_officer_tian_gu',
    '神廷·天鼓警世使',
    '鼓',
    512,
    768,
    'portrait',
  ),
  front_place_shen_tianting: front(
    'front_place_shen_tianting',
    '神域·太一天廷',
    '廷',
    1320,
    570,
    'banner',
  ),
  front_place_shen_xingjun: front(
    'front_place_shen_xingjun',
    '神域·星君庙庭',
    '星',
    1320,
    570,
    'banner',
  ),
  front_place_shen_fengdu: front(
    'front_place_shen_fengdu',
    '神域·酆都鬼祠',
    '酆',
    1320,
    570,
    'banner',
  ),
  front_place_shen_leibu: front(
    'front_place_shen_leibu',
    '神域·雷部旧坛',
    '雷',
    1320,
    570,
    'banner',
  ),
  front_event_vow_harvest: front(
    'front_event_vow_harvest',
    '显圣·丰年谢神',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_lawsuit: front(
    'front_event_vow_lawsuit',
    '显圣·公堂之祈',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_theft: front('front_event_vow_theft', '显圣·失窃之咒', '愿', 1320, 570, 'banner'),
  front_event_vow_marriage: front(
    'front_event_vow_marriage',
    '显圣·婚嫁问吉',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_mourning: front(
    'front_event_vow_mourning',
    '显圣·安魂之祭',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_lost: front('front_event_vow_lost', '显圣·寻失问踪', '愿', 1320, 570, 'banner'),
  front_event_vow_study: front('front_event_vow_study', '显圣·文运之求', '愿', 1320, 570, 'banner'),
  front_event_vow_drought: front(
    'front_event_vow_drought',
    '显圣·枯河求泽',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_offspring: front(
    'front_event_vow_offspring',
    '显圣·求子燃香',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_illness: front(
    'front_event_vow_illness',
    '显圣·沉疴叩门',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_plague: front(
    'front_event_vow_plague',
    '显圣·疫起满城',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_house: front('front_event_vow_house', '显圣·立宅安梁', '愿', 1320, 570, 'banner'),
  front_event_vow_travel: front(
    'front_event_vow_travel',
    '显圣·远行求安',
    '愿',
    1320,
    570,
    'banner',
  ),
  front_event_vow_exorcise: front(
    'front_event_vow_exorcise',
    '显圣·驱祟之请',
    '愿',
    1320,
    570,
    'banner',
  ),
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

/* ===== 批次 v3：四艺 / 宗门 / 福地 banner 映射（CRAFT_ARTS.id / SECT 方位 / 福地方位 + 灾劫）。缺图回 null。 ===== */

/** 四艺主图（CRAFT_ARTS.id → front_craft_* banner）。 */
const craftArtBanners: Record<string, SceneAssetKey> = {
  dan: 'front_craft_alchemy',
  qi: 'front_craft_forge',
  fu: 'front_craft_talisman',
  zhen: 'front_craft_formation',
};

export function craftArtBannerKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(craftArtBanners, value) ? craftArtBanners[value]! : null;
}

/** 配方产物插画（CRAFT_ARTS.id + tier huang/xuan/di → front_craft_{pill,tool,talisman}_{1..4}）。 */
const craftProductPrefix: Record<string, string> = {
  dan: 'front_craft_pill',
  qi: 'front_craft_tool',
  fu: 'front_craft_talisman',
  zhen: 'front_craft_tool',
};

export function craftProductSceneKey(artId: unknown, tier: unknown): SceneAssetKey | null {
  const prefix = craftProductPrefix[String(artId ?? '')];
  if (!prefix) return null;
  const step = { huang: 1, xuan: 2, di: 3 }[String(tier ?? '')] ?? 1;
  const key = `${prefix}_${step}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
}

/** 宗门横幅（单宗门：青云宗 → front_sect_center）。 */
export function sectBannerKey(): SceneAssetKey {
  return 'front_sect_center';
}

/** 福地灾变横幅（DISASTER.severity 1-4 → front_cave_disaster_{1..4}）。 */
export function caveDisasterSceneKey(severity: unknown): SceneAssetKey | null {
  const level = Math.trunc(Number(severity ?? 0));
  if (!Number.isFinite(level) || level < 1) return null;
  const index = Math.min(level, 4);
  const key = `front_cave_disaster_${index}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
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

/** 新 NPC 立绘（NPC_EXT.id → front_npc_<id>）。未配图回 null，由调用方回退 plan-b 头像或文字。 */
export function npcExtSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  if (!/^[a-z0-9_]+$/.test(value)) return null;
  const key = `front_npc_${value}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
}

/* ===== 事件插画解析（批次 v3 的 21 张主题图 + 机缘 2 张 + 鬼修借体专图）=====
 * 内容表（ENCOUNTERS / EVENTS）目前没有 art / theme 字段，所以这里做**纯展示侧**解析：
 *   1) 行内显式 art（内容表将来补字段时直接生效）→ sceneKey(art)
 *   2) 行内显式 theme + themeIndex → eventThemeSceneKey
 *   3) 事件专图（eventScenes，按 id）
 *   4) 按标题/正文关键词判主题，序号用 id 稳定散列（同一事件永远是同一张）
 *   5) 奇遇 kind=xian（仙缘）落到机缘图
 * 任何一步拿不到图都回 null，由调用方回退州图 / 不出图，绝不猜图。 */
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

function eventRow(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 稳定散列：同一 id 永远落在同一张图上（避免每次打开弹窗换图）。 */
function stableIndex(id: string, count: number): number {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash % count) + 1;
}

/** 事件 / 奇遇插画：优先内容表显式字段，其次专图，最后按关键词落主题图。 */
export function eventArtKey(row: unknown): SceneAssetKey | null {
  const value = eventRow(row);
  const id = String(value.id ?? '');
  const explicit = sceneKey(value.art);
  if (explicit) return explicit;
  // 主题下标必须按**该主题自己的图数**取：早先这里写死 stableIndex(id, 9)，
  // 只要散列落在 4~9 就超出 calamity(2)/enlighten(2)/market(2)/secret(3) 的上限，
  // eventThemeSceneKey 返回 null → 事件明明有主题却不出图。
  const themeName = String(value.theme ?? '');
  const themeCount = eventThemeCounts[themeName] ?? 0;
  const themed = themeCount
    ? eventThemeSceneKey(themeName, value.themeIndex ?? stableIndex(id, themeCount))
    : null;
  if (themed) return themed;
  const special = eventSceneKey(id);
  if (special) return special;
  const text = `${String(value.name ?? '')} ${String(value.text ?? '')} ${String(value.poem ?? '')}`;
  for (const [pattern, theme] of EVENT_THEME_RULES) {
    if (!pattern.test(text)) continue;
    const count = eventThemeCounts[theme] ?? 0;
    if (!count) continue;
    const key = eventThemeSceneKey(theme, stableIndex(id, count));
    if (key) return key;
  }
  if (String(value.kind ?? '') === 'xian') {
    return sceneKey(`front_event_fortune_${stableIndex(id, 2)}`);
  }
  return null;
}

const placeScenes: Record<string, SceneAssetKey> = {
  bingfeng_ruin: 'front_place_bingfeng_ruin',
  chiyang_sect: 'front_place_chiyang_sect',
  fentian_cliff: 'front_place_fentian_cliff',
  futu_temple: 'front_place_futu_temple',
  gufo_cave: 'front_place_gufo_cave',
  hantan: 'front_place_hantan',
  huomai_village: 'front_place_huomai_village',
  liusha_city: 'front_place_liusha_city',
  luoyan_valley: 'front_place_luoyan_valley',
  mountain_village: 'front_place_mountain_village',
  moyuan_gate: 'front_place_moyuan_gate',
  paimai_hall: 'front_place_paimai_hall',
  qingmao_village: 'front_place_qingmao_village',
  qingyun_sect: 'front_place_qingyun_sect',
  shangdui_inn: 'front_place_shangdui_inn',
  tianji_market: 'front_place_tianji_market',
  tianque_city: 'front_place_tianque_city',
  tianque_secret: 'front_place_tianque_secret',
  wanshou_valley: 'front_place_wanshou_valley',
  xueyuan_village: 'front_place_xueyuan_village',
  xuezu_territory: 'front_place_xuezu_territory',
  yanmai_mine: 'front_place_yanmai_mine',
  youming_palace: 'front_place_youming_palace',
  zhongyang_market: 'front_place_zhongyang_market',
  zhudaotong_shrine: 'front_place_zhudaotong_shrine',
};

/* ===== P2 批次一：地点类型 / 宗门 / 福地方位 / 固定场景。缺图一律 null。 ===== */

/** 地点类型通用图（LOCATIONS.kind，特定地点无专图时回退这张）。 */
const locationKindScenes: Record<string, SceneAssetKey> = {
  sect: 'front_kind_sect',
  market: 'front_kind_market',
  village: 'front_kind_village',
  cave: 'front_kind_cave',
  dungeon_gate: 'front_kind_dungeon_gate',
  ruin: 'front_kind_ruin',
  danger: 'front_kind_danger',
  spirit_land: 'front_kind_spirit_land',
};

export function locationKindSceneKey(kind: unknown): SceneAssetKey | null {
  const value = String(kind ?? '');
  return Object.hasOwn(locationKindScenes, value) ? locationKindScenes[value]! : null;
}

/** 地点插画总入口：专图 → 类型图 → null（不猜图）。 */
export function locationSceneKey(place: {
  id?: unknown;
  kind?: unknown;
  art?: unknown;
}): SceneAssetKey | null {
  const explicit = sceneKey(place.art);
  if (explicit) return explicit;
  const byId = placeSceneKey(place.id);
  return byId ?? locationKindSceneKey(place.kind);
}

/* 宗门方位（SECT.halls / SECT.peaks 的下标 → 东/南/西/北/中枢）。
 * 单宗门（青云宗）时期固定落在中枢；四殿四峰的下标保留，将来多宗门直接生效。 */
const sectDirectionScenes: readonly SceneAssetKey[] = [
  'front_sect_east',
  'front_sect_south',
  'front_sect_west',
  'front_sect_north',
];
const sectDirectionEmblems: readonly SceneAssetKey[] = [
  'front_sect_emblem_east',
  'front_sect_emblem_south',
  'front_sect_emblem_west',
  'front_sect_emblem_north',
];

/** 宗门横幅：有方位下标走方位图，否则中枢。越界不报错，落中枢。 */
export function sectDirectionSceneKey(index: unknown): SceneAssetKey {
  const step = Math.trunc(Number(index ?? -1));
  return Number.isFinite(step) && step >= 0 && step < sectDirectionScenes.length
    ? sectDirectionScenes[step]!
    : 'front_sect_center';
}

/** 宗门徽记：与横幅同一套方位。 */
export function sectEmblemSceneKey(index: unknown): SceneAssetKey {
  const step = Math.trunc(Number(index ?? -1));
  return Number.isFinite(step) && step >= 0 && step < sectDirectionEmblems.length
    ? sectDirectionEmblems[step]!
    : 'front_sect_emblem_center';
}

/* 福地方位（CAVE_CARDINAL 的四向）。core 的 cave 域没有方向字段，所以只有明确给出方位时才出图。 */
const caveCardinalScenes: Record<string, SceneAssetKey> = {
  east: 'front_cave_east',
  south: 'front_cave_south',
  west: 'front_cave_west',
  north: 'front_cave_north',
  center: 'front_cave_center',
};

export function caveCardinalSceneKey(cardinal: unknown): SceneAssetKey | null {
  const value = String(cardinal ?? '');
  return Object.hasOwn(caveCardinalScenes, value) ? caveCardinalScenes[value]! : null;
}

/* 固定场景图（front_scene_*）：按场景 id 直接查，语义由调用方保证。 */
const fixedScenes: Record<string, SceneAssetKey> = {
  dongfu: 'front_scene_dongfu',
  fangshi: 'front_scene_fangshi',
  leijie: 'front_scene_leijie_jing',
  huanxin: 'front_scene_huanxin_jing',
  xianmeng: 'front_scene_xianmeng_hunyuan',
  chuancheng: 'front_scene_chuancheng_mijing',
  lingyao: 'front_scene_lingyao_yuan',
  youming: 'front_scene_youming_xueyuan',
  liandan: 'front_scene_liandan_fang',
};

/** 道童横幅（front_daotong_1..3）：按下标取，越界取其一。 */
export function daotongSceneKey(index: unknown): SceneAssetKey {
  const step = Math.trunc(Number(index ?? 0));
  const safe = Number.isFinite(step) && step >= 0 && step < 3 ? step + 1 : 1;
  return `front_daotong_${safe}` as SceneAssetKey;
}

/** 过场图（front_ui_transition）：页面切换 / 长命令时的过渡横幅。 */
export function transitionSceneKey(): SceneAssetKey {
  return 'front_ui_transition';
}

/** 加载图（front_ui_loading）：首屏尚未成局时的衬底。 */
export function loadingSceneKey(): SceneAssetKey {
  return 'front_ui_loading';
}

export function fixedSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(fixedScenes, value) ? fixedScenes[value]! : null;
}

/** 地点插画（LOCATIONS.id 去掉 front_place_ 前缀的部分）。 */
export function placeSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(placeScenes, value) ? placeScenes[value]! : null;
}

const eventThemeCounts: Record<string, number> = {
  calamity: 2,
  danger: 3,
  enlighten: 2,
  hermit: 3,
  human: 3,
  market: 2,
  secret: 3,
  spirit: 3,
};

/** 事件主题插画（批次 v3 的 21 张主题图）。theme ∈ calamity/danger/enlighten/hermit/human/market/secret/spirit，index 从 1 起。 */
export function eventThemeSceneKey(theme: unknown, index: unknown): SceneAssetKey | null {
  const name = String(theme ?? '');
  const n = Number(index);
  if (!Object.hasOwn(eventThemeCounts, name)) return null;
  if (!Number.isInteger(n) || n < 1 || n > eventThemeCounts[name]!) return null;
  const key = `front_event_${name}_${n}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
}

/** 通用按名取键：front_* 系列的键与文件名一致，调用方可直接用文件名换取注册键。 */
export function sceneKey(name: unknown): SceneAssetKey | null {
  const value = String(name ?? '');
  return Object.hasOwn(SCENE_ASSETS, value) ? (value as SceneAssetKey) : null;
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
  /* P0 批次三：正觉/魔劫专图（20261209）；邪祀为 W7 新结局，图先备、结局登记后生效。 */
  zhengjue: 'front_ending_zhengjue',
  mojue: 'front_ending_mojue',
  xieju: 'front_ending_xieju',
  /* 批次五/六：真君临世（W7-1）与神格飞升（W7-2）结局专图，ending-texts 已就位。 */
  shenjun: 'front_ending_shenjun',
  shenge: 'front_ending_shenge',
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

/** 结局卡横幅：结局 id → 专图（正道誓/魔道决 20261209 批次三起有专图；无专图回 null 由调用方兜底）。 */
export function endingSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  return Object.hasOwn(endingScenes, value) ? endingScenes[value]! : null;
}

/** 灵兽进化立绘（BEAST_STOCK.id + 阶段 2/3；BEAST_GROWTH evol 行回填 art 前供进化预览直接取图）。 */
export function beastEvolSceneKey(id: unknown, stage: unknown): SceneAssetKey | null {
  const beast = String(id ?? '');
  const step = String(stage ?? '');
  if (!/^[a-z][a-z0-9_]*$/.test(beast) || !/^[23]$/.test(step)) return null;
  const key = `front_beast_evol_${beast}_${step}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
}

/** 天将敕封立绘（TIANJIANG 司职短名 cai/dou/huo/lei/shui/wen；表对象化后供敕封面板取图）。 */
export function tianjiangSceneKey(id: unknown): SceneAssetKey | null {
  const value = String(id ?? '');
  if (!/^[a-z][a-z0-9_]*$/.test(value)) return null;
  const key = `front_tianjiang_${value}`;
  return Object.hasOwn(SCENE_ASSETS, key) ? (key as SceneAssetKey) : null;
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
