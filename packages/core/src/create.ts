import { systemNow } from './engine/clock.ts';
import { seedToInt } from './engine/rng.ts';
import { STATE_FORMAT, STATE_VERSION, type GameState } from './state/types.ts';
import { DUNGEON_DEFAULTS } from './state/dungeon.ts';
import { STORY_RULES_VERSION } from './state/story-ledger.ts';

/**
 * 创建一局空状态。
 *
 * P1b 只做"外壳"：版本、种子、随机数游标、时间、阶段。
 * 创角（灵根 / 天赋 / 出身 / 道途）是 P3 的前端流程 + P2 的 `create` 命令，
 * 这里不塞假角色数值；仅初始化可选玩法域的空状态，便于旧档与新档统一读取。
 */
export interface CreateGameOptions {
  seed: string;
  contentVersion: string;
  /** 时间注入；测试用固定值，产物才可复现 */
  now?: number;
  /** 开局年份（旧版是天玄历 387 年）。放参数里是为了让黄金样本能对齐历法 */
  startYear?: number;
  /**
   * 世次：新局默认第 1 世；只有调用方明确知道上一世是第几世时才传入下一世的序号
   * （结局卡「再入轮回」本机桥接）。`null` 表示来历记不全（旧档），不写该字段。
   */
  lifeCount?: number | null;
}

export function createGame(options: CreateGameOptions): GameState {
  const seed = options.seed.trim();
  if (!seed) throw new Error('createGame：seed 不能为空');
  if (!options.contentVersion) throw new Error('createGame：contentVersion 不能为空');
  // 只有调用方明确知道世次时才写；null/未传之外没有别的来源，绝不按时间推。
  const lifeCount = options.lifeCount === undefined ? 1 : options.lifeCount;
  if (lifeCount !== null && (!Number.isSafeInteger(lifeCount) || lifeCount < 1)) {
    throw new Error('createGame：lifeCount 必须是正整数或 null');
  }

  return {
    meta: {
      format: STATE_FORMAT,
      stateVersion: STATE_VERSION,
      contentVersion: options.contentVersion,
      seed,
      // 随机数游标初值就是种子本身；mulberry32 的第一次 next() 会把它推进
      rngState: seedToInt(seed),
      rngDraws: 0,
      turn: 0,
      year: options.startYear ?? 387,
      month: 1,
      xun: 0,
      phase: 'create',
      started: false,
      createdAt: options.now ?? systemNow(),
    },
    domains: {
      encounter: structuredClone(DUNGEON_DEFAULTS),
      // C1：新局明确标为新规则版本（v2）。旧档无此标记，一律按 legacy 处理。
      meta: {
        storyRules: { version: STORY_RULES_VERSION },
        ...(lifeCount === null ? {} : { lifeCount }),
      },
    },
  };
}
