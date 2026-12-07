import { z } from 'zod';
import { CoreError } from '../errors.ts';
import type { GameState } from './types.ts';

/** P2a 从旧 S 中迁出的修炼域字段。共享域仍留在 legacy，由规则层显式读取。 */
export const CULTIVATE_KEYS = [
  'age',
  'cultivation',
  'root',
  'rootEls',
  'body',
  'gongfa',
  'daogong',
  'ownedGongfa',
  'xRealm',
  'xStage',
  'xiuwei',
  'xiuAcc',
  'lastGain',
  'meditate',
  'pillar',
  'pos',
  'xianghuo',
  'xianghuoQian',
  'lifeMax',
  'lifeStop',
  'lifeStopUsed',
  'lifeGfBonus',
  'quench',
  'quenchApplied',
  'trib',
  'tribLock',
  'prep',
  'breakBonus',
  'cultBonus',
  'kaiMaiXun',
  'hdRate',
  'breakLine',
  'afterBreak',
  'breakPop',
  'holdEvent',
  'jinxing',
  'guowei',
  'guoweiStab',
  'fengUntil',
  'lastBreakMode',
  'miao',
  'miaoHao',
  'sui',
  'chunImmune',
  'pendingQuanbing',
  'anchors',
  'daoyin',
  'xianji',
  'daotong',
  'sanxuan',
  'shenTong',
  'unlockStage',
  'justBroke',
  'justClosed',
  // W1-4：三关仪式与道伤。三处同改（KEYS + schema .optional() + DEFAULTS），
  // 否则 normalizeCultivateState() 会把字段丢掉。
  'breakRitual',
  'breakScars',
] as const;

/** meta 已经拥有的旧字段，v2 迁移时从 legacy 删除，避免两份真源。 */
export const LEGACY_META_KEYS = [
  'seed',
  'turn',
  'year',
  'month',
  'xun',
  'phase',
  'started',
] as const;

const recordSchema = z.record(z.string(), z.unknown());
const stringArraySchema = z.array(z.string());
const anchorSchema = z.record(z.string(), z.number());

export const CultivateStateSchema = z
  .object({
    age: z.number().int().nonnegative(),
    cultivation: z.enum(['xian', 'shen', 'both']),
    root: z.string().nullable(),
    rootEls: stringArraySchema,
    body: z.string(),
    gongfa: stringArraySchema,
    daogong: z.string().nullable(),
    ownedGongfa: stringArraySchema,
    xRealm: z.number().int().nonnegative(),
    xStage: z.number().int().nonnegative(),
    xiuwei: z.number().finite().nonnegative(),
    xiuAcc: z.number().finite().nonnegative(),
    lastGain: z.number().finite(),
    meditate: z.boolean(),
    pillar: z.number().int().nonnegative(),
    pos: z.number().int().nonnegative(),
    xianghuo: z.number().finite().nonnegative(),
    xianghuoQian: z.number().finite().nonnegative(),
    lifeMax: z.number().finite().nonnegative(),
    lifeStop: z.boolean(),
    lifeStopUsed: z.boolean(),
    lifeGfBonus: z.number().finite().nonnegative(),
    quench: z.number().int().nonnegative(),
    quenchApplied: z.number().int().nonnegative(),
    trib: recordSchema.nullable(),
    tribLock: z.number().int().nonnegative(),
    prep: recordSchema.nullable(),
    breakBonus: z.number().finite().nonnegative(),
    cultBonus: z.number().finite().positive(),
    kaiMaiXun: z.number().int().nonnegative(),
    hdRate: z.number().finite().nonnegative(),
    breakLine: z.enum(['xian', 'shen']).nullable(),
    afterBreak: stringArraySchema,
    breakPop: recordSchema.nullable(),
    holdEvent: z.boolean(),
    jinxing: z.boolean(),
    guowei: recordSchema.nullable(),
    guoweiStab: z.number().finite().nonnegative(),
    fengUntil: z.number().int().nonnegative(),
    lastBreakMode: z.enum(['self', 'borrow', 'seize']).nullable(),
    miao: z.union([z.string(), z.number()]),
    miaoHao: z.string().nullable(),
    sui: z.boolean(),
    chunImmune: z.boolean(),
    pendingQuanbing: z.boolean(),
    anchors: anchorSchema,
    daoyin: z.array(recordSchema),
    xianji: z.string().nullable(),
    daotong: z.string().nullable(),
    sanxuan: z.string().nullable(),
    shenTong: z.array(z.string()),
    unlockStage: z.number().int().nonnegative(),
    justBroke: z.boolean(),
    justClosed: z.boolean(),
    /** 进行中的破境仪式三关状态；null 表示没有仪式。 */
    breakRitual: recordSchema.nullable().optional(),
    /** 破境留下的道伤（每条形如 { realm, id, text, months }）。 */
    breakScars: z.array(recordSchema).optional(),
  })
  .strict();

export type CultivateState = z.infer<typeof CultivateStateSchema>;

/** 旧档缺字段时只在迁移边界补默认值；命令运行时不静默兜底。 */
export const CULTIVATE_DEFAULTS: CultivateState = {
  age: 0,
  cultivation: 'xian',
  root: null,
  rootEls: [],
  body: 'plain',
  gongfa: ['juqi'],
  daogong: 'juqi',
  ownedGongfa: ['juqi'],
  xRealm: 0,
  xStage: 0,
  xiuwei: 0,
  xiuAcc: 0,
  lastGain: 0,
  meditate: false,
  pillar: 0,
  pos: 0,
  xianghuo: 0,
  xianghuoQian: 0,
  lifeMax: 120,
  lifeStop: false,
  lifeStopUsed: false,
  lifeGfBonus: 0,
  quench: 0,
  quenchApplied: 0,
  trib: null,
  tribLock: 0,
  prep: null,
  breakBonus: 0,
  cultBonus: 1,
  kaiMaiXun: 0,
  hdRate: 0,
  breakLine: null,
  afterBreak: [],
  breakPop: null,
  holdEvent: false,
  jinxing: false,
  guowei: null,
  guoweiStab: 0,
  fengUntil: 0,
  lastBreakMode: null,
  miao: '野祀',
  miaoHao: null,
  sui: false,
  chunImmune: false,
  pendingQuanbing: false,
  anchors: { wu: 0, ren: 0, shi: 0, yi: 0 },
  daoyin: [],
  xianji: null,
  daotong: null,
  sanxuan: null,
  shenTong: [],
  unlockStage: 0,
  justBroke: false,
  justClosed: false,
  breakRitual: null,
  breakScars: [],
};

export function normalizeCultivateState(value: Record<string, unknown>): CultivateState {
  const raw: Record<string, unknown> = {};
  for (const key of CULTIVATE_KEYS) raw[key] = key in value ? value[key] : CULTIVATE_DEFAULTS[key];
  return CultivateStateSchema.parse(raw);
}

export function cultivateOf(state: GameState): CultivateState | undefined {
  const value = state.domains.cultivate;
  return value === undefined ? undefined : CultivateStateSchema.parse(value);
}

export function requireCultivate(state: GameState): CultivateState {
  const value = state.domains.cultivate;
  if (value === undefined) {
    throw new CoreError('COMMAND_PRECONDITION', '当前状态没有修炼域；请先通过迁移链载入旧档');
  }
  CultivateStateSchema.parse(value);
  return value as CultivateState;
}

export function legacyOf(state: GameState): Record<string, unknown> {
  const value = state.domains.legacy;
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CoreError('SAVE_STATE_INVALID', 'domains.legacy 必须是对象');
  }
  return value as Record<string, unknown>;
}

/** 迁移期与黄金对照共用：把新外壳还原成旧 S 的可比形状。 */
export function toLegacyView(state: GameState): Record<string, unknown> {
  const cultivate = state.domains.cultivate;
  const seed = Number(state.meta.seed);
  const domains: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(state.domains)) {
    if (name === 'legacy' || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    Object.assign(domains, value);
  }
  return {
    ...structuredClone(legacyOf(state)),
    ...structuredClone(domains),
    ...(cultivate ? structuredClone(cultivate) : {}),
    seed: Number.isFinite(seed) ? seed : state.meta.seed,
    turn: state.meta.turn,
    year: state.meta.year,
    month: state.meta.month,
    xun: state.meta.xun,
    phase: state.meta.phase,
    started: state.meta.started,
  };
}
