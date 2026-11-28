import { relicMultiplier } from './relics.ts';

export interface FateView {
  fate?: unknown;
  benming?: unknown;
  relics?: unknown;
  fateReroll?: unknown;
  daoFruit?: unknown;
  tally?: unknown;
  bookRead?: unknown;
  insightXp?: unknown;
  merit?: unknown;
  followers?: unknown;
  karma?: unknown;
  xRealm?: unknown;
}

export interface FateInfo {
  id: string;
  name: string;
  tag: string;
  tier: number;
  gain: string;
  cost: string;
  canAdvance: boolean;
  advanceRequirement: string;
  canReroll: boolean;
}

interface FateTier {
  name?: string;
  gain: string;
  cost: string;
  reqText: string;
  req: (view: FateView) => boolean;
}

interface FateLine {
  id: string;
  name: string;
  tag: string;
  t1: { gain: string; cost: string };
  t2: FateTier;
  score: (view: FateView) => number;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readLayers(value: unknown): number {
  return Object.values(record(value)).reduce<number>((sum, layers) => sum + num(layers), 0);
}

const FATE_LINES: FateLine[] = [
  {
    id: 'danhuo',
    name: '丹火养命',
    tag: '丹',
    t1: {
      gain: '自服丹药，药力更醇（丹药效果 +25%）',
      cost: '不涉四艺的行功收效略薄（打坐修为 −5%）',
    },
    t2: {
      name: '丹炉共鸣',
      gain: '丹药效果 +40%，行功折损减半（修为 −3%）',
      cost: '药性入骨，离了丹房坐不安稳',
      reqText: '服丹满 8 次 · 境界筑基以上',
      req: (view) => num(record(view.tally).pillUsed) >= 8 && num(view.xRealm) >= 2,
    },
    score: (view) => {
      const tally = record(view.tally);
      return num(tally.pillUsed) * 3 + num(tally.pillStreak) * 2;
    },
  },
  {
    id: 'fuxin',
    name: '负薪问道',
    tag: '读',
    t1: {
      gain: '负薪之余读书更入心（道书每层额外悟道 +1）',
      cost: '负薪之资：每月固定开销 +15 灵石',
    },
    t2: {
      name: '凡尘问道',
      gain: '道书每层额外悟道 +2',
      cost: '固定开销 +15 灵石',
      reqText: '读道书满 4 层',
      req: (view) => readLayers(view.bookRead) >= 4,
    },
    score: (view) => readLayers(view.bookRead) * 3 + Math.round(num(view.insightXp) / 10),
  },
  {
    id: 'yijian',
    name: '一剑破法',
    tag: '剑',
    t1: {
      gain: '剑系招式伤害 +25%',
      cost: '符箓之力驳杂不驯（斗法符箓效果 −30%）',
    },
    t2: {
      name: '剑心通明',
      gain: '剑系招式伤害 +45%',
      cost: '同前',
      reqText: '斗法胜满 5 场 · 境界筑基以上',
      req: (view) => num(record(view.tally).warWin) >= 5 && num(view.xRealm) >= 2,
    },
    score: (view) => {
      const tally = record(view.tally);
      return num(tally.warFight) * 2 + num(tally.warWin) * 3;
    },
  },
  {
    id: 'wanxiang',
    name: '万家香火',
    tag: '神',
    t1: {
      gain: '显圣灵验，信众来得更多（显圣所得 +30%）',
      cost: '一人之力薄（斗法伤害 −8%）',
    },
    t2: {
      name: '众生愿力',
      gain: '显圣所得 +50%',
      cost: '同前',
      reqText: '功德满 40',
      req: (view) => num(view.merit) >= 40,
    },
    score: (view) => num(view.merit) * 2 + Math.round(num(view.followers) / 50),
  },
  {
    id: 'xuezhai',
    name: '血债偿心',
    tag: '杀',
    t1: {
      gain: '胜者的规矩（斗法缴获 +30%）',
      cost: '血腥气招仇家（寻仇更快）',
    },
    t2: {
      name: '血祭通幽',
      gain: '缴获 +50%',
      cost: '同前',
      reqText: '杀伐满 10 次',
      req: (view) => num(record(view.tally).kill) >= 10,
    },
    score: (view) => {
      const tally = record(view.tally);
      return (
        num(tally.kill) * 3 +
        num(tally.killMortals) * 2 +
        num(tally.bloodRite) * 3 +
        Math.round(num(view.karma) / 10)
      );
    },
  },
  {
    id: 'shouzhuo',
    name: '守拙藏锋',
    tag: '守',
    t1: {
      gain: '遁走成功率 +10%，自身卸力 +8%',
      cost: '出手收敛（斗法伤害 −10%）',
    },
    t2: {
      name: '苟道长生',
      gain: '遁走 +15%，卸力 +12%',
      cost: '同前',
      reqText: '死地脱身 2 次 · 境界筑基以上',
      req: (view) => num(record(view.tally).escapeDesperate) >= 2 && num(view.xRealm) >= 2,
    },
    score: (view) => {
      const tally = record(view.tally);
      return num(tally.escapeDesperate) * 5 + num(tally.collapseSurvive) * 3;
    },
  },
];

function lineOf(id: string): FateLine | undefined {
  return FATE_LINES.find((line) => line.id === id);
}

export function fateCandidates(view: FateView): string[] {
  const current = record(view.fate).id;
  const ranked = FATE_LINES.filter((line) => line.id !== current)
    .map((line) => ({ id: line.id, score: line.score(view) }))
    .sort((a, b) => b.score - a.score);
  const fruit = record(view.daoFruit);
  const want = fruit.kind === 'free' ? 4 : 3;
  const ids = ranked.slice(0, want).map((item) => item.id);
  if (fruit.kind === 'blood' && current !== 'xuezhai' && !ids.includes('xuezhai')) {
    if (ids.length >= want) ids[ids.length - 1] = 'xuezhai';
    else ids.push('xuezhai');
  }
  return ids;
}

export function fateChoices(view: FateView): FateInfo[] {
  return fateCandidates(view)
    .map((id) => fateInfo({ ...view, fate: { id, tier: 1 }, fateReroll: 0 }))
    .filter((info): info is FateInfo => info !== null);
}

export function fateInfo(view: FateView): FateInfo | null {
  const fate = record(view.fate);
  const line = lineOf(String(fate.id ?? ''));
  if (!line) return null;
  const tier = Math.max(1, num(fate.tier, 1));
  const def = tier >= 2 ? line.t2 : line.t1;
  return {
    id: line.id,
    name: tier >= 2 ? (line.t2.name ?? line.name) : line.name,
    tag: line.tag,
    tier,
    gain: def.gain,
    cost: def.cost,
    canAdvance: tier < 2 && line.t2.req(view),
    advanceRequirement: line.t2.reqText,
    canReroll: !num(view.fateReroll),
  };
}

export function fateMul(view: FateView, kind: string): number {
  const fate = record(view.fate);
  const tier = num(fate.tier, 1);
  let mul = 1;
  if (fate.id === 'danhuo' && kind === 'pill') mul *= tier >= 2 ? 1.4 : 1.25;
  if (fate.id === 'yijian') {
    if (kind === 'sword') mul *= tier >= 2 ? 1.45 : 1.25;
    if (kind === 'tal') mul *= tier >= 2 ? 0.85 : 0.7;
  }
  if (fate.id === 'wanxiang' && kind === 'xs') mul *= tier >= 2 ? 1.5 : 1.3;
  if (fate.id === 'wanxiang' && kind === 'dmg') mul *= 0.92;
  if (fate.id === 'xuezhai' && kind === 'loot') mul *= tier >= 2 ? 1.5 : 1.3;
  if (fate.id === 'xuezhai' && kind === 'venv') mul *= 1.5;
  if (fate.id === 'shouzhuo' && kind === 'dmg') mul *= tier >= 2 ? 0.85 : 0.9;
  const benming = record(view.benming);
  if (num(benming.tier) >= 4) {
    if (fate.id === 'yijian' && kind === 'sword') mul *= 1.1;
    if (fate.id === 'danhuo' && kind === 'pill') mul *= 1.1;
    if (kind === 'cult') mul *= 1.05;
  }
  return mul * relicMultiplier(view.relics, kind);
}

export function fateAdd(view: FateView, kind: string): number {
  const fate = record(view.fate);
  const tier = num(fate.tier, 1);
  let add = fate.id === 'fuxin' && kind === 'book' ? (tier >= 2 ? 2 : 1) : 0;
  if (fate.id === 'shouzhuo') {
    if (kind === 'flee') add = tier >= 2 ? 0.15 : 0.1;
    if (kind === 'deflect') add = tier >= 2 ? 0.12 : 0.08;
  }
  if (num(record(view.benming).tier) >= 4 && fate.id === 'fuxin' && kind === 'book') add += 1;
  return add;
}
