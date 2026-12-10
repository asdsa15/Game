import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import type { DungeonReward, DungeonRun } from '../state/dungeon.ts';
import { spiritsOf } from '../state/spirits.ts';
import { gameView } from '../state/view.ts';
import { clamp } from './cultivate.ts';
import { recordCodexSeen } from './codex.ts';
import { acquireSpirit } from './spirits.ts';
import { addBag, addMat, addTalisman, arr, ledger, n, rec, set, vn } from './world.ts';

export type DungeonRow = Record<string, unknown>;

export interface DungeonDefinition {
  id: string;
  name: string;
  region: string;
  entry: string;
  minRealm: number;
  minPos?: number;
  entryCost: number;
  cooldown: number;
  desc: string;
  artKey: string;
  bossName: string;
  bossPower: number;
  bossHp: number;
  daotong?: string;
  rooms: unknown;
  cond?: unknown;
  lock?: unknown;
  steps?: unknown;
  picks?: unknown;
}

export function dungeonRows(ctx: CmdCtx, key: string): DungeonRow[] {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as DungeonRow[]) : [];
}

export function dungeonDefinitions(ctx: CmdCtx): DungeonDefinition[] {
  return dungeonRows(ctx, 'DUNGEONS') as unknown as DungeonDefinition[];
}

export function dungeonDefinition(ctx: CmdCtx, id: string): DungeonDefinition {
  const found = dungeonDefinitions(ctx).find((row) => row.id === id);
  if (!found) throw new CoreError('COMMAND_PRECONDITION', '秘境不存在');
  return found;
}

export function rewardRows(ctx: CmdCtx, dungeonId: string): DungeonReward[] {
  return dungeonRows(ctx, 'DUNGEON_REWARDS')
    .filter((row) => row.dungeonId === dungeonId)
    .map((row, index) =>
      normalizeReward(ctx, row, {
        id: String(row.id ?? `${dungeonId}:reward:${index}`),
        dungeonId,
        rank: (row.rank ?? 'A') as string | number,
        kind: String(row.kind ?? 'material'),
        refId: String(row.refId ?? ''),
        count: Math.max(1, Math.trunc(n(row.count, 1))),
        weight: Math.max(0, n(row.weight, 1)),
        unique: row.unique === true,
      }),
    );
}

export function normalizeReward(
  ctx: CmdCtx,
  value: unknown,
  fallback: Partial<DungeonReward>,
): DungeonReward {
  if (typeof value === 'string') {
    const found = rewardRows(ctx, String(fallback.dungeonId ?? '')).find(
      (reward) => reward.id === value,
    );
    if (found) return found;
    return {
      id: value,
      dungeonId: String(fallback.dungeonId ?? ''),
      rank: fallback.rank ?? 'A',
      kind: fallback.kind ?? 'material',
      refId: fallback.refId ?? value,
      count: fallback.count ?? 1,
      weight: fallback.weight ?? 1,
      unique: fallback.unique ?? false,
    };
  }
  const row = rec(value);
  return {
    ...fallback,
    ...row,
    id: String(row.id ?? fallback.id ?? 'dungeon:reward'),
    dungeonId: String(row.dungeonId ?? fallback.dungeonId ?? ''),
    rank: (row.rank ?? fallback.rank ?? 'A') as string | number,
    kind: String(row.kind ?? fallback.kind ?? 'material'),
    refId: String(row.refId ?? fallback.refId ?? ''),
    count: Math.max(0, Math.trunc(n(row.count ?? fallback.count, 1))),
    weight: Math.max(0, n(row.weight ?? fallback.weight, 1)),
    unique: (row.unique ?? fallback.unique ?? false) === true,
  };
}

export function stageLoot(ctx: CmdCtx, run: DungeonRun, loot: unknown): void {
  if (loot === undefined || loot === null || loot === '') return;
  const values = Array.isArray(loot) ? loot : [loot];
  for (const value of values) {
    const fallback: Partial<DungeonReward> = {
      id: `${run.id}:loot:${run.loot.length}`,
      dungeonId: run.id,
      rank: 'A',
      kind: 'material',
      refId: '',
      count: 1,
      weight: 1,
      unique: false,
    };
    const source = rec(value);
    if (typeof value === 'string' || (source.id && !source.kind)) {
      const id = String(typeof value === 'string' ? value : source.id);
      const found = rewardRows(ctx, run.id).find((reward) => reward.id === id);
      if (found) {
        run.loot.push(found);
        continue;
      }
    }
    if (typeof value === 'string') fallback.refId = value;
    if (source.kind) fallback.kind = String(source.kind);
    if (source.refId) fallback.refId = String(source.refId);
    run.loot.push(normalizeReward(ctx, value, fallback));
  }
}

export function originPicks(ctx: CmdCtx, dungeon: DungeonDefinition): DungeonReward[] {
  const view = gameView(ctx.s);
  const picks = rec(dungeon.picks);
  const origin = String(rec(view.origin).id ?? view.origin ?? '');
  const ids = origin ? arr(picks[origin]).map(String).filter(Boolean) : [];
  const kinds: Record<string, string> = {
    MATERIAL_EXT: 'material',
    PILL_EXT: 'pill',
    TALISMANS: 'talisman',
    ARTIFACT_EXT: 'artifact',
    GONGFA: 'gongfa',
    DAOSHU: 'book',
    ARRAY_DISKS: 'disk',
    RECIPES: 'recipe',
  };
  return ids.map((id, index) => {
    const known = rewardRows(ctx, dungeon.id).find(
      (reward) => reward.id === id || reward.refId === id,
    );
    if (known) return known;
    for (const [key, kind] of Object.entries(kinds)) {
      if (dungeonRows(ctx, key).some((row) => row.id === id)) {
        return {
          id: `${dungeon.id}:pick:${origin}:${index}`,
          dungeonId: dungeon.id,
          rank: 'A',
          kind,
          refId: id,
          count: 1,
          weight: 1,
          unique: false,
        };
      }
    }
    throw new CoreError('SAVE_STATE_INVALID', `秘境出身奖励引用不存在：${id}`);
  });
}

function rewardName(ctx: CmdCtx, reward: DungeonReward): string {
  for (const key of [
    'MATERIAL_EXT',
    'PILL_EXT',
    'TALISMANS',
    'GONGFA',
    'DAOSHU',
    'ARTIFACT_EXT',
    'ARRAY_DISKS',
    'RECIPES',
    'SPIRITS',
  ]) {
    const found = dungeonRows(ctx, key).find((row) => row.id === reward.refId);
    if (found) return String(found.name ?? reward.refId);
  }
  return reward.refId || reward.kind;
}

function ownsReward(ctx: CmdCtx, reward: DungeonReward): boolean {
  const view = gameView(ctx.s);
  const listKeys: Record<string, string> = {
    relic: 'relics',
    gongfa: 'ownedGongfa',
    book: 'books',
    artifact: 'arts',
    disk: 'disks',
    recipe: 'learnedRecipes',
  };
  const listKey = listKeys[reward.kind];
  if (listKey) {
    return arr(view[listKey]).some((entry) => {
      const id = typeof entry === 'string' ? entry : String(rec(entry).id ?? '');
      return id === reward.refId;
    });
  }
  if (reward.kind === 'material') return n(rec(view.bagMat)[reward.refId]) > 0;
  if (reward.kind === 'pill') return n(rec(view.bag)[reward.refId]) > 0;
  if (reward.kind === 'talisman') return n(rec(view.talismans)[reward.refId]) > 0;
  if (reward.kind === 'spirit') return n(spiritsOf(ctx.s).owned[reward.refId]?.count) > 0;
  return false;
}

function substituteReward(ctx: CmdCtx, reward: DungeonReward): string {
  const stones = 150 * Math.max(1, reward.count);
  const insight = 3 * Math.max(1, reward.count);
  set(ctx, 'stones', vn(ctx, 'stones') + stones);
  ledger(ctx, 'in', '秘境重复奖励折价', stones);
  set(ctx, 'insightXp', vn(ctx, 'insightXp') + insight);
  return `重复奖励折算为灵石 +${stones}、悟性经验 +${insight}`;
}

export function grantDungeonReward(ctx: CmdCtx, reward: DungeonReward): string {
  const count = Math.max(1, Math.trunc(n(reward.count, 1)));
  if (reward.unique && ownsReward(ctx, reward)) return substituteReward(ctx, reward);
  const view = gameView(ctx.s);
  const name = rewardName(ctx, reward);
  switch (reward.kind) {
    case 'material':
      addMat(ctx, reward.refId, count);
      return `得材料「${name}」×${count}`;
    case 'pill':
      addBag(ctx, reward.refId, count);
      return `得丹药「${name}」×${count}`;
    case 'talisman':
      addTalisman(ctx, reward.refId, count);
      return `得符箓「${name}」×${count}`;
    case 'relic': {
      const relics = arr(view.relics);
      relics.push(reward.refId);
      set(ctx, 'relics', relics);
      recordCodexSeen(ctx, reward.refId);
      return `得遗物「${name}」`;
    }
    case 'gongfa': {
      const owned = arr(view.ownedGongfa);
      owned.push(reward.refId);
      set(ctx, 'ownedGongfa', owned);
      recordCodexSeen(ctx, reward.refId);
      return `得功法「${name}」`;
    }
    case 'book': {
      const books = arr(view.books);
      books.push(reward.refId);
      set(ctx, 'books', books);
      recordCodexSeen(ctx, reward.refId);
      return `得道书「${name}」`;
    }
    case 'artifact': {
      const arts = arr(view.arts);
      arts.push(reward.refId);
      set(ctx, 'arts', arts);
      recordCodexSeen(ctx, reward.refId);
      return `得法宝「${name}」`;
    }
    case 'disk': {
      const disks = arr(view.disks);
      disks.push(reward.refId);
      set(ctx, 'disks', disks);
      recordCodexSeen(ctx, reward.refId);
      return `得阵盘「${name}」`;
    }
    case 'recipe': {
      const recipes = arr(view.learnedRecipes);
      recipes.push(reward.refId);
      set(ctx, 'learnedRecipes', recipes);
      recordCodexSeen(ctx, reward.refId);
      return `得丹方「${name}」`;
    }
    case 'spirit': {
      const spirit = acquireSpirit(ctx, reward.refId, count);
      if (!spirit) throw new CoreError('SAVE_STATE_INVALID', `未知灵虫：${reward.refId}`);
      recordCodexSeen(ctx, reward.refId, count);
      return `得灵虫「${name}」×${count}`;
    }
    case 'natalXp': {
      const benming = rec(view.benming);
      if (benming.form) {
        benming.xp = clamp(n(benming.xp) + count, 0, 100);
        set(ctx, 'benming', benming);
      } else set(ctx, 'insightXp', vn(ctx, 'insightXp') + count * 2);
      return `本命经验 +${count}`;
    }
    case 'beastBond':
      set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + count, -99, 100));
      return `灵兽羁绊 +${count}`;
    case 'fame':
      set(ctx, 'fame', vn(ctx, 'fame') + count);
      return `声望 +${count}`;
    case 'merit':
      set(ctx, 'merit', vn(ctx, 'merit') + count);
      return `功德 +${count}`;
    case 'karma':
      set(ctx, 'karma', vn(ctx, 'karma') + count);
      return `业力 +${count}`;
    case 'clue': {
      const known = rec(view.dungeonKnown);
      const target = reward.refId || dungeonDefinitions(ctx).find((row) => !known[row.id])?.id;
      if (target) known[target] = true;
      set(ctx, 'dungeonKnown', known);
      if (!target) set(ctx, 'insightXp', vn(ctx, 'insightXp') + 1);
      return target ? `记下了「${dungeonDefinition(ctx, target).name}」的方位` : '悟性经验 +1';
    }
    default:
      throw new CoreError('SAVE_STATE_INVALID', `未知秘境奖励类型：${reward.kind}`);
  }
}

export function poolRewards(ctx: CmdCtx, run: DungeonRun, pool: unknown): DungeonReward[] {
  const all = rewardRows(ctx, run.id);
  if (pool === undefined || pool === null || pool === '') return all;
  if (typeof pool === 'string') {
    const keys = pool
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const filtered = all.filter(
      (reward) =>
        keys.includes(reward.id) ||
        keys.includes(String(reward.rank)) ||
        keys.includes(reward.kind),
    );
    return filtered.length ? filtered : all;
  }
  if (Array.isArray(pool)) {
    const keys = pool.map(String);
    const filtered = all.filter(
      (reward) =>
        keys.includes(reward.id) ||
        keys.includes(String(reward.rank)) ||
        keys.includes(reward.kind),
    );
    return filtered.length ? filtered : all;
  }
  if (pool && typeof pool === 'object') {
    const value = pool as DungeonRow;
    const ids = Array.isArray(value.ids) ? value.ids.map(String) : [];
    const ranks = Array.isArray(value.ranks) ? value.ranks.map(String) : [];
    const kinds = Array.isArray(value.kinds) ? value.kinds.map(String) : [];
    const filtered = all.filter(
      (reward) =>
        ids.includes(reward.id) ||
        ranks.includes(String(reward.rank)) ||
        kinds.includes(reward.kind),
    );
    return filtered.length ? filtered : all;
  }
  return all;
}

export function chooseThree(ctx: CmdCtx, pool: DungeonReward[]): DungeonReward[] {
  const remaining = [...pool];
  const chosen: DungeonReward[] = [];
  while (remaining.length && chosen.length < 3) {
    const total = remaining.reduce((sum, reward) => sum + Math.max(0, reward.weight), 0);
    let roll = total > 0 ? ctx.rng.next() * total : ctx.rng.next() * remaining.length;
    let index = 0;
    for (; index < remaining.length; index++) {
      roll -= total > 0 ? Math.max(0, remaining[index]?.weight ?? 0) : 1;
      if (roll <= 0) break;
    }
    index = Math.min(index, remaining.length - 1);
    const reward = remaining.splice(index, 1)[0];
    if (reward) chosen.push(reward);
  }
  return chosen;
}
