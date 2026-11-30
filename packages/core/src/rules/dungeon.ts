import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import {
  DUNGEON_DIFFICULTIES,
  dungeonOf,
  requireDungeon,
  type DungeonDifficulty,
  type DungeonReward,
  type DungeonRun,
} from '../state/dungeon.ts';
import type { CombatState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { spiritsOf } from '../state/spirits.ts';
import { gameView } from '../state/view.ts';
import { clamp } from './cultivate.ts';
import { recordCodexSeen } from './codex.ts';
import { gainDungeonDaotrace } from './daotrace.ts';
import { acquireSpirit } from './spirits.ts';
import {
  addBag,
  addMat,
  addTalisman,
  advance,
  arr,
  ledger,
  log,
  n,
  rec,
  set,
  spend,
  vn,
} from './world.ts';

type Row = Record<string, unknown>;

interface DungeonDefinition {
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

interface EffectSpec {
  kind: string;
  amount?: number;
  percent: boolean;
  refId: string;
}

const EFFECTS = new Set([
  'none',
  'stones',
  'hpLoss',
  'mpLoss',
  'hpHeal',
  'mpHeal',
  'material',
  'pill',
  'talisman',
  'relic',
  'gongfa',
  'book',
  'artifact',
  'disk',
  'recipe',
  'spirit',
  'insight',
  'beastBond',
  'natalXp',
  'fame',
  'merit',
  'karma',
  'clue',
  'combat',
  'boss',
  'retreat',
]);

function rows(ctx: CmdCtx, key: string): Row[] {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as Row[]) : [];
}

function definitions(ctx: CmdCtx): DungeonDefinition[] {
  return rows(ctx, 'DUNGEONS') as unknown as DungeonDefinition[];
}

function definition(ctx: CmdCtx, id: string): DungeonDefinition {
  const found = definitions(ctx).find((row) => row.id === id);
  if (!found) throw new CoreError('COMMAND_PRECONDITION', '秘境不存在');
  return found;
}

function roomsOf(ctx: CmdCtx, dungeonId: string): Row[] {
  return rows(ctx, 'DUNGEON_ROOMS')
    .filter((room) => room.dungeonId === dungeonId)
    .sort((a, b) => n(a.index) - n(b.index));
}

function currentRoom(ctx: CmdCtx, run: DungeonRun): Row {
  const room = roomsOf(ctx, run.id).find((row) => n(row.index) === run.room);
  if (!room) throw new CoreError('SAVE_STATE_INVALID', '秘境房间状态无效');
  return room;
}

function saveRun(ctx: CmdCtx, run: DungeonRun | null): void {
  set(ctx, 'dungeon', run);
}

function firstRoomIndex(ctx: CmdCtx, dungeonId: string): number {
  return n(roomsOf(ctx, dungeonId)[0]?.index);
}

function nextRoomIndex(ctx: CmdCtx, run: DungeonRun, room: Row, next: unknown): number | null {
  const rooms = roomsOf(ctx, run.id);
  const position = rooms.findIndex((item) => n(item.index) === run.room);
  if (next !== undefined && next !== null && next !== '') {
    if (typeof next === 'number' && Number.isInteger(next)) return next;
    if (typeof next === 'string') {
      if (/^\d+$/.test(next)) return Number(next);
      const byId = rooms.find((item) => item.id === next);
      if (byId) return n(byId.index);
    }
    throw new CoreError('SAVE_STATE_INVALID', '秘境房间跳转无效');
  }
  const following = rooms[position + 1];
  return following ? n(following.index) : null;
}

function effectSpec(option: Row): EffectSpec {
  const rawValue = option.effect;
  const raw =
    rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue) ? (rawValue as Row) : {};
  const kind = String((typeof rawValue === 'string' ? rawValue : (raw.kind ?? raw.type)) || 'none');
  if (!EFFECTS.has(kind)) throw new CoreError('SAVE_STATE_INVALID', `未知秘境效果：${kind}`);
  const loot = option.loot;
  const lootRow = loot && typeof loot === 'object' && !Array.isArray(loot) ? (loot as Row) : {};
  const amountValue =
    raw.amount ?? raw.value ?? option.amount ?? option.value ?? lootRow.count ?? lootRow.amount;
  const amount = amountValue === undefined ? undefined : n(amountValue);
  const refValue =
    raw.refId ??
    raw.id ??
    option.refId ??
    lootRow.refId ??
    lootRow.id ??
    (typeof loot === 'string' ? loot : undefined);
  return {
    kind,
    amount,
    percent: raw.percent === true || option.percent === true || amount === undefined,
    refId: refValue === undefined ? '' : String(refValue),
  };
}

function costEntries(cost: unknown): [string, number][] {
  if (cost === undefined || cost === null || cost === '') return [];
  if (typeof cost === 'number') return [['stones', cost]];
  if (typeof cost === 'string') {
    const match =
      /^(stones|hp|mp|xianghuo|merit|karma|fame|insightXp)\s*[:=]\s*(-?\d+(?:\.\d+)?)$/i.exec(
        cost.trim(),
      );
    if (match) return [[String(match[1]), Number(match[2])]];
    const amount = Number(cost);
    if (Number.isFinite(amount)) return [['stones', amount]];
    throw new CoreError('SAVE_STATE_INVALID', '秘境选项代价格式无效');
  }
  if (cost && typeof cost === 'object' && !Array.isArray(cost)) {
    return Object.entries(cost as Row).map(([key, value]) => [key, n(value)]);
  }
  throw new CoreError('SAVE_STATE_INVALID', '秘境选项代价格式无效');
}

function canPay(ctx: CmdCtx, cost: unknown): boolean {
  return costEntries(cost).every(([key, amount]) => vn(ctx, key) >= Math.max(0, amount));
}

function payCost(ctx: CmdCtx, cost: unknown): void {
  for (const [key, amount] of costEntries(cost)) {
    if (amount <= 0) continue;
    set(ctx, key, Math.max(0, vn(ctx, key) - amount));
    if (key === 'stones') ledger(ctx, 'out', '秘境开销', amount);
  }
}

function conditionMet(ctx: CmdCtx, run: DungeonRun, option: Row): boolean {
  const required = option.requiresFlag ?? option.requireFlag;
  if (required !== undefined && !run.flags[String(required)]) return false;
  const condition = option.condition;
  if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
    for (const [key, value] of Object.entries(condition as Row)) {
      if (key === 'flag' && !run.flags[String(value)]) return false;
      if (key !== 'flag' && vn(ctx, key) < n(value)) return false;
    }
  }
  return true;
}

function rewardRows(ctx: CmdCtx, dungeonId: string): DungeonReward[] {
  return rows(ctx, 'DUNGEON_REWARDS')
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

function normalizeReward(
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

function stageLoot(ctx: CmdCtx, run: DungeonRun, loot: unknown): void {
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

function applyScalarEffect(ctx: CmdCtx, spec: EffectSpec): void {
  const amount = spec.amount ?? 0;
  switch (spec.kind) {
    case 'stones':
      set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') + Math.trunc(amount)));
      if (amount > 0) ledger(ctx, 'in', '秘境所得', Math.trunc(amount));
      return;
    case 'hpLoss':
    case 'hpHeal': {
      const delta = spec.percent
        ? Math.round((vn(ctx, 'hpMax') * (amount || 10)) / 100)
        : Math.trunc(amount || 10);
      const next =
        spec.kind === 'hpLoss' ? vn(ctx, 'hp') - Math.abs(delta) : vn(ctx, 'hp') + Math.abs(delta);
      set(ctx, 'hp', clamp(next, spec.kind === 'hpLoss' ? 1 : 0, vn(ctx, 'hpMax')));
      return;
    }
    case 'mpLoss':
    case 'mpHeal': {
      const delta = spec.percent
        ? Math.round((vn(ctx, 'mpMax') * (amount || 10)) / 100)
        : Math.trunc(amount || 10);
      const next =
        spec.kind === 'mpLoss' ? vn(ctx, 'mp') - Math.abs(delta) : vn(ctx, 'mp') + Math.abs(delta);
      set(ctx, 'mp', clamp(next, 0, vn(ctx, 'mpMax')));
      return;
    }
    case 'insight': {
      const stats = rec(v(ctx).stats);
      stats.insight = clamp(n(stats.insight, 8) + Math.trunc(amount || 1), 1, 20);
      set(ctx, 'stats', stats);
      return;
    }
    case 'beastBond': {
      const gain = Math.trunc(amount || 1);
      set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + gain, -99, 100));
      const barn = arr(v(ctx).barn).map(rec);
      const index = clamp(Math.trunc(vn(ctx, 'warBeast')), 0, Math.max(0, barn.length - 1));
      const beast = barn[index];
      if (beast) {
        beast.bond = clamp(n(beast.bond) + gain, -99, 100);
        set(ctx, 'barn', barn);
      }
      return;
    }
    case 'natalXp': {
      const gain = Math.trunc(amount || 1);
      const benming = rec(v(ctx).benming);
      if (benming.form) {
        benming.xp = clamp(n(benming.xp) + gain, 0, 100);
        set(ctx, 'benming', benming);
      } else {
        set(ctx, 'insightXp', vn(ctx, 'insightXp') + gain * 2);
      }
      return;
    }
    case 'fame':
    case 'merit':
    case 'karma':
      set(ctx, spec.kind, vn(ctx, spec.kind) + Math.trunc(amount || 1));
      return;
    case 'clue': {
      const known = rec(v(ctx).dungeonKnown);
      const target = spec.refId || definitions(ctx).find((row) => !known[row.id])?.id;
      if (target) known[target] = true;
      set(ctx, 'dungeonKnown', known);
      if (!target) set(ctx, 'insightXp', vn(ctx, 'insightXp') + 1);
      return;
    }
    default:
      return;
  }
}

function v(ctx: CmdCtx): Record<string, unknown> {
  return gameView(ctx.s);
}

function entryConditionMet(ctx: CmdCtx, expression: unknown): boolean {
  if (expression === undefined || expression === null || expression === '') return true;
  if (typeof expression === 'object' && !Array.isArray(expression)) {
    return Object.entries(rec(expression)).every(([key, value]) => {
      if (key === 'flag') {
        const flags = rec(v(ctx).flags);
        return (Array.isArray(value) ? value : [value]).every((id) => !!flags[String(id)]);
      }
      if (key === 'realm') return n(v(ctx).xRealm) >= n(value);
      if (key === 'origin')
        return String(rec(v(ctx).origin).id ?? v(ctx).origin ?? '') === String(value);
      return entryConditionMet(ctx, `${key}:${String(value)}`);
    });
  }
  if (Array.isArray(expression)) return expression.every((part) => entryConditionMet(ctx, part));
  if (typeof expression !== 'string') return false;
  const text = expression.trim();
  if (!text) return true;
  // 只解释受限的与/或/非表达式，不使用 eval。
  for (const token of ['||', '&&']) {
    const parts = text.split(token);
    if (parts.length > 1) {
      return parts
        .map((part) => entryConditionMet(ctx, part))
        .reduce((left, right) => (token === '&&' ? left && right : left || right));
    }
  }
  if (text.startsWith('!')) return !entryConditionMet(ctx, text.slice(1));
  if (text.startsWith('(') && text.endsWith(')')) return entryConditionMet(ctx, text.slice(1, -1));
  const match = /^(flag|realm|origin)\s*(:|=|>=|<=|>|<)\s*(.+)$/.exec(text);
  if (!match) throw new CoreError('SAVE_STATE_INVALID', `未知秘境解锁条件：${text}`);
  const [, kind, operator, raw] = match;
  const value = raw!.trim();
  if (kind === 'flag') return !!rec(v(ctx).flags)[value];
  if (kind === 'origin') return String(rec(v(ctx).origin).id ?? v(ctx).origin ?? '') === value;
  const threshold = /^(\d+)$/.exec(value);
  if (!threshold) throw new CoreError('SAVE_STATE_INVALID', `秘境境界条件无效：${text}`);
  const realm = n(v(ctx).xRealm);
  const required = Number(threshold[1]);
  if (operator === '>') return realm > required;
  if (operator === '<') return realm < required;
  if (operator === '<=') return realm <= required;
  if (operator === '=') return realm === required;
  return realm >= required;
}

function validateDungeonSteps(dungeon: DungeonDefinition, roomCount: number): void {
  if (dungeon.steps === undefined || dungeon.steps === null || dungeon.steps === '') return;
  const steps = n(dungeon.steps);
  if (!Number.isInteger(steps) || steps < 1 || steps !== roomCount) {
    throw new CoreError('SAVE_STATE_INVALID', '秘境房间数与 steps 不一致');
  }
}

function originPicks(ctx: CmdCtx, dungeon: DungeonDefinition): DungeonReward[] {
  const picks = rec(dungeon.picks);
  const origin = String(rec(v(ctx).origin).id ?? v(ctx).origin ?? '');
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
      if (rows(ctx, key).some((row) => row.id === id)) {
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

export function enterDungeon(
  ctx: CmdCtx,
  id: string,
  difficulty: DungeonDifficulty = 'normal',
): void {
  const dungeon = definition(ctx, id);
  if (!DUNGEON_DIFFICULTIES.includes(difficulty)) {
    throw new CoreError('COMMAND_PRECONDITION', '秘境难度无效');
  }
  const snapshot = dungeonOf(ctx.s);
  if (snapshot.dungeon) throw new CoreError('COMMAND_PRECONDITION', '已有一处秘境正在进行');
  if (n(snapshot.dungeonCooldown[id]) > ctx.s.meta.turn) {
    throw new CoreError('COMMAND_PRECONDITION', '秘境尚未度过冷却');
  }
  if (difficulty === 'hard' && !snapshot.dungeonCleared[id]?.count) {
    throw new CoreError('COMMAND_PRECONDITION', '首通常境后才会开放险境');
  }
  const cultivate = ctx.s.domains.cultivate as Row | undefined;
  const cultivation = String(cultivate?.cultivation ?? 'xian');
  const realm = cultivation === 'shen' ? n(cultivate?.pillar) : n(cultivate?.xRealm);
  const pos = n(cultivate?.pos);
  if (realm < n(dungeon.minRealm) || (dungeon.minPos !== undefined && pos < n(dungeon.minPos))) {
    throw new CoreError('COMMAND_PRECONDITION', '境界或神职未至');
  }
  if (!entryConditionMet(ctx, dungeon.cond)) {
    throw new CoreError(
      'COMMAND_PRECONDITION',
      dungeon.lock ? String(dungeon.lock) : '尚未满足秘境解锁条件',
    );
  }
  if (String(v(ctx).place ?? '') !== dungeon.region) {
    throw new CoreError('COMMAND_PRECONDITION', `须前往${dungeon.region}`);
  }
  const rooms = roomsOf(ctx, id);
  if (!rooms.length) throw new CoreError('SAVE_STATE_INVALID', '秘境没有房间');
  validateDungeonSteps(dungeon, rooms.length);
  if (!spend(ctx, Math.max(0, n(dungeon.entryCost)), `进入${dungeon.name}`)) {
    throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  }
  const run: DungeonRun = {
    id,
    difficulty,
    room: n(rooms[0]?.index),
    route: [],
    flags: {},
    loot: [],
    enteredAtTurn: ctx.s.meta.turn,
    seed: ctx.s.meta.seed,
    pendingReward: [],
  };
  const known = { ...snapshot.dungeonKnown, [id]: true };
  set(ctx, 'dungeonKnown', known);
  saveRun(ctx, run);
  log(ctx, `你踏入${dungeon.name}。${dungeon.desc}`, '', 'story');
  // 进入扣一旬；若月结打断，则保留已支付但尚未开始的副本状态。
  advance(ctx);
}

export interface DungeonCombatRequest {
  roomId: string;
  kind: 'combat' | 'boss';
}

export function chooseDungeon(ctx: CmdCtx, key: string): DungeonCombatRequest | null {
  const run = requireDungeon(ctx.s);
  const room = currentRoom(ctx, run);
  const option = arr(room.options)
    .map(rec)
    .find((item) => item.key === key);
  if (!option) throw new CoreError('COMMAND_PRECONDITION', '当前房间没有此选项');
  if (!canPay(ctx, option.cost)) throw new CoreError('COMMAND_PRECONDITION', '资源不足');
  if (!conditionMet(ctx, run, option))
    throw new CoreError('COMMAND_PRECONDITION', '尚未满足选项条件');
  const spec = effectSpec(option);
  payCost(ctx, option.cost);
  const success = option.rate === undefined || ctx.rng.next() <= clamp(n(option.rate), 0, 1);
  run.route.push({
    roomId: String(room.id ?? ''),
    room: run.room,
    key,
    effect: spec.kind,
    success,
  });
  if (spec.kind === 'retreat') {
    saveRun(ctx, run);
    retreatDungeon(ctx);
    return null;
  }
  if (spec.kind === 'combat' || spec.kind === 'boss') {
    if (!success) {
      saveRun(ctx, run);
      log(ctx, `尝试失败，${String(option.note ?? '未能破开阻拦')}。`, 'danger', 'story');
      advance(ctx);
      return null;
    }
    if (option.flag) run.flags[String(option.flag)] = true;
    saveRun(ctx, run);
    advance(ctx);
    if (ctx.s.meta.phase !== 'play') return null;
    // 命令层在这里接入共享战斗引擎，规则层不复制战斗循环。
    return { roomId: String(room.id ?? ''), kind: spec.kind };
  }
  if (success) {
    if (option.flag) run.flags[String(option.flag)] = true;
    if (spec.kind === 'none') stageLoot(ctx, run, option.loot);
    else if (
      [
        'material',
        'pill',
        'talisman',
        'relic',
        'gongfa',
        'book',
        'artifact',
        'disk',
        'recipe',
        'spirit',
      ].includes(spec.kind)
    ) {
      if (option.loot !== undefined && option.loot !== null && option.loot !== '') {
        stageLoot(ctx, run, option.loot);
      } else {
        stageLoot(ctx, run, {
          id: `${run.id}:${room.id}:${key}`,
          dungeonId: run.id,
          rank: 'A',
          kind: spec.kind,
          refId: spec.refId,
          count: spec.amount ?? 1,
          weight: 1,
          unique: false,
        });
      }
    } else applyScalarEffect(ctx, spec);
  } else {
    log(ctx, `尝试失败，${String(option.note ?? '此行未有所获')}。`, 'danger', 'story');
  }
  const next = nextRoomIndex(ctx, run, room, option.next);
  if (next !== null) {
    run.room = next;
    const target = roomsOf(ctx, run.id).find((item) => n(item.index) === next);
    if (target?.type === 'reward') {
      run.pendingReward = chooseThree(
        ctx,
        poolRewards(ctx, run, target.rewardPool ?? room.rewardPool),
      );
    }
  }
  saveRun(ctx, run);
  log(ctx, String(option.note ?? '你继续深入秘境。'), success ? '' : 'danger', 'story');
  advance(ctx);
  return null;
}

export function retreatDungeon(ctx: CmdCtx): void {
  const run = requireDungeon(ctx.s);
  const atEntry = run.room === firstRoomIndex(ctx, run.id);
  const kept = run.loot.slice(0, Math.floor(run.loot.length * 0.5));
  saveRun(ctx, null);
  for (const reward of kept) grantDungeonReward(ctx, reward);
  log(
    ctx,
    atEntry
      ? '你从秘境入口退出，未曾深入。'
      : `你花费一旬退出秘境，带回 ${kept.length} 件暂存战利品。`,
    '',
    'story',
  );
  if (!atEntry) advance(ctx);
}

export function claimDungeon(ctx: CmdCtx, choice: unknown): void {
  const run = requireDungeon(ctx.s);
  if (!run.pendingReward.length)
    throw new CoreError('COMMAND_PRECONDITION', '尚无待领取的秘境奖励');
  let index = -1;
  if (typeof choice === 'number' || (typeof choice === 'string' && /^\d+$/.test(choice))) {
    index = Number(choice);
  } else {
    index = run.pendingReward.findIndex((reward) => reward.id === String(choice));
  }
  const selected = run.pendingReward[index];
  if (!selected) throw new CoreError('COMMAND_PRECONDITION', '秘境奖励选择无效');
  const rewardMultiplier = run.difficulty === 'hard' ? 1.35 : 1;
  const grant = (reward: DungeonReward): string =>
    grantDungeonReward(ctx, {
      ...reward,
      count: Math.max(1, Math.round(reward.count * rewardMultiplier)),
    });
  grant(selected);
  for (const reward of run.loot) grant(reward);
  const dungeon = definition(ctx, run.id);
  const snapshot = dungeonOf(ctx.s);
  const oldClear = snapshot.dungeonCleared[run.id];
  if (n(oldClear?.count) === 0) {
    const daotong = 'daotong' in dungeon ? dungeon.daotong : requireCultivate(ctx.s).daotong;
    if (daotong) gainDungeonDaotrace(ctx, daotong);
    for (const reward of originPicks(ctx, dungeon)) grantDungeonReward(ctx, reward);
  }
  const cleared = {
    ...snapshot.dungeonCleared,
    [run.id]: {
      count: n(oldClear?.count) + 1,
      firstClearTurn: oldClear?.firstClearTurn ?? ctx.s.meta.turn,
    },
  };
  const elapsed = Math.max(0, ctx.s.meta.turn - run.enteredAtTurn);
  const best = {
    ...snapshot.dungeonBest,
    [run.id]: Math.min(n(snapshot.dungeonBest[run.id], Number.POSITIVE_INFINITY), elapsed),
  };
  const cooldown = {
    ...snapshot.dungeonCooldown,
    [run.id]: Math.max(
      n(snapshot.dungeonCooldown[run.id]),
      ctx.s.meta.turn + Math.max(0, n(dungeon.cooldown)),
    ),
  };
  set(ctx, 'dungeonCleared', cleared);
  set(ctx, 'dungeonBest', best);
  set(ctx, 'dungeonCooldown', cooldown);
  saveRun(ctx, null);
  log(ctx, `秘境事了。${dungeon.name}的声望与所得都已记下。`, 'good', 'story');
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
    const found = rows(ctx, key).find((row) => row.id === reward.refId);
    if (found) return String(found.name ?? reward.refId);
  }
  return reward.refId || reward.kind;
}

function ownsReward(ctx: CmdCtx, reward: DungeonReward): boolean {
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
    return arr(v(ctx)[listKey]).some((entry) => {
      const id = typeof entry === 'string' ? entry : String(rec(entry).id ?? '');
      return id === reward.refId;
    });
  }
  if (reward.kind === 'material') return n(rec(v(ctx).bagMat)[reward.refId]) > 0;
  if (reward.kind === 'pill') return n(rec(v(ctx).bag)[reward.refId]) > 0;
  if (reward.kind === 'talisman') return n(rec(v(ctx).talismans)[reward.refId]) > 0;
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
      const relics = arr(v(ctx).relics);
      relics.push(reward.refId);
      set(ctx, 'relics', relics);
      recordCodexSeen(ctx, reward.refId);
      return `得遗物「${name}」`;
    }
    case 'gongfa': {
      const owned = arr(v(ctx).ownedGongfa);
      owned.push(reward.refId);
      set(ctx, 'ownedGongfa', owned);
      recordCodexSeen(ctx, reward.refId);
      return `得功法「${name}」`;
    }
    case 'book': {
      const books = arr(v(ctx).books);
      books.push(reward.refId);
      set(ctx, 'books', books);
      recordCodexSeen(ctx, reward.refId);
      return `得道书「${name}」`;
    }
    case 'artifact': {
      const arts = arr(v(ctx).arts);
      arts.push(reward.refId);
      set(ctx, 'arts', arts);
      recordCodexSeen(ctx, reward.refId);
      return `得法宝「${name}」`;
    }
    case 'disk': {
      const disks = arr(v(ctx).disks);
      disks.push(reward.refId);
      set(ctx, 'disks', disks);
      recordCodexSeen(ctx, reward.refId);
      return `得阵盘「${name}」`;
    }
    case 'recipe': {
      const recipes = arr(v(ctx).learnedRecipes);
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
      const benming = rec(v(ctx).benming);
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
      const known = rec(v(ctx).dungeonKnown);
      const target = reward.refId || definitions(ctx).find((row) => !known[row.id])?.id;
      if (target) known[target] = true;
      set(ctx, 'dungeonKnown', known);
      if (!target) set(ctx, 'insightXp', vn(ctx, 'insightXp') + 1);
      return target ? `记下了「${definition(ctx, target).name}」的方位` : '悟性经验 +1';
    }
    default:
      throw new CoreError('SAVE_STATE_INVALID', `未知秘境奖励类型：${reward.kind}`);
  }
}

function poolRewards(ctx: CmdCtx, run: DungeonRun, pool: unknown): DungeonReward[] {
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
    const value = pool as Row;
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

function chooseThree(ctx: CmdCtx, pool: DungeonReward[]): DungeonReward[] {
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

/** 战斗引擎的唯一副本胜利回跳；不复制伤害/掉落流程。 */
export function resolveDungeonVictory(ctx: CmdCtx, combat: CombatState): boolean {
  const origin = rec(combat.origin);
  if (origin.kind !== 'dungeon') return false;
  const run = requireDungeon(ctx.s);
  const rooms = roomsOf(ctx, run.id);
  const position = rooms.findIndex((room) => room.id === origin.roomId);
  const current = rooms[position];
  const combatOption = current
    ? arr(current.options)
        .map(rec)
        .find((option) => option.effect === (current.type === 'boss' ? 'boss' : 'combat'))
    : undefined;
  if (combatOption) stageLoot(ctx, run, combatOption.loot);
  const followingIndex = current ? nextRoomIndex(ctx, run, current, combatOption?.next) : null;
  const target =
    current?.type === 'boss'
      ? (rooms.slice(position + 1).find((room) => room.type === 'reward') ??
        rooms[position + 1] ??
        current)
      : (rooms.find((room) => n(room.index) === followingIndex) ?? rooms[position + 1] ?? current);
  if (!target) throw new CoreError('SAVE_STATE_INVALID', '秘境缺少结算房间');
  run.room = n(target.index);
  run.pendingReward =
    target.type === 'reward'
      ? chooseThree(ctx, poolRewards(ctx, run, target.rewardPool ?? current?.rewardPool))
      : [];
  saveRun(ctx, run);
  log(ctx, `秘境战斗已定，你来到「${String(target.title ?? '藏宝室')}」。`, 'good', 'story');
  return true;
}
