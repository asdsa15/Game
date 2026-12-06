import type { InkIconName } from './components/InkIcon.vue';
import type { SceneAssetKey } from './scene-assets';

export interface IntentVisual {
  icon: InkIconName;
  name: string;
  gloss: string;
}

const INTENT_VISUALS: Record<string, IntentVisual> = {
  sw_atk: {
    icon: 'attack',
    name: '疾剑',
    gloss: '剑尖微沉，直取中门；宜守势或抢攻。',
  },
  sw_charge: {
    icon: 'charge',
    name: '蓄力重剑',
    gloss: '举剑蓄势，少顷重劈；可以打断。',
  },
  sw_combo: {
    icon: 'attack',
    name: '连击',
    gloss: '剑势连绵，两击相接；宜护体或避锋。',
  },
  sw_low: {
    icon: 'attack',
    name: '低血强攻',
    gloss: '伤重仍搏命，攻势更疾；宜速战速决。',
  },
  fa_atk: {
    icon: 'skill',
    name: '五行术',
    gloss: '法诀将成，术光即落；宜错位或守势。',
  },
  fa_burn: {
    icon: 'talisman',
    name: '灼烧诀',
    gloss: '掌心生焰，中者持续灼伤；宜备净符或解毒丹。',
  },
  fa_gather: {
    icon: 'gather',
    name: '聚气',
    gloss: '闭目蓄势，门户大开；正是输出空档。',
  },
  fa_burst: {
    icon: 'charge',
    name: '高耗大招',
    gloss: '灵气暴涨，大招将出；宜守势或护体。',
  },
  bd_atk: {
    icon: 'attack',
    name: '重拳',
    gloss: '沉腰立马，重拳将出；宜避其锋。',
  },
  bd_guard: {
    icon: 'guard',
    name: '护体',
    gloss: '双臂交叠，硬抗攻势；宜先破甲。',
  },
  bd_charge: {
    icon: 'charge',
    name: '蓄势',
    gloss: '筋肉贲张，重击将临；可以打断。',
  },
  bd_counter: {
    icon: 'counter',
    name: '反击架势',
    gloss: '以逸待劳，普攻遭反噬；宜术法或破甲。',
  },
  gu_poison: {
    icon: 'talisman',
    name: '毒砂',
    gloss: '袖藏毒砂，中者持续掉血；宜备解毒丹。',
  },
  gu_lock: {
    icon: 'talisman',
    name: '锁灵',
    gloss: '指画锁纹，术法耗灵增加；宜备清神丹。',
  },
  gu_bluff: {
    icon: 'observe',
    name: '虚张',
    gloss: '身形飘忽，虚实难辨；宜稳守待隙。',
  },
  gu_flee: {
    icon: 'flee',
    name: '低血撤退',
    gloss: '眼神游移，欲寻退路；宜速压血线或封退路。',
  },
  sw_charge_burst: {
    icon: 'charge',
    name: '蓄力重剑·释放',
    gloss: '蓄势已满，重剑劈落；不可打断。',
  },
  bd_charge_burst: {
    icon: 'charge',
    name: '蓄势·释放',
    gloss: '力聚一身，重击将临；不可打断。',
  },
};

const TYPE_ICONS: Record<string, InkIconName> = {
  attack: 'attack',
  charge: 'charge',
  burst: 'charge',
  guard: 'guard',
  counter: 'counter',
  gather: 'gather',
  debuff: 'talisman',
  flee: 'flee',
};

function rowOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function combatIntentVisual(value: unknown): IntentVisual {
  const row = rowOf(value);
  const id = String(row.id ?? '');
  const srcId = String(row.srcId ?? '');
  const known = INTENT_VISUALS[id] ?? INTENT_VISUALS[srcId];
  if (known) return known;
  const type = String(row.type ?? 'attack');
  const name = String(row.name ?? '攻击');
  return {
    icon: TYPE_ICONS[type] ?? 'attack',
    name,
    gloss: String(row.tell ?? row.intent ?? `${name}将出`),
  };
}

const KIND_ART_RULES: Array<[RegExp, SceneAssetKey]> = [
  [/sword[_ -]?spirit|剑灵/i, 'front_character_sword_spirit'],
  [/sword[_ -]?demon|剑魔/i, 'front_character_sword_demon'],
  [/sword|剑/i, 'front_character_sword_immortal'],
  [/nine[_ -]?infant|九婴/i, 'front_character_nine_infant'],
  [/herb[_ -]?spirit|药灵/i, 'front_character_herb_spirit'],
  [/medicine|medic|药仙|丹炉/i, 'front_character_medicine_immortal'],
  [/demon[_ -]?emperor|妖皇/i, 'front_character_demon_emperor'],
  [/demon[_ -]?general|魔将/i, 'front_character_demon_general'],
  [/demon|魔尊|魔道/i, 'front_character_demon_lord'],
  [/sect|master|elder|掌门|长老/i, 'front_character_sect_master'],
  [/taoist|child|道童/i, 'front_character_taoist_child'],
  [/protagonist|散修/i, 'front_character_protagonist'],
];

const STYLE_ART: Record<string, SceneAssetKey[]> = {
  sword: [
    'front_character_sword_immortal',
    'front_character_sword_demon',
    'front_character_sword_spirit',
  ],
  fa: [
    'front_character_medicine_immortal',
    'front_character_demon_lord',
    'front_character_herb_spirit',
    'front_character_nine_infant',
  ],
  body: ['front_character_sect_master', 'front_character_demon_general'],
  gui: [
    'front_character_taoist_child',
    'front_character_demon_emperor',
    'front_character_nine_infant',
  ],
};

function preferredArt(pool: SceneAssetKey[], element: string, trait: string): SceneAssetKey | null {
  if (trait === 'brute') {
    const bruteArt = pool[1];
    if (bruteArt) return bruteArt;
  }
  if (element === 'wood') {
    const woodArt = pool.find((key) => key === 'front_character_herb_spirit');
    if (woodArt) return woodArt;
  }
  if (element === 'fire') {
    const fireArt = pool.find((key) => key === 'front_character_demon_lord');
    if (fireArt) return fireArt;
  }
  if (element === 'water') {
    const waterArt = pool.find(
      (key) => key === 'front_character_sword_spirit' || key === 'front_character_nine_infant',
    );
    if (waterArt) return waterArt;
  }
  if (element === 'earth') {
    const earthArt = pool.find((key) => key === 'front_character_demon_general');
    if (earthArt) return earthArt;
  }
  if (trait === 'slippery') {
    const slyArt = pool[pool.length - 1];
    if (slyArt) return slyArt;
  }
  return pool[0] ?? null;
}

export function foeArtKey(value: unknown): SceneAssetKey {
  const row = rowOf(value);
  const kind = [row.kind, row.species, row.race, row.archetype]
    .filter((item): item is string => typeof item === 'string')
    .join(' ');
  for (const [pattern, key] of KIND_ART_RULES) {
    if (pattern.test(kind)) return key;
  }
  const style = String(row.style ?? '').toLowerCase();
  const pool = STYLE_ART[style];
  if (!pool) return 'front_foe_demon';
  return (
    preferredArt(pool, String(row.el ?? '').toLowerCase(), String(row.trait ?? '').toLowerCase()) ??
    'front_foe_demon'
  );
}

/* ===== 批次 v3 敌人分级立绘 / 首领立绘 / 战场背景（展示侧解析，不动 core）=====
 * core 的 FoeState 只有 name / rank / power / trait / style / el，没有 tier 与地形字段，
 * 所以这里按「名字关键词 + rank 分档 + 战斗来源」判图；判不出来一律回退旧映射或默认图。 */

type FoeTier = 'low' | 'mid' | 'high';

const FOE_STYLE_TIERS: Record<string, Record<FoeTier, SceneAssetKey>> = {
  sword: { low: 'front_foe_sword_low', mid: 'front_foe_sword_mid', high: 'front_foe_sword_high' },
  fa: { low: 'front_foe_spell_low', mid: 'front_foe_spell_mid', high: 'front_foe_spell_high' },
  body: { low: 'front_foe_body_low', mid: 'front_foe_body_mid', high: 'front_foe_body_high' },
  gui: { low: 'front_foe_gui_low', mid: 'front_foe_gui_mid', high: 'front_foe_gui_high' },
};

const FOE_BEAST_TIERS: Record<FoeTier | 'elite', SceneAssetKey> = {
  low: 'front_foe_beast_low',
  mid: 'front_foe_beast_mid',
  high: 'front_foe_beast_high',
  elite: 'front_foe_beast_elite',
};

const FOE_DEMON_TIERS: Record<FoeTier, SceneAssetKey> = {
  low: 'front_foe_demon_low',
  mid: 'front_foe_demon_high',
  high: 'front_foe_demon_high',
};

const FOE_BOSS_RULES: ReadonlyArray<readonly [RegExp, SceneAssetKey]> = [
  [/秘境|古妖王/, 'front_boss_secret'],
  [/洞窟|洞府|洞/, 'front_boss_cave'],
  [/守卫|山门|执法|护法/, 'front_boss_gate'],
];

const BATTLEFIELD_RULES: ReadonlyArray<readonly [RegExp, SceneAssetKey]> = [
  [/雪|冰|寒|霜|北原/, 'front_combat_snow'],
  [/火|焰|焚|熔|炎|丹炉/, 'front_combat_volcano'],
  [/冥|魂|鬼|幽|尸|血/, 'front_combat_nether'],
  [/洞|窟|穴|府|yaowang/, 'front_combat_cave'],
  [/遗|古|墓|墟|殿|塔|冢|jianzhong|guixu/, 'front_combat_ruin'],
];

function foeText(row: Record<string, unknown>): string {
  return [row.name, row.kind, row.species, row.race, row.title]
    .filter((item): item is string => typeof item === 'string')
    .join(' ');
}

/** 位格分档：显式 tier 优先，否则按 rank（0-2 低 / 3-6 中 / 7+ 高）。 */
function foeTier(row: Record<string, unknown>): FoeTier {
  const explicit = String(row.tier ?? '').toLowerCase();
  if (explicit === 'low' || explicit === 'mid' || explicit === 'high') return explicit;
  const rank = Number(row.rank ?? 0);
  if (!Number.isFinite(rank)) return 'low';
  return rank < 3 ? 'low' : rank < 7 ? 'mid' : 'high';
}

/** 敌人分级立绘（front_foe_*）。拿不到风格时回 null，由调用方回退旧映射。 */
export function foeTierArtKey(value: unknown): SceneAssetKey | null {
  const row = rowOf(value);
  const text = foeText(row);
  const tier = foeTier(row);
  if (/兽|妖|蛟|狼|熊|猿|雀|龟|鹰|蛊/.test(text)) {
    return row.elite === true || /精英|统领|王/.test(text)
      ? FOE_BEAST_TIERS.elite
      : FOE_BEAST_TIERS[tier];
  }
  if (/魔|煞|邪/.test(text)) return FOE_DEMON_TIERS[tier];
  const pool = FOE_STYLE_TIERS[String(row.style ?? '').toLowerCase()];
  return pool ? pool[tier] : null;
}

/** 首领立绘（front_boss_*）：只对「王 / 首领 / 守卫」类敌人出图，其余回 null。 */
export function foeBossArtKey(value: unknown): SceneAssetKey | null {
  const row = rowOf(value);
  const text = foeText(row);
  if (row.boss !== true && !/王|首领|守卫|护法|妖帅/.test(text)) return null;
  for (const [pattern, key] of FOE_BOSS_RULES) {
    if (pattern.test(text)) return key;
  }
  return null;
}

/** 敌人立绘总入口：首领 → 分级 → 旧的角色图映射（保证永远有图）。 */
export function foePortraitKey(value: unknown): SceneAssetKey {
  return foeBossArtKey(value) ?? foeTierArtKey(value) ?? foeArtKey(value);
}

/** 战场背景（front_combat_*）：按敌人名 / 战斗来源判地形，判不出回默认战场图。 */
export function battleArtKey(foe: unknown, combat?: unknown): SceneAssetKey {
  const row = rowOf(foe);
  const origin = rowOf(rowOf(combat).origin);
  const text = [foeText(row), origin.kind, origin.roomId, row.el, row.style]
    .filter((item): item is string => typeof item === 'string')
    .join(' ');
  for (const [pattern, key] of BATTLEFIELD_RULES) {
    if (pattern.test(text)) return key;
  }
  return 'front_moment_combat';
}
