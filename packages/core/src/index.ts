/**
 * @wendao/core · 规则内核（P1b 骨架）
 *
 * 这一层只做三件事，且**永远只做这三件事**：
 *   1. 定义状态（`GameState` 外壳 + 元字段），
 *   2. 提供唯一入口（`apply`：进快照、出新快照 + 事件流），
 *   3. 把历史存档搬到当前版本（迁移链）。
 *
 * 不碰 DOM、不读系统时钟（除 `engine/clock.ts` 一处边界）、不直连 `Math.random`，
 * 由根 `eslint.config.mjs` 强制。P4b 的服务端重放校验要靠这些约束才成立。
 */
export { createGame, type CreateGameOptions } from './create.ts';
export {
  GameStateSchema,
  GameMetaSchema,
  PhaseSchema,
  PHASES,
  STATE_FORMAT,
  STATE_VERSION,
  XUN_PER_MONTH,
  isGameState,
  parseGameState,
  type GameState,
  type GameMeta,
  type Phase,
} from './state/types.ts';
export { apply, type ApplyOptions, type ApplyResult } from './engine/apply.ts';
export { makeRng, seedToInt, rndInt, type Rng } from './engine/rng.ts';
export { hashState, hashString, stableStringify } from './engine/hash.ts';
export {
  eventsOfType,
  LOG_CATEGORIES,
  type GameEvent,
  type GameEventType,
  type LogCategory,
} from './engine/events.ts';
export type { CmdCtx, Command } from './engine/ctx.ts';
export { CoreError, type CoreErrorCode } from './errors.ts';
export { cmdAdvanceXun, cmdLog, cmdSetFlag, cmdStart } from './commands/meta.ts';
export { cmdCreate, type CreateGameArgs } from './commands/create.ts';
export {
  cmdAnswerHeartDemon,
  cmdBreakShenPillar,
  cmdBreakShenPosition,
  cmdBreakXian,
  cmdCompleteAfterBreak,
  cmdConfirmTribulation,
  cmdContinueAfterBreak,
  cmdCultivate,
  cmdCultivateTo,
  cmdEstablishJindan,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdTransformDaotai,
  type HeartDemonChoice,
  type MeditateArgs,
  type PrepareBreakArgs,
} from './commands/cultivate/index.ts';
export {
  breakGate,
  breakReady,
  tribCounterView,
  type TribCounter,
  daogongCapInfo,
  jindanRate,
  pillarRate,
  posRate,
  sitFull,
  xianBreakRate,
  type BreakGateResult,
  type BreakGateRow,
  type BreakMode,
} from './rules/break.ts';
export {
  maxXianghuo,
  monthXianghuo,
  monthXiuwei,
  quenchNext,
  recalcCaps,
  type CultivateState as CultivationRulesState,
} from './rules/cultivate.ts';
export { cmdWorldAction, WORLD_ACTIONS, type WorldActionArgs } from './commands/world/index.ts';
export {
  cmdDungeonClaim,
  cmdDungeonChoose,
  cmdDungeonEnter,
  cmdDungeonRetreat,
  type DungeonEnterArgs,
} from './commands/world/dungeon.ts';
export {
  claimDungeon,
  chooseDungeon,
  enterDungeon,
  grantDungeonReward,
  resolveDungeonVictory,
  retreatDungeon,
  type DungeonCombatRequest,
} from './rules/dungeon.ts';
export {
  DUNGEON_DEFAULTS,
  DUNGEON_DIFFICULTIES,
  DungeonClearSchema,
  DungeonDifficultySchema,
  DungeonRewardSchema,
  DungeonRunSchema,
  DungeonStateSchema,
  dungeonOf,
  getDungeonInfo,
  requireDungeon,
  type DungeonClear,
  type DungeonDifficulty,
  type DungeonInfo,
  type DungeonReward,
  type DungeonRun,
  type DungeonState,
} from './state/dungeon.ts';
export {
  cmdFateAdvance,
  cmdFatePick,
  cmdFateReroll,
  type FatePickArgs,
} from './commands/world/fate.ts';
export { cmdTimedFate, cmdTimedGo, cmdTimedRush, cmdTimedSkip } from './commands/world/timed.ts';
export { timedEventInfo, type TimedChoice, type TimedEventInfo } from './rules/timed.ts';
export { applyFruit, captureFruit } from './rules/fruit.ts';
export { RELICS, type RelicDef } from './rules/relics.ts';
export { auctionInfoView, type AuctionCandidate } from './rules/auction.ts';
export {
  RUIN_SITES,
  ruinChoices,
  ruinInfo,
  ruinNodeText,
  type RuinChoice,
  type RuinSite,
} from './rules/ruin.ts';
export {
  beastAttackBonus,
  companionMaintenanceCosts,
  deployCompanions,
  warBeast,
} from './rules/companions.ts';
export {
  SCHOOL_RULES,
  discipleBetrayChance,
  discipleSendRisk,
  discipleStage,
  discipleStipend,
  relationMaintenanceCosts,
  schoolRuleOf,
  schoolUpkeep,
  type SchoolRule,
} from './rules/relations.ts';
export {
  fateAdd,
  fateCandidates,
  fateChoices,
  fateInfo,
  fateMul,
  type FateInfo,
  type FateView,
} from './rules/fate.ts';
export {
  cmdCombatAction,
  cmdCombatPill,
  cmdCombatPrepare,
  cmdCombatWait,
  cmdEquipShentong,
  cmdEquipSkill,
  cmdStartCombat,
  cmdUseTalisman,
  doCbt,
  type CombatActionArgs,
  type StartCombatArgs,
} from './commands/combat/index.ts';
export { computePower as combatPower, combatGap, positionRank } from './rules/combat-model.ts';
export {
  generateCombatActions,
  refreshCombatActions,
  type CombatActionInstance,
  type CombatActionSource,
} from './rules/combat-actions.ts';
export {
  COMBAT_CLOCK_VERSION,
  COMBAT_PILL_LIMIT,
  INITIAL_FOE_DELAY,
  FOE_INTENT_INTERVAL,
  combatActionBlockReason,
  combatActionKey,
  combatTiming,
  completeCombatAction,
  ensureCombatClock,
} from './rules/combat-clock.ts';
export {
  effectTicks,
  effectValue,
  hasEffect,
  consumeEffect,
  removeEffect,
  reduceEffectTicks,
  migrateCombatEffects,
  tickCombatEffects,
} from './rules/combat-effects.ts';
export {
  ensureIntentQueue,
  interruptCurrentIntent,
  nextIntent,
  scheduleIntentCycle,
  syncFoeNextAt,
  takeIntent,
} from './rules/combat-intent.ts';
export {
  combatRangeOk,
  currentCombatRange,
  inferCombatRange,
  nextCombatPosition,
  setCombatPosition,
  type CombatPosition,
  type CombatRange,
} from './rules/combat-position.ts';
export {
  calcGap,
  resolveCombo,
  resolveDamage,
  resolveShi,
  resolveTalisman,
} from './rules/combat-resolvers.ts';
export {
  CombatOriginSchema,
  CombatStateSchema,
  FoeSchema,
  requireCombat,
  type CombatOrigin,
  type CombatState,
  type EffectState,
  type FoeState,
  type IntentState,
} from './state/combat.ts';
export {
  CULTIVATE_DEFAULTS,
  CULTIVATE_KEYS,
  CultivateStateSchema,
  cultivateOf,
  legacyOf,
  normalizeCultivateState,
  requireCultivate,
  toLegacyView,
  type CultivateState,
} from './state/cultivate.ts';
export { DOMAIN_KEYS, DOMAIN_NAMES, domainOf, type DomainName } from './state/domains.ts';
export {
  MIGRATIONS,
  migrateState,
  type Migration,
  type MigrateContext,
} from './migrations/index.ts';
export {
  exportSave,
  importSave,
  parseSaveEnvelope,
  type ImportSaveOptions,
  type ImportSaveResult,
} from './state/save.ts';
