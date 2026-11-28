export interface RelicDef {
  id: string;
  name: string;
  eff: string;
  kind: string;
  mul: number;
}
export const RELICS: RelicDef[] = [
  { id: 'yaowang_lu', name: '药王残炉', eff: '丹药效果 +6%', kind: 'pill', mul: 1.06 },
  { id: 'jianzhong_feng', name: '剑冢残锋', eff: '剑系招式伤害 +6%', kind: 'sword', mul: 1.06 },
  { id: 'guixu_jing', name: '归墟水镜', eff: '显圣所得 +5%', kind: 'xs', mul: 1.05 },
  { id: 'tianji_pan', name: '天机残盘', eff: '打坐修为 +3%（定息）', kind: 'cult', mul: 1.03 },
  { id: 'leiyuan_ding', name: '雷渊骨钉', eff: '斗法伤害 +5%', kind: 'dmg', mul: 1.05 },
  { id: 'xuehe_deng', name: '血河孤灯', eff: '斗法缴获 +8%', kind: 'loot', mul: 1.08 },
  { id: 'taixu_yin', name: '太虚残印', eff: '符箓之力 +8%', kind: 'tal', mul: 1.08 },
];
export function relicMultiplier(ids: unknown, kind: string): number {
  const got = Array.isArray(ids) ? ids : [];
  return RELICS.reduce(
    (mul, relic) => (got.includes(relic.id) && relic.kind === kind ? mul * relic.mul : mul),
    1,
  );
}
