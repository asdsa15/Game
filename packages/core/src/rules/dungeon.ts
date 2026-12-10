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
import { gameView } from '../state/view.ts';
import { clamp } from './cultivate.ts';
import { gainDungeonDaotrace } from './daotrace.ts';
import {
  applyScalarEffect,
  canPay,
  conditionMet,
  effectSpec,
  entryConditionMet,
  payCost,
} from './dungeon-effects.ts';
import {
  chooseThree,
  dungeonDefinition,
  dungeonRows,
  grantDungeonReward,
  originPicks,
  poolRewards,
  stageLoot,
  type DungeonDefinition,
  type DungeonRow,
} from './dungeon-rewards.ts';
import { advance, arr, log, n, rec, set, spend } from './world.ts';

export { grantDungeonReward } from './dungeon-rewards.ts';

function v(ctx: CmdCtx): Record<string, unknown> {
  return gameView(ctx.s);
}

function roomsOf(ctx: CmdCtx, dungeonId: string): DungeonRow[] {
  return dungeonRows(ctx, 'DUNGEON_ROOMS')
    .filter((room) => room.dungeonId === dungeonId)
    .sort((a, b) => n(a.index) - n(b.index));
}

function currentRoom(ctx: CmdCtx, run: DungeonRun): DungeonRow {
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

function nextRoomIndex(
  ctx: CmdCtx,
  run: DungeonRun,
  _room: DungeonRow,
  next: unknown,
): number | null {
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

function validateDungeonSteps(dungeon: DungeonDefinition, roomCount: number): void {
  if (dungeon.steps === undefined || dungeon.steps === null || dungeon.steps === '') return;
  const steps = n(dungeon.steps);
  if (!Number.isInteger(steps) || steps < 1 || steps !== roomCount) {
    throw new CoreError('SAVE_STATE_INVALID', '秘境房间数与 steps 不一致');
  }
}

export function enterDungeon(
  ctx: CmdCtx,
  id: string,
  difficulty: DungeonDifficulty = 'normal',
): void {
  const dungeon = dungeonDefinition(ctx, id);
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
  const cultivate = ctx.s.domains.cultivate as DungeonRow | undefined;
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
  const dungeon = dungeonDefinition(ctx, run.id);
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
