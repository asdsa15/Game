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
