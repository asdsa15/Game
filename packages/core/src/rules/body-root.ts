import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, FoeState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { clamp, table } from './cultivate.ts';
import { optionalTable } from './base.ts';
import {
  arr,
  bodyDef,
  computePower,
  keMul,
  log,
  n,
  rec,
  setv,
  vnum,
  view,
} from './combat-model.ts';
import { applyEffect, hasEffect, reduceEffectTicks } from './combat-effects.ts';
import { nextIntent } from './combat-intent.ts';
import { resolveDamage } from './combat-resolvers.ts';

export type AcquiredBodyId = 'jade_marrow' | 'broken_sword_body';

export interface BodyRootState {
  activeBodyId: string;
  acquiredBodies: AcquiredBodyId[];
  trackedBodyId: AcquiredBodyId;
}

export interface BodyNatalSpec {
  id: string;
  category: 'innate' | 'acquired';
  name: string;
  natalSkillId: string;
  natalSkillName: string;
  mpCost: number;
  cooldown: number;
  summary: string;
  costNote: string;
  acquiredHint: string;
  desc: string;
  forgeItemId?: string;
}

export interface RootComboSpec {
  rootId: string;
  name: string;
  short: string;
  desc: string;
}

/** 10 先天（含 8 BODIES + 2 负面体）与 2 后天成体的单一规则真源；id 与 char.json 完全对齐。 */
export const BODY_NATAL_SPECS: readonly BodyNatalSpec[] = [
  {
    id: 'sword',
    category: 'innate',
    name: '剑灵体',
    natalSkillId: 'jiemai_sword',
    natalSkillName: '截脉一剑',
    mpCost: 22,
    cooldown: 20,
    summary: '天生剑骨通明，剑招锐利（战力 +10%）',
    costNote: '护体偏薄，忌硬吃蓄力重击',
    acquiredHint: '可兼修「断剑之体」',
    desc: '凝剑意直截气脉并破甲 2 回合；目标带破绽时顺势打断其蓄力。',
  },
  {
    id: 'ice',
    category: 'innate',
    name: '冰魄灵体',
    natalSkillId: 'mirror_ice_robe',
    natalSkillName: '镜水凝衣',
    mpCost: 20,
    cooldown: 20,
    summary: '首元素水系倍率 +15%，守御自生寒镜',
    costNote: '火系术法灵力消耗略增',
    acquiredHint: '可兼修「玉髓药体」',
    desc: '寒魄化镜护周身（减伤 30%），寒气反震并迟滞敌方 2 回合。',
  },
  {
    id: 'plain',
    category: 'innate',
    name: '凡体',
    natalSkillId: 'bailian_edge',
    natalSkillName: '百炼藏锋',
    mpCost: 16,
    cooldown: 15,
    summary: '首阶淬皮成本减半，蓄势越高锋芒越盛',
    costNote: '高阶淬体耗费偏高，须靠药体化解',
    acquiredHint: '极宜兼修「玉髓药体 / 断剑之体」',
    desc: '倾尽当前势层化作百炼重斩，每层势额外增伤 18%。',
  },
  {
    id: 'dao',
    category: 'innate',
    name: '先天道体',
    natalSkillId: 'dao_harmony',
    natalSkillName: '万法归流',
    mpCost: 24,
    cooldown: 25,
    summary: '修为与香火转化 +50%，百法相融',
    costNote: '破境天劫威压偏重',
    acquiredHint: '可兼修任意后天体质',
    desc: '合聚气机并返还 15 点灵力，顺势点出敌方破绽。',
  },
  {
    id: 'nine',
    category: 'innate',
    name: '九阳圣体',
    natalSkillId: 'yang_flare',
    natalSkillName: '纯阳焚脉',
    mpCost: 22,
    cooldown: 20,
    summary: '火属术法 +30%，阳气炽烈',
    costNote: '水系调息偏缓',
    acquiredHint: '可兼修「玉髓药体」调和燥火',
    desc: '阳焰透体灼烧 3 回合；若敌已灼烧则直接引爆追加重伤。',
  },
  {
    id: 'xuan',
    category: 'innate',
    name: '玄阴体',
    natalSkillId: 'yin_veil',
    natalSkillName: '玄阴蚀骨',
    mpCost: 20,
    cooldown: 20,
    summary: '阴寒压制见长，双修增益 +25%',
    costNote: '正面承伤偏弱',
    acquiredHint: '可兼修「玉髓药体」',
    desc: '阴寒蚀骨压制敌方 2 回合，并汲取 8% 气血自养。',
  },
  {
    id: 'chun',
    category: 'innate',
    name: '纯阳体',
    natalSkillId: 'pure_sun_ward',
    natalSkillName: '昊阳镇邪',
    mpCost: 22,
    cooldown: 20,
    summary: '刚阳镇邪，首度反噬可免',
    costNote: '难走血煞左道',
    acquiredHint: '可兼修「断剑之体」',
    desc: '浩然阳气驱散自身一层负面并重创邪祟敌手。',
  },
  {
    id: 'chaos',
    category: 'innate',
    name: '混沌体',
    natalSkillId: 'chaos_shift',
    natalSkillName: '混元逆转',
    mpCost: 26,
    cooldown: 25,
    summary: '五行皆通、不受反克（克制保底 1.15）',
    costNote: '前期修为需求较高',
    acquiredHint: '百无禁忌',
    desc: '以混沌气机逆转五行克制，按高额克制结算并蓄势 +1。',
  },
  {
    id: 'frail',
    category: 'innate',
    name: '虚浮之体',
    natalSkillId: 'empty_step',
    natalSkillName: '借虚化实',
    mpCost: 14,
    cooldown: 15,
    summary: '身法轻灵、耗灵低廉',
    costNote: '气血偏薄，忌吃重击',
    acquiredHint: '极需「玉髓药体」固本',
    desc: '身形虚化获 1 次闪避并回复 12 点灵力。',
  },
  {
    id: 'sluggish',
    category: 'innate',
    name: '滞重之体',
    natalSkillId: 'heavy_anchor',
    natalSkillName: '沉岳压阵',
    mpCost: 18,
    cooldown: 20,
    summary: '守势厚重稳固',
    costNote: '起手与移位偏慢',
    acquiredHint: '契合体修震地与「断剑之体」',
    desc: '以沉重气机硬扛来势（减伤 40%），反震迟滞敌方 2 回合。',
  },
  {
    id: 'jade_marrow',
    category: 'acquired',
    name: '玉髓药体',
    forgeItemId: 'yusuidan',
    natalSkillId: 'yusui_breath',
    natalSkillName: '玉髓回春',
    mpCost: 18,
    cooldown: 25,
    summary: '解除凡体高阶淬体枷锁，丹药回复与增益 +25%',
    costNote: '需以玉髓丹（骨灵花 1 + 蓝幽草 2 + 补气草 2）洗髓成体',
    acquiredHint: '后天药体 · 可与先天本命战外切换',
    desc: '催动经脉中玉髓药力，回复 16% 气血并涤去中毒/灼烧。',
  },
  {
    id: 'broken_sword_body',
    category: 'acquired',
    name: '断剑之体',
    forgeItemId: 'duanjian_canfeng',
    natalSkillId: 'broken_edge_burst',
    natalSkillName: '残锋问心',
    mpCost: 24,
    cooldown: 20,
    summary: '剑系招式与普攻伤害 +18%，徒手亦含剑气',
    costNote: '施展残锋时自损 4% 气血以锋养意',
    acquiredHint: '后天剑体 · 可与先天本命战外切换',
    desc: '以身作鞘吐出残锋剑气，无视守势减伤并破甲 3 回合。',
  },
];

export const ROOT_COMBO_SPECS: readonly RootComboSpec[] = [
  {
    rootId: 'heaven',
    name: '单系登峰',
    short: '同系连出叠层增伤，满层透甲',
    desc: '天灵根纯一不杂：连续施展同系术法每层增伤 +12%（上限 3 层），第 3 层触发「纯元透甲」破甲 2 回合。',
  },
  {
    rootId: 'earth',
    name: '双生轮转',
    short: '双系交替出招步步增伤回灵',
    desc: '地灵根双系相生：交替施展不同五行术法，连携步数递增（增伤 +15% 并返还 6 灵力），第 3 步触发「地脉共鸣」破甲。',
  },
  {
    rootId: 'true_',
    name: '三才循生',
    short: '三系递进爆发并回气',
    desc: '真灵根三气均衡：连续施展不同系术法至第 3 步，伤害 +28% 并回复 12% 灵力。',
  },
  {
    rootId: 'pseudo',
    name: '择机替系',
    short: '杂灵根顺势借力并回气',
    desc: '伪灵根五气驳杂却能借势：施展五行术法自动补足克制倍率，累计 2 次不同系术法触发「杂而不乱」回气 10 点。',
  },
  {
    rootId: 'mutate',
    name: '异象裂变',
    short: '雷/冰/风异象引爆异常',
    desc: '变异灵根气机锐变：命中带迟滞、灼烧或压制的目标时触发异象裂变，额外增伤 20%。',
  },
];

export const ELEMENT_STARTER_SOURCES: readonly { el: string; skill: string; source: string }[] = [
  { el: 'metal', skill: '剑气纵横 / 踏锋', source: '青岳散修手札 / 青云宗外门' },
  { el: 'wood', skill: '缠木根', source: '药王谷采药人传授' },
  { el: 'water', skill: '寒水箭 / 引雾', source: '青云宗外门藏经阁' },
  { el: 'fire', skill: '焚山掌 / 蒸潮', source: '天机坊市丹炉札记' },
  { el: 'earth', skill: '落石诀 / 震地', source: '青岳古驿旧碑拓本' },
];

/** 只读推导当前体质/本命状态，绝不在读取时污染旧档或黄金 stateHash。 */
export function readBodyRootState(legacyView: Record<string, unknown>): BodyRootState {
  const flags = rec(legacyView.flags);
  const saved = rec(flags.bodyRoot);
  const innateId = String(legacyView.body || 'plain');
  const acquired = arr(saved.acquiredBodies)
    .map(String)
    .filter((id): id is AcquiredBodyId => id === 'jade_marrow' || id === 'broken_sword_body');
  const candidates = new Set<string>([innateId, ...acquired]);
  const activeBodyId = candidates.has(String(saved.activeBodyId ?? ''))
    ? String(saved.activeBodyId)
    : innateId;
  const trackedRaw = String(saved.trackedBodyId ?? 'jade_marrow');
  const trackedBodyId: AcquiredBodyId =
    trackedRaw === 'broken_sword_body' ? 'broken_sword_body' : 'jade_marrow';
  return { activeBodyId, acquiredBodies: acquired, trackedBodyId };
}

export function bodySpecById(id: string): BodyNatalSpec | null {
  return BODY_NATAL_SPECS.find((row) => row.id === id) ?? null;
}

/**
 * 体质真源：内容表 BODY_NATAL_EXT 优先，core 常量兜底。
 *
 * 扩展表让设计者可直接改体质文案与本命参数；常量保留是为了让
 * 无 ctx 的前端视图（BodyRootDrawer）与旧档读取仍能工作。
 */
export function bodySpecByIdWithContent(ctx: CmdCtx, id: string): BodyNatalSpec | null {
  const rows = optionalTable<Record<string, unknown>[]>(ctx, 'BODY_NATAL_EXT') ?? [];
  const found = rows.find((row) => String(row.id ?? '') === id);
  return found ? (found as unknown as BodyNatalSpec) : bodySpecById(id);
}

/** 根型真源：内容表 ROOT_COMBO_EXT 优先，core 常量兜底。 */
export function rootComboSpecOfWithContent(ctx: CmdCtx, rootId: unknown): RootComboSpec | null {
  const id = String(rootId ?? '');
  const rows = optionalTable<Record<string, unknown>[]>(ctx, 'ROOT_COMBO_EXT') ?? [];
  const found = rows.find((row) => String(row.rootId ?? '') === id);
  if (found) return found as unknown as RootComboSpec;
  return rootComboSpecOf(rootId);
}

/** 五系入门术法学习来源：内容表优先，core 常量兜底。 */
export function elementStarterSourcesWithContent(
  ctx: CmdCtx,
): readonly { el: string; skill: string; source: string }[] {
  const rows = optionalTable<Record<string, unknown>[]>(ctx, 'ELEMENT_STARTER_SOURCES');
  if (!rows?.length) return ELEMENT_STARTER_SOURCES;
  return rows as unknown as readonly { el: string; skill: string; source: string }[];
}

export function rootComboSpecOf(rootId: unknown): RootComboSpec | null {
  const key = String(rootId ?? '');
  return ROOT_COMBO_SPECS.find((row) => row.rootId === key) ?? null;
}

export function activeBodyNatalSpec(ctx: CmdCtx): BodyNatalSpec | null {
  const state = readBodyRootState(view(ctx));
  return bodySpecByIdWithContent(ctx, state.activeBodyId) ?? bodySpecByIdWithContent(ctx, 'plain');
}

/** 规则修复：冰魄首元素水倍率、凡体淬皮首阶成本与玉髓药体费用解除、断剑之体剑伤加成。 */
export function bodyCombatModifiers(ctx: CmdCtx): {
  waterFirstMul: number;
  swordMul: number;
  pillGainMul: number;
  ignorePillPenalty: boolean;
  quenchMulOverride: number | null;
} {
  const cult = requireCultivate(ctx.s);
  const state = readBodyRootState(view(ctx));
  const hasIce = cult.body === 'ice' || state.activeBodyId === 'ice';
  const hasBrokenSword =
    state.acquiredBodies.includes('broken_sword_body') ||
    state.activeBodyId === 'broken_sword_body';
  const hasJadeMarrow =
    state.acquiredBodies.includes('jade_marrow') || state.activeBodyId === 'jade_marrow';
  const quenchMulOverride: number | null = hasJadeMarrow ? 1 : null;
  return {
    waterFirstMul: hasIce && cult.rootEls[0] === 'water' ? 1.15 : 1,
    swordMul: hasBrokenSword ? 1.18 : 1,
    pillGainMul: hasJadeMarrow ? 1.25 : 1,
    ignorePillPenalty: hasJadeMarrow,
    quenchMulOverride,
  };
}

/** 战外切换运行体质/本命（战斗或破境仪式中锁定）。 */
export function switchActiveBody(ctx: CmdCtx, targetId: string): { ok: boolean; reason?: string } {
  if (ctx.s.meta.phase === 'combat') {
    return { ok: false, reason: '斗法之中气机已定，不可切换主运体质' };
  }
  const cult = requireCultivate(ctx.s);
  if (cult.breakRitual) {
    return { ok: false, reason: '破境仪式进行中，不可切换主运体质' };
  }
  const state = readBodyRootState(view(ctx));
  const allowed = new Set<string>([String(cult.body || 'plain'), ...state.acquiredBodies]);
  if (!allowed.has(targetId)) {
    return { ok: false, reason: '尚未修成此体质' };
  }
  const flags = rec(view(ctx).flags);
  flags.bodyRoot = { ...state, activeBodyId: targetId };
  setv(ctx, 'flags', flags);
  const spec = bodySpecByIdWithContent(ctx, targetId);
  log(ctx, `调转周身气机，主运体质切为「${spec?.name ?? targetId}」。`, 'good');
  return { ok: true };
}

/** 确认服用玉髓丹/炼化断剑成体（支持直接耗玉髓丹材料炼服，防批量误服）。 */
export function forgeAcquiredBody(
  ctx: CmdCtx,
  bodyId: AcquiredBodyId,
): { ok: boolean; reason?: string } {
  if (ctx.s.meta.phase === 'combat') {
    return { ok: false, reason: '斗法中不可炼化后天体质' };
  }
  const cult = requireCultivate(ctx.s);
  if (cult.breakRitual) {
    return { ok: false, reason: '破境仪式中不可炼化后天体质' };
  }
  const state = readBodyRootState(view(ctx));
  if (state.acquiredBodies.includes(bodyId)) {
    return { ok: false, reason: '已修成此体，无需重复炼化' };
  }

  const bag = rec(view(ctx).bag);
  const bagMat = rec(view(ctx).bagMat);
  if (bodyId === 'jade_marrow') {
    if (n(bag.yusuidan) > 0) {
      bag.yusuidan = n(bag.yusuidan) - 1;
      setv(ctx, 'bag', bag);
    } else if (n(bagMat.gulingHua) >= 1 && n(bagMat.lanyouCao) >= 2 && n(bagMat.buqiCao) >= 2) {
      bagMat.gulingHua = n(bagMat.gulingHua) - 1;
      bagMat.lanyouCao = n(bagMat.lanyouCao) - 2;
      bagMat.buqiCao = n(bagMat.buqiCao) - 2;
      setv(ctx, 'bagMat', bagMat);
    } else {
      return {
        ok: false,
        reason: '需玉髓丹 1 枚，或备齐骨灵花 1 + 蓝幽草 2 + 补气草 2 现场炼服',
      };
    }
  } else {
    if (n(bagMat.duanjian_canfeng) > 0) {
      bagMat.duanjian_canfeng = n(bagMat.duanjian_canfeng) - 1;
      setv(ctx, 'bagMat', bagMat);
    } else if (n(bag.duanjian_canfeng) > 0) {
      bag.duanjian_canfeng = n(bag.duanjian_canfeng) - 1;
      setv(ctx, 'bag', bag);
    } else {
      return { ok: false, reason: '缺少北原断剑残锋，需于北原剑冢取得机缘' };
    }
  }

  const flags = rec(view(ctx).flags);
  flags.bodyRoot = {
    ...state,
    acquiredBodies: [...state.acquiredBodies, bodyId],
    activeBodyId: bodyId,
  };
  setv(ctx, 'flags', flags);
  const spec = bodySpecByIdWithContent(ctx, bodyId);
  log(ctx, `药力与道意透入百骸，后天成体「${spec?.name ?? bodyId}」已成！`, 'good');
  return { ok: true };
}

/** 结算体质本命技（独立于 shenTong 数组，不污染境界战力乘区）。 */
export function executeBodyNatalSkill(
  ctx: CmdCtx,
  combat: CombatState,
): { damage: number; note: string } | null {
  const spec = activeBodyNatalSpec(ctx);
  if (!spec) return null;
  if (vnum(ctx, 'mp') < spec.mpCost) return null;
  setv(ctx, 'mp', vnum(ctx, 'mp') - spec.mpCost);

  const foe = rec(combat.foe) as unknown as FoeState;
  const ratio = clamp(Math.sqrt(computePower(ctx) / Math.max(1, foe.power)), 0.25, 2.4);
  const body = bodyDef(ctx);
  const ke = Math.max(
    keMul(ctx, requireCultivate(ctx.s).rootEls[0], foe.el),
    n(body.keFloor, 0) || 0,
  );
  const baseDmg = resolveDamage({
    ratio,
    foeMax: foe.hpMax,
    base: 0.21,
    mult: 1,
    ke,
    atk: 0,
    fate: 1,
    buff: 1,
    pre: 1,
    deflect: 0,
    observed: true,
    shred: 0,
    shredV: 0,
    guard: 0,
    variance: 0.96 + ctx.rng.next() * 0.08,
  });

  if (spec.natalSkillId === 'jiemai_sword') {
    const marked = hasEffect(combat, 'foe', 'mark');
    const intent = nextIntent(combat);
    if (marked && intent?.type === 'charge') {
      applyEffect(ctx, combat, 'foe', { type: 'interrupt', source: 'body_natal' });
    }
    applyEffect(ctx, combat, 'foe', { type: 'shred', turns: 2, v: 0.2 });
    return {
      damage: Math.round(baseDmg * (marked ? 1.32 : 1.05)),
      note: `【${spec.natalSkillName}】剑意截脉，破甲 2 回合${marked ? '并顺势打断其蓄力' : ''}`,
    };
  }
  if (spec.natalSkillId === 'mirror_ice_robe') {
    applyEffect(ctx, combat, 'me', { type: 'shield', source: 'body_natal', value: 0.3 });
    applyEffect(ctx, combat, 'foe', { type: 'slow', turns: 2 });
    return {
      damage: Math.round(baseDmg * 0.65),
      note: `【${spec.natalSkillName}】寒魄凝镜护身（减伤 30%），寒气迟滞敌身`,
    };
  }
  if (spec.natalSkillId === 'bailian_edge') {
    const layers = Math.max(1, n(combat.shiLayers, 0));
    combat.shiLayers = 0;
    return {
      damage: Math.round(baseDmg * (1 + layers * 0.18)),
      note: `【${spec.natalSkillName}】倾尽 ${layers} 层蓄势化作百炼一斩`,
    };
  }
  if (spec.natalSkillId === 'yusui_breath') {
    const heal = Math.max(8, Math.round(vnum(ctx, 'hpMax') * 0.16));
    setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
    reduceEffectTicks(combat, 'me', 'poison');
    reduceEffectTicks(combat, 'me', 'burn');
    return {
      damage: 0,
      note: `【${spec.natalSkillName}】玉髓生津，气血 +${heal} 并涤去余毒燥火`,
    };
  }
  if (spec.natalSkillId === 'broken_edge_burst') {
    const selfCost = Math.max(2, Math.round(vnum(ctx, 'hpMax') * 0.04));
    setv(ctx, 'hp', Math.max(1, vnum(ctx, 'hp') - selfCost));
    applyEffect(ctx, combat, 'foe', { type: 'shred', turns: 3, v: 0.25 });
    return {
      damage: Math.round(baseDmg * 1.38),
      note: `【${spec.natalSkillName}】以身养锋（气血 −${selfCost}），残锋撕裂护体`,
    };
  }
  if (spec.natalSkillId === 'dao_harmony') {
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + 15));
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 2 });
    return {
      damage: Math.round(baseDmg * 0.9),
      note: `【${spec.natalSkillName}】万法归流，回灵 +15 并点出破绽`,
    };
  }
  if (spec.natalSkillId === 'yang_flare') {
    const burning = hasEffect(combat, 'foe', 'burn');
    applyEffect(ctx, combat, 'foe', { type: 'burn', turns: 3, mul: 1, source: 'body_natal' });
    return {
      damage: Math.round(baseDmg * (burning ? 1.35 : 1.05)),
      note: `【${spec.natalSkillName}】纯阳焚脉${burning ? '引爆旧焰' : '点燃灼烧 3 回合'}`,
    };
  }
  if (spec.natalSkillId === 'yin_veil') {
    const heal = Math.max(4, Math.round(vnum(ctx, 'hpMax') * 0.08));
    setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
    applyEffect(ctx, combat, 'foe', { type: 'weaken', turns: 2 });
    return {
      damage: Math.round(baseDmg * 0.95),
      note: `【${spec.natalSkillName}】玄阴蚀骨，压制敌势并回气血 +${heal}`,
    };
  }
  if (spec.natalSkillId === 'pure_sun_ward') {
    reduceEffectTicks(combat, 'me', 'poison');
    reduceEffectTicks(combat, 'me', 'lock');
    return {
      damage: Math.round(baseDmg * 1.2),
      note: `【${spec.natalSkillName}】昊阳镇邪，净除负面并破邪重击`,
    };
  }
  if (spec.natalSkillId === 'chaos_shift') {
    combat.shiLayers = Math.min(4, n(combat.shiLayers, 0) + 1);
    return {
      damage: Math.round(baseDmg * 1.25),
      note: `【${spec.natalSkillName}】混元逆转五行，蓄势 +1`,
    };
  }
  if (spec.natalSkillId === 'empty_step') {
    applyEffect(ctx, combat, 'me', { type: 'dodge', source: 'body_natal' });
    setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + 12));
    return { damage: 0, note: `【${spec.natalSkillName}】借虚化实，获闪避并回灵 +12` };
  }
  applyEffect(ctx, combat, 'me', { type: 'shield', source: 'body_natal', value: 0.4 });
  applyEffect(ctx, combat, 'foe', { type: 'slow', turns: 2 });
  return {
    damage: Math.round(baseDmg * 0.7),
    note: `【${spec.natalSkillName}】沉岳压阵（减伤 40%，敌方迟滞）`,
  };
}

/** 只读读取战前备用招式（最多 2 招）。 */
export function readReserveSkills(legacyView: Record<string, unknown>): string[] {
  const flags = rec(legacyView.flags);
  return arr(flags.reserveSkills).map(String).filter(Boolean).slice(0, 2);
}

/** 战前增减备用招式（最多 2 招，存 flags.reserveSkills）。 */
export function toggleReserveSkill(ctx: CmdCtx, skillId: string): { ok: boolean; reason?: string } {
  if (ctx.s.meta.phase === 'combat') return { ok: false, reason: '斗法之中不可调整备用招式' };
  const current = readReserveSkills(view(ctx));
  const idx = current.indexOf(skillId);
  const flags = rec(view(ctx).flags);
  if (idx >= 0) {
    current.splice(idx, 1);
    flags.reserveSkills = current;
    setv(ctx, 'flags', flags);
    log(ctx, `移出备用招式「${skillId}」。`);
    return { ok: true };
  }
  if (current.length >= 2) return { ok: false, reason: '备用招式已满（最多 2 招）' };
  flags.reserveSkills = [...current, skillId];
  setv(ctx, 'flags', flags);
  log(ctx, `将「${skillId}」设为战前备用招式。`, 'good');
  return { ok: true };
}

/** 供 combat-action 直接调用的本命技/临阵换招入口（含冷却写入与不可用提示）。 */
export function executeCombatBodyOrSwap(
  ctx: CmdCtx,
  combat: CombatState,
  sub: string,
  arg: unknown,
): { damage: number; note: string; accepted: boolean } {
  if (sub === 'swap_skill') {
    if (combat.skillSwapUsed) {
      log(ctx, '本场已换过招式。');
      return { damage: 0, note: '', accepted: false };
    }
    const id = String(arg ?? '');
    if (!id || !readReserveSkills(view(ctx)).includes(id)) {
      return { damage: 0, note: '', accepted: false };
    }
    combat.skillSwapUsed = true;
    combat.swappedInSkill = id;
    combat.playerNextAt = n(combat.clock) + 2;
    const row = table<Record<string, unknown>[]>(ctx, 'SKILLS').find((s) => String(s.id) === id);
    const label = String(row?.name ?? (id.startsWith('fa:') ? id.slice(3) : id));
    return {
      damage: 0,
      note: `临阵换招：启用备用招式「${label}」（耗 2 拍）`,
      accepted: true,
    };
  }
  return executeCombatBodyNatal(ctx, combat);
}

/** 供 combat-action 直接调用的本命技入口（含冷却写入与不可用提示）。 */
export function executeCombatBodyNatal(
  ctx: CmdCtx,
  combat: CombatState,
): { damage: number; note: string; accepted: boolean } {
  const res = executeBodyNatalSkill(ctx, combat);
  if (!res) return { damage: 0, note: '', accepted: false };
  const spec = activeBodyNatalSpec(ctx);
  if (spec) {
    combat.cooldowns = {
      ...(combat.cooldowns ?? {}),
      [`body_natal:${spec.natalSkillId}`]: n(combat.clock) + spec.cooldown,
    };
  }
  return { damage: res.damage, note: res.note, accepted: true };
}

/** 5 系灵根连招结算（地灵根/伪灵根 + P2 天/真/变异灵根）。 */
export function advanceRootCombo(
  ctx: CmdCtx,
  combat: CombatState,
  skillKind: string,
): { extraMul: number; note: string } {
  const elemental = new Set(['metal', 'wood', 'water', 'fire', 'earth', 'thunder', 'sword']);
  if (!elemental.has(skillKind)) return { extraMul: 1, note: '' };
  const el = skillKind === 'sword' ? 'metal' : skillKind;
  const cult = requireCultivate(ctx.s);
  const chain = rec(combat.rootChain);
  const lastEl = String(chain.lastEl ?? '');
  const step = n(chain.step, 0);
  const foe = rec(combat.foe) as unknown as FoeState;

  if (cult.root === 'earth') {
    const nextStep = lastEl && lastEl !== el ? step + 1 : 1;
    combat.rootChain = { lastEl: el, step: nextStep, label: '双生轮转' };
    if (nextStep >= 3) {
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + 6));
      applyEffect(ctx, combat, 'foe', { type: 'shred', turns: 2, v: 0.2 });
      combat.rootChain = { lastEl: el, step: 0, label: '双生轮转' };
      return { extraMul: 1.28, note: '双生轮转·地脉共鸣（回灵 +6，破甲）' };
    }
    if (nextStep === 2) {
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + 6));
      return { extraMul: 1.15, note: '双生轮转 2/3（增伤 15%，回灵 +6）' };
    }
    return { extraMul: 1, note: '' };
  }

  if (cult.root === 'pseudo') {
    const nextStep = lastEl && lastEl !== el ? step + 1 : 1;
    combat.rootChain = { lastEl: el, step: nextStep, label: '择机替系' };
    const elements = table<Record<string, Record<string, unknown>>>(ctx, 'ELEMENTS');
    const countersFoe = elements[el]?.ke === foe.el;
    if (nextStep >= 2) {
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + 10));
      combat.rootChain = { lastEl: el, step: 0, label: '择机替系' };
      return { extraMul: countersFoe ? 1.14 : 1.08, note: '择机替系·杂而不乱（回气 +10）' };
    }
    return { extraMul: countersFoe ? 1.1 : 1.04, note: '择机替系（借势补克）' };
  }

  if (cult.root === 'heaven') {
    const nextStep = lastEl === el ? Math.min(3, step + 1) : 1;
    combat.rootChain = { lastEl: el, step: nextStep, label: '单系登峰' };
    if (nextStep >= 3) {
      applyEffect(ctx, combat, 'foe', { type: 'shred', turns: 2, v: 0.2 });
      combat.rootChain = { lastEl: el, step: 0, label: '单系登峰' };
      return { extraMul: 1.3, note: '单系登峰·纯元透甲' };
    }
    if (nextStep === 2) return { extraMul: 1.12, note: '单系登峰 2/3（增伤 12%）' };
    return { extraMul: 1, note: '' };
  }

  if (cult.root === 'true_') {
    const nextStep = lastEl && lastEl !== el ? step + 1 : 1;
    combat.rootChain = { lastEl: el, step: nextStep, label: '三才循生' };
    if (nextStep >= 3) {
      const gain = Math.max(8, Math.round(vnum(ctx, 'mpMax') * 0.12));
      setv(ctx, 'mp', Math.min(vnum(ctx, 'mpMax'), vnum(ctx, 'mp') + gain));
      combat.rootChain = { lastEl: el, step: 0, label: '三才循生' };
      return { extraMul: 1.26, note: `三才循生圆满（回灵 +${gain}）` };
    }
    return { extraMul: 1, note: '' };
  }

  if (cult.root === 'mutate') {
    const hasDebuff =
      hasEffect(combat, 'foe', 'slow') ||
      hasEffect(combat, 'foe', 'burn') ||
      hasEffect(combat, 'foe', 'weaken');
    if (hasDebuff) {
      combat.rootChain = { lastEl: el, step: 1, label: '异象裂变' };
      return { extraMul: 1.2, note: '异象裂变（引爆异常，增伤 20%）' };
    }
  }

  return { extraMul: 1, note: '' };
}
