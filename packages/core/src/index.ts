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
  isLoadableState,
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
export {
  CLIENT_COMMAND_NAMES,
  COMMAND_NAMES,
  COMMAND_REGISTRY,
  REPLAY_COMMAND_NAMES,
  commandOf,
  replayCommands,
  type ClientCommandName,
  type CommandName,
  type RegisteredCommand,
} from './commands/registry.ts';
export { cmdCreate, type CreateGameArgs } from './commands/create.ts';
export {
  cmdRedeemGrant,
  type GrantSpec,
  type MetaGrantState,
  type RedeemGrantArgs,
} from './commands/grant.ts';
export {
  cmdAnswerHeartDemon,
  cmdBreakPhase,
  cmdBreakShenPillar,
  cmdBreakShenPosition,
  cmdBreakXian,
  cmdChooseBreakDestiny,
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
  shenBreakGateRows,
  shenRealmRow,
  sitFull,
  xianBreakRate,
  type BreakGateResult,
  type BreakGateRow,
  type BreakMode,
  type ShenRealmRow,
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
  buyPriceOf,
  marketSellFull,
  marketSellLimit,
  salePriceRow,
  sellUnitPriceOf,
  type SellPriceOptions,
  type ShopPriceOptions,
} from './commands/world/shared.ts';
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
export {
  cmdSectMeetEnd,
  cmdSectMeetEnter,
  cmdSectMeetRetry,
  cmdTimedBeast,
  cmdTimedFate,
  cmdTimedGo,
  cmdTimedRush,
  cmdTimedSkip,
} from './commands/world/timed.ts';
export {
  timedEventInfo,
  timedStoryClues,
  hasTimedStories,
  warBeastOfView,
  writeStoryOutcome,
  type StoryOutcomeInput,
  type TimedChoice,
  type TimedEventInfo,
  type TimedStoryBranch,
  type TimedStoryClue,
  type TimedStoryRow,
  type TimedStoryShot,
  type StoryOutcome,
} from './rules/timed.ts';
export {
  SECT_MEET_FIRST_WIN_CONTRIB,
  SECT_MEET_RETRY_COST,
  SECT_MEET_RETRY_WIN_CONTRIB,
  SECT_MEET_RETRY_LOSE_CONTRIB,
  SECT_MEET_FOE_FAVOR,
  readSectMeetRun,
  clearSectMeetRun,
  sectMeetOpponent,
  prepareSectMeetEnter,
  prepareSectMeetRetry,
  settleSectMeetCombat,
  forfeitPaidRetry,
  recordSectMeetQuick,
  sectMeetView,
  sectMeetRecords,
  type SectMeetRun,
  type SectMeetView,
  type SectMeetFight,
  type SectMeetResult,
} from './rules/sect-meet.ts';
export {
  LEDGER_VERSION,
  DETAIL_WINDOW_YEARS,
  readLedger,
  appendLedger,
  foldLedger,
  foldWorldLedger,
  worldLedgerView,
  ledgerYearLines,
  ledgerOf,
  activePopulation,
  ledgerBytes,
  ledgerSize,
  type LedgerEntry,
  type LedgerYearSummary,
  type WorldLedger,
  type WorldLedgerView,
} from './rules/world-ledger.ts';
export {
  FOCUS_REGION,
  readFocus,
  settleWorldFocus,
  activePlayerOrderSlot,
  worldFocusView,
  focusSlotsOfRegion,
  regionNpcs,
  qingyueNpcs,
  type FocusSlot,
  type FocusMarker,
  type WorldFocus,
} from './rules/world-focus.ts';
export {
  SWORD_LEGACY_REGION,
  SWORD_LEGACY_PLACE,
  FLOOD_REGION_ID,
  FLOOD_PLACE,
  FLOOD_IMMORTAL_COST,
  regionLinkageView,
  resolveSwordLegacy,
  resolveFloodRelief,
  type RegionLinkageView,
  type RegionLinkageSlotView,
  type RegionLinkageOption,
  type SwordLegacyChoice,
  type FloodRoute,
} from './rules/region-linkage.ts';
export {
  RECENT_EVENT_WINDOW,
  SEEN_EVENT_CAP,
  NO_NEW_PREFER_AFTER,
  eventDrawStatsView,
  type EventDrawStats,
} from './rules/event-draw.ts';
export { settleNpcLedgerYear } from './rules/npc-life.ts';
export { readOnlyClues, type ReadOnlyClue } from './rules/story-clues.ts';
export {
  SUPPLY_MATERIAL,
  SUPPLY_MATERIAL_NAME,
  SUPPLY_BATCH,
  SUPPLY_REWARD_PER_UNIT,
  supplyNoticeBoardView,
  supplyFavorsView,
  playerOrderOf,
  acceptSupplyOrder,
  abandonSupplyOrder,
  deliverSupplyOrder,
  type SupplyNotice,
  type SupplyBoardView,
  type SupplyDeliverMode,
  type SupplyFavor,
  type SupplyFavorStatus,
  type PlayerOrder,
} from './rules/supply.ts';
export {
  createEscortPuzzle,
  createEscortState,
  stepEscort,
  type EscortAction,
  type EscortState,
  type EscortStatus,
  type EscortThreat,
} from './rules/escort.ts';
export {
  createBreakTrial,
  stepBreakTrial,
  type BreakTrialAction,
  type BreakTrialRisk,
  type BreakTrialState,
  type BreakTrialStatus,
} from './rules/break-trial.ts';
export {
  storyNewsRows,
  localNewsOf,
  localNewsCountOf,
  type LocalNewsRow,
  type LocalNewsView,
} from './rules/local-news.ts';
export {
  reunionStoryRows,
  reunionFacts,
  reunionView,
  type ReunionRow,
  type ReunionView,
  type ReunionKind,
} from './rules/reunion.ts';
export {
  smallMatterRows,
  smallMattersFor,
  resolveSmallMatter,
  type SmallMatterRow,
  type SmallMatterView,
  type SmallMatterOption,
  type SmallMatterOptionView,
} from './rules/small-matters.ts';
export {
  LETTER_QUEUE_LIMIT,
  LETTER_EXPIRE_TURNS,
  LETTER_TRANSIT_TURNS,
  readLetterBox,
  settleLetters,
  readLetter,
  replyLetter,
  emptyLetterBox,
  type WorldLetter,
  type WorldLetterBox,
  type LetterStatus,
} from './rules/letters.ts';
export {
  ledgerGraphView,
  ledgerEntriesForActor,
  type LedgerGraphNode,
  type LedgerGraphEdge,
  type LedgerGraphView,
} from './rules/ledger-graph.ts';
export {
  worldChronicleView,
  type ChronicleYearRow,
  type WorldChronicleView,
} from './rules/world-chronicle.ts';
export { applyFruit, captureFruit } from './rules/fruit.ts';
export {
  creationPool,
  elementsForRoot,
  rollCreationPool,
  type CreationCandidate,
  type CreationPool,
} from './rules/creation.ts';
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
  listTrials,
  getTrialInfo,
  getTrialMilestones,
  totalTrialStars,
  trialStarConds,
  trialStarFor,
  type TrialView,
  type TrialMilestoneView,
} from './rules/trial.ts';
export {
  claimableQuests,
  getQuestInfo,
  questProgress,
  type QuestDefinition,
  type QuestView,
} from './rules/quest.ts';
export {
  getTribLayerInfo,
  TRIB_LAYER_MAX,
  type TribLayer,
  type TribLayerView,
} from './rules/trib-layer.ts';
export { gameView } from './state/view.ts';
export {
  beastAttackBonus,
  benmingTrialRate,
  companionMaintenanceCosts,
  deployCompanions,
  natalDomainView,
  warBeast,
  type NatalDomainLayerView,
  type NatalDomainView,
  type NatalTrialView,
} from './rules/companions.ts';
export {
  clanCraftBonus,
  clanMonthlyPreview,
  clanPopCap,
  settleClanMonth,
  type ClanMonthlyMods,
  type ClanElderEffect,
  type ClanIndustryPreview,
  type ClanMonthlyPreview,
  type ClanRuleEffect,
} from './rules/clan.ts';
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
  DEFAULT_COMBAT_CAPS,
  clampBurnMul,
  clampGuard,
  clampHealBonus,
  clampPoisonPct,
  clampShred,
  combatCaps,
  readCombatCaps,
  type CombatCaps,
} from './rules/combat-caps.ts';
export {
  COMBAT_HANDOVER_CODES,
  COMBAT_POLICIES,
  combatPolicyHandover,
  combatPolicyView,
  combatSemiKeyMoments,
  describeCombatDecision,
  type CombatHandoverCode,
  type CombatGuardView,
  type CombatHitPreview,
  type CombatIntentView,
  type CombatKeyMoment,
  type CombatPace,
  type CombatPolicyActionView,
  type CombatPolicyDecision,
  type CombatPolicyDef,
  type CombatPolicyHandover,
  type CombatPolicyId,
  type CombatPolicyOpts,
  type CombatPolicyView,
} from './rules/combat-policy.ts';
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
export { lifeOrdinal } from './state/life-count.ts';
export {
  TITLES_DEFAULTS,
  TitlesStateSchema,
  requireTitles,
  titlesOf,
  type TitlesState,
} from './state/titles.ts';
export {
  DAOTRACE_DEFAULTS,
  DaotraceStateSchema,
  daotraceOf,
  requireDaotrace,
  type DaotraceState,
} from './state/daotrace.ts';
export {
  CODEX_DEFAULTS,
  CodexStateSchema,
  codexOf,
  requireCodex,
  type CodexState,
} from './state/codex.ts';
export {
  SPIRITS_DEFAULTS,
  SpiritEntrySchema,
  SpiritsStateSchema,
  requireSpirits,
  spiritsOf,
  type SpiritEntry,
  type SpiritsState,
} from './state/spirits.ts';
export {
  CAVE_DEFAULTS,
  CaveStateSchema,
  caveOf,
  requireCave,
  type CaveState,
} from './state/cave.ts';
export { calendarLabel, seasonFactors, seasonOf, SEASONS, type Season } from './rules/season.ts';
export {
  alignedFavorDelta,
  alignedShopPrice,
  alignmentAxis,
  alignmentEndingId,
  alignmentFavorMultiplier,
  alignmentLabel,
  alignmentOf,
  alignmentShopMultiplier,
  type Alignment,
  type AlignmentPreference,
} from './rules/alignment.ts';
export {
  currentXun,
  daotraceCap,
  daotraceMultiplier,
  getDaotraceOverview,
  DAOTRACE_SWITCH_COOLDOWN_XUN,
  effectiveDaotrace,
  gainCombatDaotrace,
  gainCombatDaotraceTracked,
  gainCraftDaotrace,
  gainCultivationYearDaotrace,
  gainDaotrace,
  gainDungeonDaotrace,
  setDaotraceMain,
  setDaotraceSub,
} from './rules/daotrace.ts';
export {
  codexGroupViews,
  codexGroups,
  codexStateView,
  recordCodexSeen,
  resonanceBonus,
  type CodexGroup,
  type CodexGroupView,
} from './rules/codex.ts';
export { gainSkillDaotrace, skillDaotong } from './rules/combat-daotrace.ts';
export {
  EQUIP_XP,
  FEED_XP,
  REFINE_XP,
  SPIRIT_COMBO_HEAL_BONUS,
  SPIRIT_COMBO_POWER_CAP,
  SPIRIT_COMBO_POWER_STEP,
  SPIRIT_COMBO_WARD_BONUS,
  SPIRIT_DIVERSITY_CAP,
  SPIRIT_DIVERSITY_STEP,
  SPIRIT_QUALITY_MULTIPLIER,
  SPIRIT_XP_THRESHOLDS,
  TRY_REFINE_CHANCE,
  acquireSpirit,
  activeSpiritCombos,
  addSpiritXp,
  drawSpirit,
  equippedSpiritIds,
  hiddenSpiritPool,
  isTryRefineSuccess,
  normalizeSpirit,
  pickWeightedSpirit,
  settleSpiritsXun,
  spiritBase,
  spiritCombatModifiers,
  spiritComboDefinitions,
  spiritDefinition,
  spiritDefinitions,
  spiritDiversityMultiplier,
  spiritEquipLimit,
  spiritEquipLimitFor,
  spiritFeed,
  spiritHungerLimit,
  spiritHungerMultiplier,
  spiritName,
  spiritPlayerTurn,
  spiritPowerBonus,
  spiritQuality,
  spiritQualityMultiplier,
  spiritSourceWeight,
  spiritStateView,
  type SpiritBase,
  type SpiritCombo,
  type SpiritComboBonus,
  type SpiritCombatModifiers,
  type SpiritDefinition,
  type SpiritQuality,
  type SpiritRole,
  type SpiritSource,
} from './rules/spirits.ts';
export {
  cmdEquipSpirit,
  cmdFeed,
  cmdFeedBatch,
  cmdNatalBind,
  cmdRefineSpirit,
  cmdTryRefine,
  cmdUnequipSpirit,
  feedSpiritBatch,
  spiritCommandState,
  tryRefineSpirits,
  type SpiritFeedArgs,
  type SpiritFeedBatchArgs,
  type SpiritIdArgs,
  type SpiritMaterials,
  type SpiritRefineArgs,
  type SpiritTryRefineArgs,
  type SpiritTryRefineResult,
} from './commands/world/spirits.ts';
export {
  BONUS_KINDS,
  aggregateBonuses,
  bonusMultiplier,
  craftSpeedBonus,
  craftSpeedMultiplier,
  emptyBonuses,
  normalizeTitleBonus,
  syncTitleLifeBonus,
  wornTitleBonuses,
  type BonusKind,
  type BonusTotals,
  type BonusValue,
  type TitleBonus,
} from './rules/bonus.ts';
export {
  TITLE_CONDITION_TYPES,
  cmdTitleWear,
  refreshTitles,
  titleConditionMet,
  titleDefinitions,
  type TitleConditionType,
  type TitleDefinition,
} from './rules/titles.ts';
export {
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
  achievementFingerprint,
  achievementRealm,
  refreshAchievements,
  type AchievementDefinition,
  type AchievementEntry,
  type AchievementFacts,
} from './rules/achievements.ts';
export {
  batchNoticeText,
  batchResult,
  type BatchFailure,
  type BatchResult,
} from './rules/batch.ts';
export {
  shintoVowPreview,
  type ShintoGraceSource,
  type ShintoVowPreview,
} from './rules/shinto-vow.ts';
export {
  deriveGoal,
  deriveGoalOverview,
  type Goal,
  type GoalCta,
  type GoalOverview,
  type UrgentReminder,
  type GoalOptions,
} from './rules/goal.ts';
export {
  journeyView,
  breakStatusOf,
  cultivateProgressOf,
  cultivateTimingOf,
  urgentMatterOf,
  chainAmountDeltas,
  signedAmount,
  periodOf,
  advancePeriod,
  formatPeriod,
  type JourneyView,
  type JourneyViewOptions,
  type JourneyStage,
  type JourneyActiveStep,
  type JourneyOffer,
  type JourneyResultView,
  type JourneyLegacyDone,
  type JourneyManualOffer,
  type JourneyAction,
  type JourneyBlocker,
  type JourneyCostView,
  type JourneyRetreat,
  type JourneyRisk,
  type JourneyDelta,
  type BreakStatusView,
  type BreakLineView,
  type BreakBlock,
  type CultivateProgressView,
  type CultivateLineProgress,
  type CultivateTimingView,
  type CultivateTimingOption,
  type Period,
} from './rules/journey.ts';
export {
  CAVE_FACILITY_MAX_LEVEL,
  CAVE_PLANT_MAX_COUNT,
  CAVE_DISASTER_PERIODS,
  CAVE_GRADE_NAMES,
  CAVE_PROMOTE_FOUNDATION,
  caveDisasterChance,
  caveFacilityDefinitions,
  cavePeriod,
  cavePlantDefinitions,
  caveWarning,
  getCaveDisasterInfo,
  harvestCave,
  plantCave,
  promoteCave,
  refreshCaveDisaster,
  caveDisasterPreview,
  type CaveDisasterPreview,
  settleCaveDisaster,
  settleCaveMonth,
  settleCaveYear,
  triggerCaveDisaster,
  upgradeCaveFacility,
  type CaveDisaster,
  type CaveDisasterInfo,
  type CaveDisasterSettlement,
  type CaveFacilityUpgradeResult,
  type CaveHarvestItem,
  type CaveHarvestResult,
  type CavePlantResult,
  type CavePromotionResult,
  type CaveWarning,
  type CaveYieldDetail,
  type CaveYieldItem,
} from './rules/cave.ts';
export {
  cmdCaveHarvest,
  cmdCavePlant,
  cmdCavePromote,
  cmdCaveUpgradeFacility,
  type CaveFacilityArgs,
  type CavePlantArgs,
} from './commands/world/cave.ts';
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
export { buildChronicle } from './chronicle/index.ts';
export {
  clearDaoScar,
  daoScarView,
  sortDaoScarPaths,
  type DaoScarClearPathId,
  type DaoScarClearPathView,
  type DaoScarView,
} from './rules/dao-scar.ts';
export {
  orthodoxyView,
  triggerXiesiAct1,
  triggerXiesiAct2,
  type OrthodoxyStatus,
  type OrthodoxyView,
} from './rules/orthodoxy.ts';
export {
  addShenxingPoints,
  shenxingPointsOf,
  shenxingTier,
  shenxingMortal,
  shenxingMortalOf,
  type ShenxingMortalView,
} from './rules/shenxing.ts';
export {
  tianjiangDutyPerksFromView,
  dutySlotsForRank,
  type TianjiangDutyPerks,
} from './rules/tianjiang.ts';
export {
  npcLifeViewOf,
  npcLifeStateOf,
  type NpcLifeView,
  type NpcLifeState,
} from './rules/npc-life.ts';
export { eventChainView, type EventChainView } from './rules/event-chain.ts';
export { pastShadowOf, shadowDraftOf, type PastShadow, type ShadowDraft } from './rules/shadow.ts';
export { removeDestinyScars } from './rules/destiny.ts';
export { skillEquipLimit } from './commands/combat/index.ts';
export {
  BODY_NATAL_SPECS,
  ELEMENT_STARTER_SOURCES,
  ROOT_COMBO_SPECS,
  activeBodyNatalSpec,
  advanceRootCombo,
  bodyCombatModifiers,
  bodySpecById,
  executeBodyNatalSkill,
  forgeAcquiredBody,
  readBodyRootState,
  readReserveSkills,
  rootComboSpecOf,
  switchActiveBody,
  toggleReserveSkill,
  type AcquiredBodyId,
  type BodyNatalSpec,
  type BodyRootState,
  type RootComboSpec,
} from './rules/body-root.ts';
export {
  BEAST_ORDER_SPECS,
  BEAST_STAGE2_BRANCHES,
  beastOrderFor,
  beastStanceLabel,
  beastStanceOf,
  executeBeastOrderAction,
  setBeastBranch,
  setBeastStance,
  setSupportBeast,
  supportBeastIndexOf,
  swapCombatBeast,
  type BeastBranchSpec,
  type BeastOrderSpec,
  type BeastStance,
} from './rules/beast-orders.ts';
export type {
  ChronicleBook,
  ChronicleChapter,
  ChronicleEntry,
  ChronicleLine,
  ChapterId,
} from './chronicle/index.ts';
// C1「版本与承诺」：规则版本标记、选择账本、承诺状态与只读查询。
export {
  STORY_COMMITMENT_KINDS,
  STORY_LEDGER_VERSION,
  STORY_RULES_LEGACY,
  STORY_RULES_VERSION,
  StoryChoiceEntrySchema,
  StoryCommitmentCloseSchema,
  StoryCommitmentKindSchema,
  StoryCommitmentSchema,
  StoryCommitmentStoredStatusSchema,
  StoryDeltasSchema,
  StoryLedgerSchema,
  StoryLedgerTimeSchema,
  StoryMonthSchema,
  StoryRulesMarkerSchema,
  addStoryMonths,
  effectiveStoryCommitmentStatus,
  emptyStoryLedger,
  isStoryMonthPast,
  isStoryPromptWindowOpen,
  readStoryLedger,
  storyMonthLabel,
  storyRulesInfo,
  storyTimeOf,
  writeStoryLedger,
  type StoryChoiceEntry,
  type StoryCommitment,
  type StoryCommitmentClose,
  type StoryCommitmentKind,
  type StoryCommitmentStatus,
  type StoryCommitmentStoredStatus,
  type StoryDeltas,
  type StoryLedger,
  type StoryLedgerRead,
  type StoryLedgerReadStatus,
  type StoryLedgerTime,
  type StoryMonth,
  type StoryRulesInfo,
  type StoryRulesMarker,
  type StoryRulesMode,
} from './state/story-ledger.ts';
export {
  STORY_UNKNOWN_CHOICE_TEXT,
  canAskSupply,
  markStoryCommitmentUsed,
  recordStoryChoice,
  requiresCashSettlement,
  settleStoryCashOnlyForSupply,
  storyChoiceAlreadySettled,
  storyFollowUpRuleOf,
  storyFollowUps,
  storyLedgerRefusal,
  storyLedgerView,
  type StoryCashTrade,
  type StoryChoiceRecordInput,
  type StoryChoiceView,
  type StoryCommitmentView,
  type StoryFollowUp,
  type StoryFollowUpRule,
  type StoryLedgerView,
} from './rules/story-ledger.ts';
