import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, buyPriceOf, salePriceRow, sellUnitPriceOf } from '@wendao/core';

export type ContentSource = Readonly<Record<string, unknown>>;
export type LegacyView = Record<string, unknown>;
export type MarketCategory = 'pill' | 'tal' | 'mat';

export interface PanelAction {
  name: string;
  args: unknown[];
  label: string;
  hint: string;
  disabledReason?: string;
}

export interface MarketItem {
  id: string;
  name: string;
  category: MarketCategory;
  description: string;
  price: number;
  owned: number;
  disabledReason?: string;
}

export interface SellItem {
  id: string;
  name: string;
  category: MarketCategory | 'item';
  count: number;
  unitPrice: number;
  disabledReason?: string;
}

export interface MarketModel {
  stones: number;
  buy: MarketItem[];
  sell: SellItem[];
}

export interface MaterialNeed {
  id: string;
  name: string;
  need: number;
  owned: number;
}

export interface RecipeModel {
  id: string;
  name: string;
  description: string;
  level: number;
  /** 黄/玄/地三阶（huang/xuan/di），供产物插画映射。 */
  tier: string;
  baseRate: number;
  materials: MaterialNeed[];
  action: PanelAction | null;
}

export interface CraftBookModel {
  id: string;
  name: string;
  tier: string;
  price: number;
  learned: boolean;
  action: PanelAction | null;
}

export interface CraftArtModel {
  id: string;
  name: string;
  description: string;
  statName: string;
  statValue: number;
  level: number;
  experience: number;
  nextNeed: number | null;
  recipes: RecipeModel[];
  books: CraftBookModel[];
}

export interface GatherSpotModel {
  id: string;
  name: string;
  drops: string[];
  /** 单键采集走 do_gather [id, n]；n 为步进值或 'max'（=原「采尽本月」）。 */
  action: PanelAction | null;
}

export interface CraftModel {
  arts: CraftArtModel[];
  spots: GatherSpotModel[];
}

export interface SectTaskModel {
  id: string;
  name: string;
  description: string;
  contribution: number;
  risk: number;
  action: PanelAction | null;
}

export interface SectSkillModel {
  id: string;
  name: string;
  level: string;
  price: number;
  learned: boolean;
  action: PanelAction | null;
}

export interface SectFactionModel {
  id: string;
  name: string;
  stance: string;
  chosen: boolean;
  action: PanelAction | null;
}

export interface SectBuildingModel {
  id: string;
  name: string;
  level: number;
  nextCost: number | null;
  effect: string;
  art: string;
  action: PanelAction | null;
}

export interface SectModel {
  joined: boolean;
  name: string;
  rankName: string;
  rankIndex: number;
  rankDescription: string;
  hallName: string;
  peakName: string;
  contribution: number;
  prestige: number;
  factionName: string;
  nextRankName: string;
  nextRankNeed: number | null;
  promotion: PanelAction | null;
  duty: PanelAction | null;
  factions: SectFactionModel[];
  buildings: SectBuildingModel[];
  tournament: PanelAction | null;
  tasks: SectTaskModel[];
  skills: SectSkillModel[];
}

const CATEGORY_NAMES: Record<MarketCategory, string> = {
  pill: '丹药',
  tal: '符箓',
  mat: '材料',
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function rows(content: ContentSource, key: string): Record<string, unknown>[] {
  const value = content[key];
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          !!row && typeof row === 'object' && !Array.isArray(row),
      )
    : [];
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** 仅允许生成 core 已登记的动作，避免把未知命令发给世界动作总线。 */
export function makeWorldAction(
  name: string,
  args: unknown[],
  label: string,
  hint: string,
  disabledReason?: string,
): PanelAction | null {
  if (!(WORLD_ACTIONS as readonly string[]).includes(name)) return null;
  return { name, args: [...args], label, hint, ...(disabledReason ? { disabledReason } : {}) };
}

function buyPrice(row: Record<string, unknown>, legacy: LegacyView): number {
  return buyPriceOf(row, {
    fateId: text(record(legacy.fate).id),
    fame: num(legacy.fame),
    month: num(legacy.month, 1),
    merit: num(legacy.merit),
    karma: num(legacy.karma),
  });
}

function itemDescription(row: Record<string, unknown>): string {
  return text(row.desc) || text(row.eff) || text(row.note);
}

export function buildMarketModel(
  legacy: LegacyView,
  content: ContentSource = CONTENT,
): MarketModel {
  const stones = Math.max(0, num(legacy.stones));
  const bag = record(legacy.bag);
  const bagMat = record(legacy.bagMat);
  const talismans = record(legacy.talismans);
  const cultivation = text(legacy.cultivation, 'xian');
  const shop = rows(content, 'SHOP');
  const pills = rows(content, 'PILL_EXT');
  const materials = rows(content, 'MATERIAL_EXT');
  const talismanRows = rows(content, 'TALISMANS');

  const buy: MarketItem[] = [];
  for (const row of shop) {
    const category = text(row.cat) as MarketCategory;
    const id = text(row.id);
    if (!id || !(category in CATEGORY_NAMES) || typeof row.price !== 'number') continue;
    const price = buyPrice(row, legacy);
    let disabledReason = stones < price ? '灵石不足' : undefined;
    if (row.type === 'xiang' && cultivation === 'xian') disabledReason = '仅神道可用';
    if (row.type === 'land') disabledReason = disabledReason ?? '此物暂不在坊市出售';
    const owned = category === 'mat' ? bagMat : category === 'tal' ? talismans : bag;
    buy.push({
      id,
      name: text(row.name, id),
      category,
      description: itemDescription(row),
      price,
      owned: Math.max(0, num(owned[id])),
      ...(disabledReason ? { disabledReason } : {}),
    });
  }

  const sell: SellItem[] = [];
  const seen = new Set<string>();
  const shopById = new Map(shop.map((row) => [text(row.id), row]));
  const pushSell = (
    row: Record<string, unknown>,
    category: SellItem['category'],
    count: number,
  ): void => {
    const id = text(row.id);
    if (!id || seen.has(id) || count < 1 || typeof row.price !== 'number') return;
    const quote = salePriceRow(row, shopById.get(id));
    if (!quote) return;
    seen.add(id);
    sell.push({
      id,
      name: text(row.name, id),
      category,
      count: Math.floor(count),
      unitPrice: sellUnitPriceOf(quote),
    });
  };

  for (const row of pills) pushSell(row, 'pill', num(bag[text(row.id)]));
  for (const row of talismanRows) pushSell(row, 'tal', num(talismans[text(row.id)]));
  for (const row of materials) pushSell(row, 'mat', num(bagMat[text(row.id)]));
  for (const row of shop) {
    if (row.cat === 'art' || row.cat === 'mat' || row.type === 'land') continue;
    pushSell(row, 'item', num(bag[text(row.id)]));
  }

  return { stones, buy, sell };
}

export function buildCraftModel(legacy: LegacyView, content: ContentSource = CONTENT): CraftModel {
  const levels = rows(content, 'CRAFT_LEVELS').sort((a, b) => num(a.lv) - num(b.lv));
  const craftLevels = record(legacy.craftLv);
  const craftExperience = record(legacy.craft);
  const learnedArts = new Set(stringList(legacy.learnedArts));
  const bagMat = record(legacy.bagMat);
  const materialRows = rows(content, 'MATERIAL_EXT');
  const recipes = rows(content, 'RECIPES');
  const books = rows(content, 'CRAFT_BOOKS');

  const arts = rows(content, 'CRAFT_ARTS').map((art): CraftArtModel => {
    const id = text(art.id);
    const level = Math.max(1, Math.trunc(num(craftLevels[id], 1)));
    const next = levels.find((row) => num(row.lv) === level + 1);
    const artRecipes = recipes
      .filter((recipe) => recipe.kind === id)
      .map((recipe): RecipeModel => {
        const recipeId = text(recipe.id);
        const materials = Object.entries(record(recipe.mats))
          .map(([materialId, rawNeed]): MaterialNeed => {
            const need = Math.max(1, Math.trunc(num(rawNeed, 1)));
            return {
              id: materialId,
              name: text(materialRows.find((row) => row.id === materialId)?.name) || materialId,
              need,
              owned: Math.max(0, num(bagMat[materialId])),
            };
          })
          .filter((material) => material.need > 0);
        const missing = materials.filter((material) => material.owned < material.need);
        const disabledReason = missing.length
          ? `缺少${missing.map((material) => `${material.name}×${material.need - material.owned}`).join('、')}`
          : undefined;
        return {
          id: recipeId,
          name: text(recipe.name, recipeId),
          description: text(recipe.note),
          level: Math.max(1, Math.trunc(num(recipe.lv, 1))),
          tier: text(recipe.tier, 'huang'),
          baseRate: num(recipe.base),
          materials,
          action: makeWorldAction(
            'do_craftgo',
            [recipeId],
            `制作${text(recipe.name, recipeId)}`,
            '开炉一次，推进一月',
            disabledReason,
          ),
        };
      });
    const artBooks = books
      .filter((book) => book.art === id)
      .map((book): CraftBookModel => {
        const bookId = text(book.id);
        const learned = learnedArts.has(id);
        const price = Math.max(0, num(book.price));
        const disabledReason = learned
          ? '已学会此艺'
          : num(legacy.stones) < price
            ? '灵石不足'
            : undefined;
        return {
          id: bookId,
          name: text(book.name, bookId),
          tier: text(book.tier),
          price,
          learned,
          action: makeWorldAction(
            'do_learnart',
            [bookId],
            `研习${text(book.name, bookId)}`,
            '花费灵石，习得此艺',
            disabledReason,
          ),
        };
      });
    const statName = text(art.stat);
    return {
      id,
      name: text(art.name, id),
      description: text(art.desc),
      statName,
      statValue: num(record(legacy.stats)[statName]),
      level,
      experience: Math.max(0, num(craftExperience[id])),
      nextNeed: next ? num(next.need) : null,
      recipes: artRecipes,
      books: artBooks,
    };
  });

  const seenSpots = new Set<string>();
  const spots: GatherSpotModel[] = [];
  for (const key of ['REGIONS', 'GATHER_SPOTS']) {
    for (const spot of rows(content, key)) {
      const id = text(spot.id);
      const drops = stringList(spot.drops);
      if (!id || seenSpots.has(id) || !drops.length) continue;
      seenSpots.add(id);
      spots.push({
        id,
        name: text(spot.name, id),
        drops,
        action: makeWorldAction('do_gather', [id, 1], '采集', '往返一趟，推进一月'),
      });
    }
  }

  return { arts, spots };
}

export function buildSectModel(legacy: LegacyView, content: ContentSource = CONTENT): SectModel {
  const sectValue = legacy.sect;
  const sect = record(sectValue);
  const joined = !!sectValue && typeof sectValue === 'object' && !Array.isArray(sectValue);
  const data = record(content.SECT);
  const ranks = rows(data, 'ranks');
  const rankIndex = Math.max(0, Math.trunc(num(sect.rank)));
  const rank = ranks[rankIndex] ?? {};
  const nextRank = ranks[rankIndex + 1];
  const contribution = Math.max(0, num(sect.contrib));
  const nextRankNeed = nextRank ? Math.max(0, num(nextRank.need)) : null;
  const promotionReason = !nextRank
    ? '已至最高职位'
    : contribution < (nextRankNeed ?? 0)
      ? `尚缺 ${(nextRankNeed ?? 0) - contribution} 贡献`
      : undefined;
  const halls = stringList(data.halls);
  const peaks = stringList(data.peaks);
  const peak = sect.peak;
  const tasks = joined
    ? rows(data, 'tasks').map((task, index): SectTaskModel => {
        const id = text(task.id);
        return {
          id,
          name: text(task.name, id),
          description: text(task.desc),
          contribution: Math.max(0, num(task.contrib)),
          risk: Math.min(1, Math.max(0, num(task.risk))),
          action: makeWorldAction(
            'do_secttask',
            [index],
            `领取${text(task.name, '宗门任务')}`,
            '完成差事，推进一月',
          ),
        };
      })
    : [];

  const skillPrices = record(content.SKILL_PRICE);
  const knownSkills = new Set(stringList(legacy.skillsKnown));
  const skills = joined
    ? rows(content, 'SKILLS').map((skill): SectSkillModel => {
        const id = text(skill.id);
        const level = text(skill.lvl);
        const price = Math.max(0, num(skillPrices[level]));
        const learned = knownSkills.has(id);
        const disabledReason = learned
          ? '已学会此术法'
          : contribution < price
            ? `尚缺 ${price - contribution} 贡献`
            : undefined;
        return {
          id,
          name: text(skill.name, id),
          level,
          price,
          learned,
          action: makeWorldAction(
            'do_libskill',
            [id],
            `换取${text(skill.name, id)}`,
            '以贡献换取术法',
            disabledReason,
          ),
        };
      })
    : [];

  const growth = rows(content, 'SECT_GROWTH');
  const prestige = Math.max(0, num(sect.prestige));
  const factionId = text(sect.faction);
  const factionRow = growth.find((row) => row.kind === 'faction' && text(row.id) === factionId);
  const month = Math.max(1, Math.trunc(num(legacy.month, 1)));
  const dutyTurn = Math.trunc(num(record(sect.duty).turn));
  const duty = joined
    ? makeWorldAction(
        'do_sectduty',
        [],
        '领一桩差事',
        '本月一次，贡献与声望入账',
        dutyTurn === month ? '本月差事已领' : undefined,
      )
    : null;
  const factions = joined
    ? growth
        .filter((row) => row.kind === 'faction')
        .map((row): SectFactionModel => {
          const id = text(row.id);
          const chosen = id === factionId;
          const disabledReason = chosen
            ? '已入此脉'
            : factionId
              ? '派系已定'
              : rankIndex < 1
                ? '内门以下不议派系'
                : undefined;
          return {
            id,
            name: text(row.name, id),
            stance: text(row.stance),
            chosen,
            action: makeWorldAction(
              'do_sectfaction',
              [id],
              `入${text(row.name, id)}一脉`,
              text(row.monthlyEvent),
              disabledReason,
            ),
          };
        })
    : [];
  const buildingsRaw = record(sect.buildings);
  const buildings = joined
    ? growth
        .filter((row) => row.kind === 'building')
        .map((row): SectBuildingModel => {
          const id = text(row.id);
          const levels = Array.isArray(row.levels) ? row.levels.map(record) : [];
          const level = Math.min(levels.length, Math.max(0, Math.trunc(num(buildingsRaw[id]))));
          const next = levels[level];
          const cost = next ? Math.max(0, num(next.cost)) : null;
          const disabledReason =
            cost == null
              ? '已至顶层'
              : contribution < cost
                ? `尚缺 ${cost - contribution} 贡献`
                : undefined;
          return {
            id,
            name: text(row.name, id),
            level,
            nextCost: cost,
            effect: text(next?.effect) || text(levels[level - 1]?.effect),
            art: text(row.art),
            action: makeWorldAction(
              'do_sectbuild',
              [id],
              `重修${text(row.name, id)}`,
              '以贡献升级',
              disabledReason,
            ),
          };
        })
    : [];
  const year = Math.floor((month - 1) / 12) + 1;
  const tournaments = Array.isArray(sect.tournaments) ? sect.tournaments.map(record) : [];
  const entered = tournaments.some((item) => Math.trunc(num(item.year)) === year);
  const bestRank = tournaments.reduce(
    (min, item) => Math.min(min, Math.trunc(num(item.rank)) || 999),
    999,
  );
  const tournament = joined
    ? makeWorldAction(
        'do_secttournament',
        [],
        '赴宗门大比',
        bestRank < 999 ? `上届第 ${bestRank} 名` : '每年一次',
        entered ? '今年大比已过' : undefined,
      )
    : null;

  return {
    joined,
    name: text(data.name, '青云宗'),
    rankName: text(rank.name, joined ? '记名弟子' : '散修'),
    rankIndex,
    rankDescription: text(rank.desc),
    hallName: halls[Math.max(0, Math.trunc(num(sect.hall)))] ?? '—',
    peakName: typeof peak === 'number' ? (peaks[peak] ?? '—') : '—',
    contribution,
    prestige,
    factionName: text(factionRow?.name, factionId ? factionId : '未择'),
    nextRankName: text(nextRank?.name),
    nextRankNeed,
    promotion: joined
      ? makeWorldAction(
          'do_sectup',
          [],
          '申请晋升',
          nextRank ? `需 ${nextRankNeed} 贡献` : '',
          promotionReason,
        )
      : null,
    duty,
    factions,
    buildings,
    tournament,
    tasks,
    skills,
  };
}
