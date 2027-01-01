import type { CmdCtx } from '../engine/ctx.ts';
import { makeRng } from '../engine/rng.ts';
import { cultivateOf } from '../state/cultivate.ts';
import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';
import { breakGate, shenBreakGateRows, type BreakGateRow } from './break.ts';
import {
  hasShenLine,
  hasXianLine,
  isBoth,
  isShen,
  maxXianghuo,
  pillar as pillarOf,
  xrealm,
} from './cultivate.ts';
import {
  CHAIN_ACT_NAMES,
  activeChainOf,
  chainResultOf,
  chainStepCost,
  currentChainOf,
  depositPaidOf,
  scaleChainFoe,
  type ActiveChainRecord,
  type ChainAmounts,
  type ChainChoice,
  type ChainOutcomeKind,
  type ChainResultRecord,
  type ChainStep,
  type EventChainRow,
} from './event-chain.ts';
import { storyFollowUps, type StoryFollowUp } from './story-ledger.ts';
import { activePlayerOrderSlot } from './world-focus.ts';

/**
 * 故事引导线只读投影（大改版 B1/B2/B7/B8）。
 *
 * 纯查询：不写 state、不 emit、不掷随机数，也不调用任何会标准化/改写状态的函数
 * （`toLegacyView` 之类会回写的路径一律不走）。所有文案从内容表或已发生状态事实派生；
 * 视图层只消费这里的结果，不复制扣款、门槛或时间推算。
 */

export interface JourneyBlocker {
  id: string;
  label: string;
  text: string;
  hint: string;
}

export interface JourneyDelta {
  key: keyof ChainAmounts;
  label: string;
  value: number;
  text: string;
}

export interface JourneyCostView {
  /** 本幕还需新垫付的灵石。 */
  required: number;
  /** 已垫付的灵石（旧档按 step>1 识别为全额）。 */
  paid: number;
  shortfall: number;
  affordable: boolean;
  stones: number;
  /** 是否已垫付（含未扣完的异常状态）。 */
  retained: boolean;
  note: string;
  text: string;
}

export interface JourneyRetreat {
  text: string;
  depositNote: string;
  paid: number;
  retained: boolean;
}

export interface JourneyRisk {
  foe: { name: string; power: number; hp: number; hpMax: number; rank: number };
  hint: string;
  winText: string;
  loseText: string;
  fleeText: string;
}

export interface JourneyAction {
  id: string;
  testId: string;
  label: string;
  detail: string;
  tone: 'primary' | 'secondary' | 'quiet';
  enabled: boolean;
  disabledReason?: string;
  /** 纯客户端动作（收起 / 查看 / 继续），不派发 core 命令。 */
  client?: 'preview' | 'fold' | 'continue' | 'open-break';
  command?: { name: string; args?: Record<string, unknown> };
  /** 需要二次确认才真正调用（暂且放下 → 确认放弃）。 */
  confirm?: { label: string; testId: string; text: string };
  /** 该动作直接的灵石变动（0 = 零扣款；advance 首幕为垫付额）。 */
  stonesDelta: number;
}

export interface JourneyActiveStep {
  id: string;
  title: string;
  step: number;
  stepsTotal: number;
  stepName: string;
  progressText: string;
  stepLabel: string;
  body: string;
  action: string;
  hint: string;
  objective: string;
  deposit: number;
  battleStarted: boolean;
  /** 第三幕遁走回到原幕时内容表的回响；其余时候为空串。 */
  fleeText: string;
  choices: ChainChoice[];
  foe: JourneyRisk['foe'] | null;
  startedAt: number;
}

export interface JourneyOffer {
  id: string;
  title: string;
  volume: string;
  teaserTitle: string;
  teaserText: string;
  intro: string;
  steps: { step: number; title: string; text: string; action: string }[];
  cost: JourneyCostView;
  blockers: JourneyBlocker[];
  eligible: boolean;
  retreatText: string;
  earnHint: string;
}

export interface JourneyResultView {
  seq: number;
  id: string;
  title: string;
  kind: ChainOutcomeKind;
  kindLabel: string;
  headline: string;
  choiceId?: string;
  choiceLabel?: string;
  text: string;
  note: string;
  deposit: { paid: number; retained: boolean; note: string; summary: string };
  grossDeltas: JourneyDelta[];
  netDeltas: JourneyDelta[];
  gross: ChainAmounts;
  net: ChainAmounts;
  turn: number;
  year: number;
  month: number;
  /** 本次选择带来、此刻仍可履行的后续承诺（storyFollowUps 单一真源；过期/已完成/条件不满足为空）。 */
  followUps: StoryFollowUp[];
}

export interface JourneyLegacyDone {
  id: string;
  title: string;
  volume: string;
  label: string;
  text: string;
}

export interface JourneyManualOffer {
  id: string;
  title: string;
  volume: string;
  label: string;
  testId: string;
  costText: string;
  shortfall: number;
  eligible: boolean;
  stonesDelta: number;
}

export type JourneyStage = 'active' | 'result' | 'offer' | 'legacy-done' | 'idle';

export interface JourneyView {
  stage: JourneyStage;
  hasStory: boolean;
  volume: string;
  rowId: string;
  title: string;
  active: JourneyActiveStep | null;
  offer: JourneyOffer | null;
  result: JourneyResultView | null;
  legacyDone: JourneyLegacyDone | null;
  /** 零扣款「这次不去」后的显式重开入口（不自动邀约，玩家亲手点才激活）。 */
  manual: JourneyManualOffer[];
  actions: JourneyAction[];
  blockers: JourneyBlocker[];
  cost: JourneyCostView;
  retreat: JourneyRetreat;
  risk: JourneyRisk | null;
}

export interface JourneyViewOptions {
  /** 客户端已点「继续」阅毕的结果序号；只影响 stage，不改状态；null/undefined 表示尚未阅毕。 */
  resultDismissedSeq?: number | null;
}

/* ------------------------------------------------------------------ */
/* 基础读取（只读）                                                     */
/* ------------------------------------------------------------------ */

const AMOUNT_LABELS: Record<keyof ChainAmounts, string> = {
  stones: '灵石',
  merit: '功德',
  karma: '业力',
  insightXp: '悟道',
};

const KIND_LABELS: Record<ChainOutcomeKind, string> = {
  chosen: '结果已定',
  abandoned: '暂且放下',
  declined: '这次不去',
  lost: '斗法败北',
};

function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round(value: number): number {
  return Math.round(value);
}

function hasTable(content: Readonly<Record<string, unknown>>, ...names: string[]): boolean {
  return names.every((name) => content[name] !== undefined);
}

/** 大改版故事引导只服务显式 v2 新局；无标记旧档继续原规则、原链。 */
function isStoryRulesV2(state: GameState): boolean {
  return num(rec(rec(rec(state.domains.meta).storyRules)).version) === 2;
}

function idleJourneyView(): JourneyView {
  return {
    stage: 'idle',
    hasStory: false,
    volume: '',
    rowId: '',
    title: '',
    active: null,
    offer: null,
    result: null,
    legacyDone: null,
    manual: [],
    actions: [],
    blockers: [],
    cost: {
      required: 0,
      paid: 0,
      shortfall: 0,
      affordable: true,
      stones: 0,
      retained: false,
      note: '',
      text: '',
    },
    retreat: { text: '', depositNote: '', paid: 0, retained: false },
    risk: null,
  };
}

/** 只读 CmdCtx：只供 breakGate / xrealm / pillar 等读函数使用，绝不传给写状态的函数。 */
function readCtx(state: GameState, content: Readonly<Record<string, unknown>>): CmdCtx {
  return {
    s: state,
    c: content,
    rng: makeRng(0),
    emit: () => undefined,
    now: () => 0,
    contentDraw: false,
  };
}

/** 字符串契约：`+120`、`−20`、`0`。 */
export function signedAmount(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded.toLocaleString('zh-CN')}`;
  if (rounded < 0) return `−${Math.abs(rounded).toLocaleString('zh-CN')}`;
  return '0';
}

export function chainAmountDeltas(amounts: ChainAmounts, onlyNonZero = true): JourneyDelta[] {
  const keys: (keyof ChainAmounts)[] = ['stones', 'merit', 'karma', 'insightXp'];
  const out: JourneyDelta[] = [];
  for (const key of keys) {
    const value = Math.round(num(amounts[key]));
    if (onlyNonZero && value === 0) continue;
    out.push({
      key,
      label: AMOUNT_LABELS[key],
      value,
      text: `${AMOUNT_LABELS[key]} ${signedAmount(value)}`,
    });
  }
  return out;
}

function emptyAmounts(): ChainAmounts {
  return { stones: 0, merit: 0, karma: 0, insightXp: 0 };
}

function chainRowById(
  content: Readonly<Record<string, unknown>>,
  id: string,
): EventChainRow | null {
  const rows = Array.isArray(content.EVENT_CHAINS) ? (content.EVENT_CHAINS as EventChainRow[]) : [];
  return rows.find((row) => row.id === id) ?? null;
}

function volumeOf(row: EventChainRow): string {
  return String(row.volume ?? '').trim();
}

function depositNoteOf(row: EventChainRow | null, paid: number, required: number): string {
  const fromTable = row?.depositNote?.trim();
  if (fromTable) return fromTable;
  if (paid > 0) return `已垫的 ${paid} 灵石不退。`;
  if (required > 0) return `接起这一程须先垫 ${required} 灵石；一经垫付，不退。`;
  return '本程不耗灵石。';
}

/* ------------------------------------------------------------------ */
/* 破境与修行进度（B8）                                                 */
/* ------------------------------------------------------------------ */

export interface BreakBlock {
  id: string;
  label: string;
  short: string;
  text: string;
  hint: string;
}

export interface BreakLineView {
  line: 'xian' | 'shen';
  lineLabel: string;
  unit: string;
  current: number;
  need: number;
  atEnd: boolean;
  /** 资源已达本境门槛（或已至尽头）。 */
  thresholdMet: boolean;
  gate: BreakBlock[];
  gateOk: boolean;
  /** 资格满足且还可破：才提示破境。 */
  canBreak: boolean;
}

export interface BreakStatusView {
  known: boolean;
  line: 'xian' | 'shen' | 'both' | 'none';
  /** 可破境（至少一条线：资源满 + gate 全过 + 未到尽头）。 */
  ready: boolean;
  /** 至少一条线资源已满但未到尽头。 */
  resourceFull: boolean;
  atEnd: boolean;
  blocked: BreakBlock[];
  lines: BreakLineView[];
  missing: string[];
  /** '可破境' | `尚缺：…` | ''（修为未满时为空）。 */
  text: string;
  hint: string;
}

const GATE_SHORT: Record<string, string> = {
  roots: '功法与灵根不合',
  book: '尚未读通道书',
  insight: '悟性未达 12',
  piety: '香火虔诚不足',
  miao_tier: '庙制未达',
  shen_order: '神廷位阶未足',
  pillar: '柱位未达',
};

function toBlock(row: BreakGateRow): BreakBlock {
  return {
    id: row.id,
    label: row.label,
    short: GATE_SHORT[row.id] ?? row.label,
    text: row.text,
    hint: row.hint,
  };
}

const EMPTY_BREAK: BreakStatusView = {
  known: false,
  line: 'none',
  ready: false,
  resourceFull: false,
  atEnd: false,
  blocked: [],
  lines: [],
  missing: [],
  text: '',
  hint: '',
};

/**
 * 破境真实资格（只读）：读现有 `breakGate` 与 `breakReady` 同源的资源阈值。
 * - 仙道：修为 >= XIAN_REALMS[xRealm].need；xRealm>=4 为尽头。
 * - 神道：香火 >= PILLARS[pillar].need；末柱为尽头。
 * - 双修：两条线各自按真实资源判断，不把香火塞进仙道修为分母；
 *   gate 也按线取真源：仙道侧（仙道/双修）走 `breakGate`，神道侧（神道/双修）走
 *   `shenBreakGateRows`——`breakGate` 在双修时只算仙道门槛（`isShen(c)=false`），
 *   不能把它的结果套给神道侧。
 * 资源满但 gate 未过 → `blocked` 非空、`ready=false`；某条线 gate 全过才 `ready=true`。
 */
export function breakStatusOf(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): BreakStatusView {
  const c = cultivateOf(state);
  if (!c) return EMPTY_BREAK;
  const xianLine = hasXianLine(c);
  const shenLine = hasShenLine(c);
  const line: BreakStatusView['line'] = isBoth(c)
    ? 'both'
    : isShen(c)
      ? 'shen'
      : xianLine
        ? 'xian'
        : 'none';
  if (line === 'none') return EMPTY_BREAK;

  const needXianTables = xianLine && hasTable(content, 'XIAN_REALMS');
  const needShenTables =
    shenLine && hasTable(content, 'PILLARS', 'POSITIONS', 'SHEN_REALMS', 'PIETY');
  const ctx = readCtx(state, content);

  // 1) 资源线
  const lines: BreakLineView[] = [];
  let xianStageOut = false;

  if (xianLine && needXianTables) {
    let atEnd = false;
    let need = 0;
    let thresholdMet = false;
    let lineName = '仙道';
    try {
      const realm = xrealm(ctx, c);
      need = Math.max(0, num(realm.need));
      atEnd = c.xRealm >= 4;
      thresholdMet = atEnd || (need > 0 && c.xiuwei >= need);
      lineName = realm.name;
      // 与 requireXianBreakReady 同口径：阶段下标已越出本境可破范围时不能假装可破。
      xianStageOut = !atEnd && c.xStage >= (Array.isArray(realm.stages) ? realm.stages.length : 0);
    } catch {
      atEnd = false;
    }
    lines.push({
      line: 'xian',
      lineLabel: lineName,
      unit: '修为',
      current: num(c.xiuwei),
      need,
      atEnd,
      thresholdMet,
      gate: [],
      gateOk: false,
      canBreak: false,
    });
  }
  if (shenLine && needShenTables) {
    let atEnd = false;
    let need = 0;
    let thresholdMet = false;
    let lineName = '神道';
    try {
      const p = pillarOf(ctx, c);
      const pillars = content.PILLARS as unknown[];
      need = Math.max(0, num(p.need));
      atEnd = c.pillar >= pillars.length - 1;
      thresholdMet = atEnd || (need > 0 && c.xianghuo >= need);
      lineName = p.name;
    } catch {
      atEnd = false;
    }
    lines.push({
      line: 'shen',
      lineLabel: lineName,
      unit: '香火',
      current: num(c.xianghuo),
      need,
      atEnd,
      thresholdMet,
      gate: [],
      gateOk: false,
      canBreak: false,
    });
  }
  if (!lines.length) return EMPTY_BREAK;

  // 2) 按线取现有 gate 真源（break.ts）：只有 blocked 才是未满足阻碍，rows 里含已满足项，不能当阻碍展示。
  const gateFor = (which: 'xian' | 'shen'): { rows: BreakBlock[]; ok: boolean } => {
    try {
      const rows: BreakBlock[] = [];
      if (which === 'xian') {
        const gate = breakGate(ctx, c);
        rows.push(...gate.blocked.map(toBlock));
        if (xianStageOut) {
          rows.push({
            id: 'xstage',
            label: '仙道阶段已越界',
            short: '仙道阶段已越界',
            text: `当前阶段下标 ${c.xStage} 超出本境可破范围`,
            hint: '先恢复合法存档或完成当前阶段后再破境。',
          });
        }
      } else {
        const blocked = shenBreakGateRows(ctx, c).filter((row) => !row.ok);
        rows.push(...blocked.map(toBlock));
      }
      if (c.tribLock > 0) {
        rows.push({
          id: 'triblock',
          label: '天劫余威未散',
          short: '天劫余威未散',
          text: `天劫余威未散，还需 ${c.tribLock} 旬`,
          hint: '静候一旬或推进时节，余威散去后再破境。',
        });
      }
      return { rows, ok: rows.length === 0 };
    } catch {
      return { rows: [], ok: false };
    }
  };

  for (const item of lines) {
    const gate = gateFor(item.line);
    item.gate = gate.rows;
    item.gateOk = gate.ok;
    item.canBreak = !item.atEnd && item.thresholdMet && gate.ok;
  }

  // 哪条线的门槛已达（未到尽头）？双修时各自看自己那条线的 gate。
  const readyLines = lines.filter((item) => item.thresholdMet && !item.atEnd);
  const resourceFull = readyLines.length > 0;
  const atEnd = lines.length > 0 && lines.every((item) => item.atEnd);
  const blockedLines = readyLines.filter((item) => !item.gateOk);
  const ready = lines.some((item) => item.canBreak);
  // 已可破境时不再把另一条线的阻碍当顶层阻碍；未可破境时列出真正卡住资格的那条线的 blocked。
  const blockedFinal: BreakBlock[] = ready
    ? []
    : blockedLines.flatMap((item) =>
        item.gate.map((row) => ({
          ...row,
          id: lines.length > 1 ? `${item.line}:${row.id}` : row.id,
        })),
      );
  const missing: string[] = [];
  for (const row of blockedFinal) if (!missing.includes(row.short)) missing.push(row.short);
  let text = '';
  if (ready) text = '可破境';
  else if (resourceFull && missing.length) text = `尚缺：${missing.join('、')}`;
  return {
    known: true,
    line,
    ready,
    resourceFull,
    atEnd,
    blocked: blockedFinal,
    lines,
    missing,
    text,
    hint: '',
  };
}

export interface CultivateLineProgress {
  line: 'xian' | 'shen';
  lineLabel: string;
  label: string;
  current: number;
  need: number;
  /** 0..1（CSS 用百分比）。 */
  ratio: number;
  full: boolean;
  atEnd: boolean;
  text: string;
}

export interface CultivateProgressView {
  known: boolean;
  realmName: string;
  lines: CultivateLineProgress[];
  primary: CultivateLineProgress | null;
  breakStatus: BreakStatusView;
  /** 资源已满（门槛达且未到尽头）。 */
  resourceFull: boolean;
  /** 可破境（资源满 + gate 过 + 未到尽头）。 */
  breakReady: boolean;
  /** 与 CultivateCard 旧 props 兼容的进度口径。 */
  breakNeed: number;
  xiuweiNow: number;
  xiuweiRatio: number;
  breakGap: string;
  /** GoalBar 用：`闭关 0/300` / `守庙 0/800` / `双修 修为 a/A · 香火 b/B`。 */
  goalProgressText: string;
  /** 修行卡头：`修为 120 / 300`（双修两行以 · 分隔）。 */
  progressText: string;
  statusText: string;
  statusHint: string;
}

/** 修行进度（只读）：纯神按香火 / 柱位门槛，双修两条真实资源并列，仙道按修为。 */
export function cultivateProgressOf(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): CultivateProgressView {
  const c = cultivateOf(state);
  const xianTables = hasTable(content, 'XIAN_REALMS');
  const shenTables = hasTable(content, 'PILLARS', 'POSITIONS');
  const breakStatus = breakStatusOf(state, content);
  const lines: CultivateLineProgress[] = [];
  let realmName = '凡人';
  if (c) {
    const xianLine = hasXianLine(c);
    const shenLine = hasShenLine(c);
    if (xianLine && xianTables) {
      const ctx = readCtx(state, content);
      let lineName = '仙道';
      let need = 0;
      let stages: string[] = [];
      try {
        const realm = xrealm(ctx, c);
        lineName = realm.name;
        stages = Array.isArray(realm.stages) ? realm.stages : [];
        need = Math.max(0, num(realm.need));
      } catch {
        need = 0;
      }
      const current = num(c.xiuwei);
      const atEnd = c.xRealm >= 4;
      const full = atEnd || (need > 0 && current >= need);
      const ratio = atEnd ? 1 : need > 0 ? Math.max(0, Math.min(1, current / need)) : 0;
      lines.push({
        line: 'xian',
        lineLabel: lineName,
        label: '修为',
        current,
        need,
        ratio,
        full,
        atEnd,
        text: atEnd ? '已至此境之巅' : `修为 ${round(current)} / ${need > 0 ? round(need) : '—'}`,
      });
      const stage = stages[c.xStage] ?? '';
      realmName = lineName + (stage ? `·${stage}` : '');
    }
    if (shenLine && shenTables) {
      const ctx = readCtx(state, content);
      let lineName = '神道';
      let need = 0;
      let posName = '';
      let pillarCount = 1;
      try {
        const p = pillarOf(ctx, c);
        lineName = p.name;
        need = Math.max(0, num(p.need));
        pillarCount = Array.isArray(content.PILLARS) ? content.PILLARS.length : 1;
        const positions = Array.isArray(content.POSITIONS) ? content.POSITIONS : [];
        posName = String(positions[c.pos] ?? '');
      } catch {
        need = 0;
      }
      const current = num(c.xianghuo);
      const atEnd = c.pillar >= pillarCount - 1;
      const full = atEnd || (need > 0 && current >= need);
      const ratio = atEnd ? 1 : need > 0 ? Math.max(0, Math.min(1, current / need)) : 0;
      lines.push({
        line: 'shen',
        lineLabel: lineName,
        label: '香火',
        current,
        need,
        ratio,
        full,
        atEnd,
        // 神道坐满的上限（maxXianghuo）与破境门槛（柱位 need）不同：这里门槛口径与 breakReady 一致。
        text: atEnd ? '已至此境之巅' : `香火 ${round(current)} / ${need > 0 ? round(need) : '—'}`,
      });
      if (!xianLine || !lines.some((item) => item.line === 'xian')) {
        realmName = lineName + (posName ? `·${posName}` : '');
      }
    }
  }

  const primary = lines.find((item) => item.line === 'xian') ?? lines[0] ?? null;
  const resourceFull = lines.some((item) => item.full && !item.atEnd);
  const breakReady = breakStatus.ready;

  let goalProgressText = '闭关 0/—';
  if (lines.length) {
    const xian = lines.find((item) => item.line === 'xian');
    const shen = lines.find((item) => item.line === 'shen');
    if (xian && shen) {
      const parts: string[] = [];
      if (!xian.atEnd)
        parts.push(`修为 ${round(xian.current)}/${xian.need > 0 ? round(xian.need) : '—'}`);
      if (!shen.atEnd)
        parts.push(`香火 ${round(shen.current)}/${shen.need > 0 ? round(shen.need) : '—'}`);
      goalProgressText = parts.length ? `双修 ${parts.join(' · ')}` : '已至此境之巅';
    } else if (shen) {
      goalProgressText = `守庙 ${round(shen.current)}/${shen.need > 0 ? round(shen.need) : '—'}`;
    } else if (xian) {
      goalProgressText = `闭关 ${round(xian.current)}/${xian.need > 0 ? round(xian.need) : '—'}`;
    }
  }

  let progressText = '';
  let statusText = '';
  let statusHint = '';
  const allEnd = lines.length > 0 && lines.every((item) => item.atEnd);
  if (allEnd) {
    progressText = '已至尽头';
    statusText = '已至此境之巅';
  } else if (breakReady) {
    progressText = lines
      .filter((item) => !item.atEnd)
      .map((item) => item.text)
      .join(' · ');
    statusText = '破境可就';
    statusHint = '资格已足，择地备丹，冲击下一境。';
  } else if (resourceFull) {
    progressText = lines
      .filter((item) => !item.atEnd)
      .map((item) => item.text)
      .join(' · ');
    statusText = breakStatus.text || '破境条件未足';
    statusHint = breakStatus.blocked.map((row) => `${row.label}：${row.hint}`).join('；');
  } else {
    progressText = lines
      .filter((item) => !item.atEnd)
      .map((item) => item.text)
      .join(' · ');
    statusText =
      lines
        .filter((item) => !item.atEnd)
        .map(
          (item) =>
            `距破境 ${Math.max(0, Math.ceil(item.need - item.current)).toLocaleString('zh-CN')}`,
        )
        .join(' · ') || '已至此境之巅';
  }

  return {
    known: lines.length > 0,
    realmName,
    lines,
    primary,
    breakStatus,
    resourceFull,
    breakReady,
    breakNeed: primary?.need ?? 0,
    xiuweiNow: primary?.current ?? 0,
    xiuweiRatio: primary?.ratio ?? 0,
    breakGap: primary
      ? Math.max(0, Math.ceil(primary.need - primary.current)).toLocaleString('zh-CN')
      : '—',
    goalProgressText,
    progressText,
    statusText,
    statusHint,
  };
}

/* ------------------------------------------------------------------ */
/* 修行时长与到达时间（B8）                                             */
/* ------------------------------------------------------------------ */

const XUN_NAMES = ['上旬', '中旬', '下旬'];

export interface Period {
  year: number;
  month: number;
  xun: number;
}

export function periodOf(state: GameState): Period {
  const meta = state.meta;
  return {
    year: Math.trunc(num((meta as unknown as Record<string, unknown>).year)),
    month: Math.max(1, Math.trunc(num((meta as unknown as Record<string, unknown>).month, 1))),
    xun: Math.max(
      0,
      Math.min(2, Math.trunc(num((meta as unknown as Record<string, unknown>).xun))),
    ),
  };
}

/** 把 (year,month,xun) 前进 n 旬；月份按 12 进年，旬按 3 进月（与 advanceCultivationTime 同口径）。 */
export function advancePeriod(p: Period, xunCount: number): Period {
  const total = (p.year * 12 + (p.month - 1)) * 3 + p.xun + Math.trunc(xunCount);
  const year = Math.floor(total / 36);
  const rest = ((total % 36) + 36) % 36;
  const month = Math.floor(rest / 3) + 1;
  const xun = rest % 3;
  return { year, month, xun };
}

export function formatPeriod(p: Period): string {
  return `第${p.year}年 ${p.month}月${XUN_NAMES[p.xun] ?? '上旬'}`;
}

export interface CultivateTimingOption {
  id: 'xun' | 'month' | 'full' | 'meditate';
  label: string;
  hint: string;
  /** 到达时间（按真实命令口径推算）。 */
  arrival: string;
  command: string;
  args?: Record<string, unknown>;
  enabled: boolean;
  disabledReason?: string;
}

export interface CultivateTimingView {
  period: string;
  options: CultivateTimingOption[];
  urgent: { id: string; label: string; hint: string } | null;
  blockLong: boolean;
  /** 长期打坐/闭关的真实自动停点说明（与 cmdCultivateTo / cmdMeditate 同源）。 */
  stopNote: string;
}

interface MatterDeadline {
  id: string;
  label: string;
  hint: string;
  left: number;
  exp: number;
  /** 最后一个仍然安全的结算回合：timed 在 turn > exp 才过期；秘境窗口在 turn >= exp 即关闭。 */
  lastTurn: number;
}

/**
 * 最近的有期限事项（dungeonWindow、timed 与已接供药订单，不改任何时限）。
 * 即使尚余多回合也要返回，供「长行动到达时间是否越期」逐项核对。
 */
function nearestMatterOf(state: GameState): MatterDeadline | null {
  const turn = state.meta.turn;
  const candidates: MatterDeadline[] = [];
  const windows = rec(rec(state.domains.encounter).dungeonWindow);
  for (const [id, raw] of Object.entries(windows)) {
    const exp = num(raw);
    if (exp > turn) {
      const left = exp - turn;
      candidates.push({
        id: `dungeon:${id}`,
        label: '秘境开启中',
        hint: left <= 1 ? '本回合结束后可能关闭' : `尚余 ${left} 回合`,
        left,
        exp,
        lastTurn: exp - 1,
      });
    }
  }
  const timed = rec(rec(state.domains.event).timed);
  if (timed.id) {
    const exp = num(timed.exp, turn);
    if (turn <= exp) {
      const left = exp - turn;
      candidates.push({
        id: `timed:${String(timed.id)}`,
        label: String(timed.name ?? '时限机缘'),
        hint: left <= 0 ? '本回合结束后可能错过' : `尚余 ${left + 1} 回合`,
        left,
        exp,
        lastTurn: exp,
      });
    }
  }
  // C2：已接的供药订单按焦点层真实截止月纳入守卫（进入截止月即失效），
  // 让「坐至境满 / 长闭关 / 打坐到月末」不会静默错过交货期。
  const view = gameView(state);
  const order = activePlayerOrderSlot(view);
  if (order) {
    const year = num(view.year);
    const month = num(view.month);
    // 与 isPastDeadline 同口径：截止月的前一月是最后一个还能交货的月份。
    const safeMonths = Math.max(
      0,
      (order.deadlineYear - year) * 12 + (order.deadlineMonth - 1 - month),
    );
    const lastTurn = turn + safeMonths;
    candidates.push({
      id: `supply:${order.id}`,
      label: `供药委托 · ${order.title}`,
      hint:
        safeMonths <= 0
          ? `本月后「${order.title}」即失效，先交货`
          : safeMonths === 1
            ? `「${order.title}」下月后失效，先交货`
            : `「${order.title}」尚余 ${safeMonths} 个月可交货`,
      left: safeMonths,
      exp: lastTurn,
      lastTurn,
    });
  }
  candidates.sort((a, b) => a.lastTurn - b.lastTurn || a.exp - b.exp || a.id.localeCompare(b.id));
  return candidates[0] ?? null;
}

/**
 * 急事临近判定：最近的有期限事项尚余 ≤1 回合即视为急（UI 的「急事」提示仍只在这时出现）。
 * 真正是否允许某个时长选项，由 cultivateTimingOf 按到达回合逐项核对，避免静默越期。
 */
export function urgentMatterOf(
  state: GameState,
): { id: string; label: string; hint: string; left: number } | null {
  const nearest = nearestMatterOf(state);
  if (!nearest || nearest.left > 1) return null;
  return { id: nearest.id, label: nearest.label, hint: nearest.hint, left: nearest.left };
}

/**
 * 修行卡时长选项（只读），与现有真实命令一一对应：
 * - 静候一旬 → `advance-xun { n: 1 }`（只过一旬，不打坐）
 * - 打坐到月末 → `cultivate`（坐满本月余旬并走月度结算，到次月上旬）
 * - 坐至境满 → `cultivate-to`（逐月打坐，境满/遇事/弹窗即止）
 * - 长闭关 → `meditate { years }`（整年闭关，境满/寿元将尽/锚失稳提前出关）
 * 不伪造不存在的命令；按每项的真实到达/最多消耗回合核对最近期限，会越期的时长逐项禁用并明示原因。
 */
export function cultivateTimingOf(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
  opts: { years?: number } = {},
): CultivateTimingView {
  const p = periodOf(state);
  const years = Math.max(1, Math.min(100, Math.trunc(num(opts.years, 1)) || 1));
  const nextXun = advancePeriod(p, 1);
  // 打坐到月末：坐满本月余旬（3 - xun），总停在下月上旬；xun 为 0/1/2 时分别前进 3/2/1 旬。
  const nextMonth = advancePeriod(p, 3 - p.xun);
  // 长闭关先清空余旬为 0 再整月结算，因此从对齐上旬后整年推进，不是从当前旬整年推进。
  const afterYears = advancePeriod({ ...p, xun: 0 }, years * 36);
  const urgent = urgentMatterOf(state);
  const matter = nearestMatterOf(state);
  const turn = Math.trunc(num(state.meta.turn));
  // 静候一旬仅在跨月时让 turn+1；月度结算在 turn > exp 时判过期。
  const xunSafe = !matter || turn + Math.floor((p.xun + 1) / 3) <= matter.lastTurn;
  const monthSafe = !matter || turn + 1 <= matter.lastTurn;
  // 坐至境满没有「临近期限」停点，可能持续多月；有未了期限时不开放，避免途中静默错过。
  const fullSafe = !matter;
  // 长闭关最多结算 years*12 个月；只有整段不会越过 exp 才开放（更早因境满等出关只会更安全）。
  const meditateSafe = !matter || years * 12 <= matter.lastTurn - turn;
  const cultivateNow = cultivateOf(state);
  const shenOnly = !!cultivateNow && isShen(cultivateNow);
  const unit = shenOnly ? '香火' : '修为';
  const reach = state.meta.phase !== 'play';
  const phaseReason = reach ? '眼下不在行事之时' : undefined;
  let resourceFull = false;
  if (cultivateNow) {
    try {
      const ctx = readCtx(state, content);
      let lines = 0;
      let full = 0;
      if (hasXianLine(cultivateNow)) {
        lines += 1;
        const need = num(xrealm(ctx, cultivateNow).need);
        if (!need || cultivateNow.xiuwei >= need) full += 1;
      }
      if (hasShenLine(cultivateNow)) {
        lines += 1;
        if (cultivateNow.xianghuo >= maxXianghuo(ctx, cultivateNow)) full += 1;
      }
      resourceFull = lines > 0 && full === lines;
    } catch {
      resourceFull = false;
    }
  }
  const blockLong = !meditateSafe || resourceFull;
  const blockedBy = (what: string): string | undefined =>
    matter
      ? `${what}将越过「${matter.label}」的期限（${matter.hint}），先办急事或缩短时长。`
      : undefined;
  const options: CultivateTimingOption[] = [
    {
      id: 'xun',
      label: '静候一旬',
      hint: '只让时节流过一旬，不打坐行功。',
      arrival: `→ ${formatPeriod(nextXun)}`,
      command: 'advance-xun',
      args: { n: 1 },
      enabled: !reach && xunSafe,
      disabledReason: phaseReason ?? (xunSafe ? undefined : blockedBy('再静候一旬')),
    },
    {
      id: 'month',
      label: '打坐到月末',
      hint: '坐满本月余旬；收益入账后走月度结算。',
      arrival: `→ ${formatPeriod(nextMonth)}`,
      command: 'cultivate',
      enabled: !reach && monthSafe,
      disabledReason: phaseReason ?? (monthSafe ? undefined : blockedBy('打坐到月末')),
    },
    {
      id: 'full',
      label: '坐至境满',
      hint: '逐月打坐至本境满；遇事来敲门、外界生变即止。',
      arrival: `→ 不早于 ${formatPeriod(nextMonth)}，境满或遇事即止`,
      command: 'cultivate-to',
      enabled: !reach && fullSafe && !resourceFull,
      disabledReason:
        phaseReason ??
        (resourceFull
          ? `本境已${unit}满——该去破境，不是再坐`
          : fullSafe
            ? undefined
            : blockedBy('坐至境满')),
    },
    {
      id: 'meditate',
      label: '长闭关',
      hint: `按年闭关，逐月积累${unit}；境满、寿元将尽或锚失稳时提前出关。`,
      arrival: `→ 约 ${formatPeriod(afterYears)}（${years} 年；提前出关则更早）`,
      command: 'meditate',
      args: { years },
      enabled: !reach && meditateSafe && !resourceFull,
      disabledReason:
        phaseReason ??
        (resourceFull
          ? `本境已${unit}满——该去破境，不是再闭关`
          : meditateSafe
            ? undefined
            : blockedBy(`闭关 ${years} 年`)),
    },
  ];
  return {
    period: formatPeriod(p),
    options,
    urgent: urgent
      ? {
          id: urgent.id,
          label: urgent.label,
          hint: `${urgent.hint}——先办急事，再谈长坐。`,
        }
      : null,
    blockLong,
    stopNote: `坐至境满遇事即止；长闭关${unit}满、寿元将尽或锚失稳时自动出关。有期限在身时，只开放不会越期的时长。`,
  };
}

/* ------------------------------------------------------------------ */
/* 故事引导线投影                                                      */
/* ------------------------------------------------------------------ */

function costOf(
  state: GameState,
  row: EventChainRow | null,
  active: ActiveChainRecord | null,
  outcome: { kind: ChainOutcomeKind; deposit: number; depositNote?: string } | null,
): { cost: JourneyCostView; blockers: JourneyBlocker[] } {
  // toLegacyView 有回写，只读层不调用；灵石从 economy 域直读（与 core 命令同一真源）。
  const economy = rec(state.domains.economy);
  const balance = Math.max(0, num(economy.stones));
  const paid =
    active && row
      ? depositPaidOf(active, row)
      : outcome?.kind === 'chosen' || outcome?.kind === 'abandoned' || outcome?.kind === 'lost'
        ? Math.max(0, num(outcome.deposit))
        : 0;
  const step = active?.step ?? 1;
  const required = active
    ? step === 1 && row
      ? Math.max(0, chainStepCost(row, 1) - paid)
      : 0
    : outcome
      ? 0
      : row
        ? chainStepCost(row, 1)
        : 0;
  const shortfall = Math.max(0, required - balance);
  const note =
    outcome?.kind === 'declined'
      ? '这次不去不扣灵石，也不会激活这条线。'
      : depositNoteOf(row, paid, required);
  const affordable = shortfall <= 0;
  const blockers: JourneyBlocker[] = [];
  if (shortfall > 0) {
    blockers.push({
      id: 'stones',
      label: '灵石不足',
      text: `还差 ${shortfall} 灵石（本幕需垫 ${required}，手头 ${balance}）`,
      hint: row?.earnHint?.trim() || '可回行事页「外出」历练、打探攒灵石，或先练两手再来。',
    });
  }
  let text = '';
  if (outcome) {
    if (outcome.kind === 'declined') text = '未扣灵石';
    else if (outcome.kind === 'chosen') text = paid > 0 ? `已垫 ${paid} 灵石不退` : '本程未垫灵石';
    else text = paid > 0 ? `已垫 ${paid} 灵石不退` : '未扣灵石';
  } else if (required > 0) {
    text = `需垫 ${required} 灵石（手头 ${balance}）${
      shortfall > 0 ? `，还差 ${shortfall}` : `，垫后余 ${balance - required}`
    }${paid > 0 ? `；已垫 ${paid} 不退` : '；一经垫付，不退'}`;
  } else if (paid > 0) {
    text = `已垫 ${paid} 灵石，不退（手头 ${balance}）`;
  } else {
    text = `本幕不耗灵石（手头 ${balance}）`;
  }
  return {
    cost: {
      required,
      paid,
      shortfall,
      affordable,
      stones: balance,
      retained: paid > 0,
      note,
      text,
    },
    blockers,
  };
}

function buildActions(
  state: GameState,
  row: EventChainRow,
  active: ActiveChainRecord | null,
  offer: JourneyOffer | null,
  cost: JourneyCostView,
): JourneyAction[] {
  const playable = state.meta.phase === 'play';
  const practice: JourneyAction = {
    id: 'practice',
    testId: 'journey-practice',
    label: '先练两手',
    detail: '演武试炼不耗灵石、不推时间；练完仍回原幕。',
    tone: 'secondary',
    enabled: playable,
    disabledReason: playable ? undefined : '眼下不在行事之时',
    command: { name: 'start-combat', args: { origin: { kind: 'practice' } } },
    stonesDelta: 0,
  };
  void offer;
  if (!active) {
    if (!offer) return [];
    const step1 = row.steps[0];
    const start: JourneyAction = {
      id: 'start',
      testId: 'journey-start',
      label: step1?.action ?? '应下这一程',
      detail: `先激活这条线（不扣款）；下一幕「${step1?.action ?? '应下'}」才垫付 ${cost.required} 灵石。`,
      tone: 'primary',
      enabled: cost.affordable && playable,
      disabledReason: !playable
        ? '眼下不在行事之时'
        : cost.shortfall > 0
          ? `灵石不足，还差 ${cost.shortfall}（现 ${cost.stones}）`
          : undefined,
      command: { name: 'world-action', args: { name: 'do_chain', args: ['start', row.id] } },
      stonesDelta: 0,
    };
    const preview: JourneyAction = {
      id: 'preview',
      testId: 'journey-preview',
      label: '查看',
      detail: '只看这一程的来龙去脉与真实代价：不扣灵石、不激活、不落盘。',
      tone: 'quiet',
      enabled: true,
      client: 'preview',
      stonesDelta: 0,
    };
    const decline: JourneyAction = {
      id: 'decline',
      testId: 'journey-decline',
      label: '这次不去',
      detail: '零扣款、不激活；只是这一程不再邀你。',
      tone: 'quiet',
      enabled: playable,
      disabledReason: playable ? undefined : '眼下不在行事之时',
      command: { name: 'world-action', args: { name: 'do_chain', args: ['decline'] } },
      stonesDelta: 0,
    };
    return [start, preview, decline, practice];
  }

  const step = Math.max(1, Math.min(row.steps.length, active.step));
  const stepRow = row.steps[step - 1];
  const abandon: JourneyAction = {
    id: 'abandon',
    testId: 'journey-abandon',
    label: '暂且放下',
    detail: depositNoteOf(row, cost.paid, 0),
    tone: 'quiet',
    enabled: true,
    command: { name: 'world-action', args: { name: 'do_chain', args: ['abandon'] } },
    stonesDelta: 0,
    confirm: {
      label: '确认放弃',
      testId: 'chain-abandon-confirm',
      text: `${row.retreatText?.trim() || '放下这一程后，它就从当前线索里撤下。'}${
        cost.paid > 0 ? `已垫的 ${cost.paid} 灵石不退。` : ''
      }`,
    },
  };

  if (step === 1 || step === 2) {
    const advance: JourneyAction = {
      id: 'advance',
      testId: 'chain-advance',
      label: stepRow?.action ?? '继续',
      detail:
        step === 1
          ? `推进到第二幕，并垫付 ${cost.required} 灵石；${depositNoteOf(row, cost.paid, cost.required)}`
          : `推进到第三幕「${row.steps[2]?.title ?? ''}」；本幕不再扣灵石。`,
      tone: 'primary',
      enabled: playable && (step !== 1 || cost.affordable),
      disabledReason: !playable
        ? '眼下不在行事之时'
        : step === 1 && cost.shortfall > 0
          ? `灵石不足，还差 ${cost.shortfall}（现 ${cost.stones}）`
          : undefined,
      command: { name: 'world-action', args: { name: 'do_chain', args: ['advance'] } },
      stonesDelta: step === 1 ? cost.required : 0,
    };
    return [advance, practice, abandon];
  }
  if (step === 3) {
    const fight: JourneyAction = {
      id: 'fight',
      testId: 'chain-fight',
      label: stepRow?.action ?? '迎战',
      detail: `进入真实斗法；胜出才进第四幕，败北则断线，已垫 ${cost.paid} 灵石不退。`,
      tone: 'primary',
      enabled: playable,
      disabledReason: playable ? undefined : '眼下不在行事之时',
      command: { name: 'world-action', args: { name: 'do_chain', args: ['fight'] } },
      stonesDelta: 0,
    };
    return [fight, practice, abandon];
  }
  const choices: JourneyAction[] = (stepRow?.choices ?? []).map((choice) => ({
    id: `choose:${choice.id}`,
    testId: `chain-choice-${choice.id}`,
    label: choice.label,
    detail: choice.hint ?? '',
    tone: 'primary' as const,
    enabled: playable,
    disabledReason: playable ? undefined : '眼下不在行事之时',
    command: {
      name: 'world-action',
      args: { name: 'do_chain', args: ['choose', choice.id] },
    },
    stonesDelta: num(choice.stones),
  }));
  return [...choices, abandon];
}

function resultViewOf(record: ChainResultRecord): JourneyResultView {
  const gross = record.gross ?? emptyAmounts();
  const net = record.net ?? emptyAmounts();
  const deposit = Math.max(0, num(record.deposit));
  const retained = !!record.depositRetained && deposit > 0;
  const summary =
    record.kind === 'declined'
      ? '未扣灵石'
      : retained
        ? `已垫 ${deposit} 灵石不退`
        : '本程未垫灵石';
  return {
    seq: num(record.seq),
    id: String(record.id ?? ''),
    title: String(record.title ?? ''),
    kind: record.kind,
    kindLabel: KIND_LABELS[record.kind] ?? '结果已定',
    headline: `${String(record.title ?? '')} · ${KIND_LABELS[record.kind] ?? '结果已定'}`,
    choiceId: record.choiceId,
    choiceLabel: record.choiceLabel,
    text: String(record.text ?? '').trim(),
    note: String(record.note ?? '').trim(),
    deposit: {
      paid: deposit,
      retained,
      note: String(record.depositNote ?? '').trim(),
      summary,
    },
    grossDeltas: chainAmountDeltas(gross, true),
    netDeltas: chainAmountDeltas(net, true),
    gross,
    net,
    turn: num(record.turn),
    year: num(record.year),
    month: num(record.month),
    followUps: [],
  };
}

/**
 * 故事引导线只读投影。`opts.resultDismissedSeq` 只影响 `stage`（客户端已确认阅毕后回到邀约/行事），
 * 不改任何状态。产出字段：当前卷/当前幕/目标/未满足阻碍/合法动作/真实代价/退路/风险/回响。
 */
export function journeyView(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
  opts: JourneyViewOptions = {},
): JourneyView {
  if (!isStoryRulesV2(state)) return idleJourneyView();
  // flags 真源在 state.meta.flags（event-chain.ts 经 core 路由写入）；不读旧 legacy 域，不迁移不改写。
  const flags = rec(rec(state.domains.meta).flags);
  const view: Record<string, unknown> = { flags };
  const current = currentChainOf(view, content);
  const active = activeChainOf(view);
  const resultRecord = chainResultOf(view);
  const result = resultRecord ? resultViewOf(resultRecord) : null;
  if (result) {
    // 只展示本次选择产生、且按 storyFollowUps 判定仍有效的承诺；不编造、不挂过期项。
    result.followUps = storyFollowUps(state, content).filter(
      (item) =>
        item.chapterId === result.id && (!result.choiceId || item.choiceId === result.choiceId),
    );
  }
  const dismissed = result !== null && opts.resultDismissedSeq === result.seq;

  const row = current?.row ?? null;
  const activeRow = active ? chainRowById(content, active.id) : null;

  // 已确认结果优先于「新邀约」出现在首屏（保留可见，直到玩家点继续）；进行中的链优先于旧结果。
  const resultStage = !active && result !== null && !dismissed;

  // ----- offer -----
  let offer: JourneyOffer | null = null;
  if (!active && current && current.offer && current.row && !current.done) {
    const r = current.row;
    const { cost, blockers } = costOf(state, r, null, null);
    offer = {
      id: r.id,
      title: r.title,
      volume: volumeOf(r),
      teaserTitle: r.teaserTitle?.trim() || r.title,
      teaserText: r.teaserText?.trim() || r.intro,
      intro: r.intro,
      steps: r.steps.map((s, i) => ({
        step: i + 1,
        title: s.title,
        text: s.text,
        action: s.action,
      })),
      cost,
      blockers,
      eligible: cost.affordable,
      retreatText: r.retreatText?.trim() || '接不接由你：看看详情不扣灵石，也可以这次不去。',
      earnHint: r.earnHint?.trim() || '',
    };
  }

  // ----- active -----
  let activeStep: JourneyActiveStep | null = null;
  let activeRowForCost: EventChainRow | null = null;
  if (active && activeRow) {
    activeRowForCost = activeRow;
    const step = Math.max(1, Math.min(activeRow.steps.length, active.step));
    const stepRow: ChainStep | undefined = activeRow.steps[step - 1];
    const stepName = CHAIN_ACT_NAMES[step - 1] ?? String(step);
    if (stepRow) {
      const foeBase = activeRow.steps[2]?.foe;
      let realm = 0;
      try {
        realm = Math.max(0, num(rec(state.domains.cultivate).xRealm));
      } catch {
        realm = 0;
      }
      activeStep = {
        id: activeRow.id,
        title: activeRow.title,
        step,
        stepsTotal: activeRow.steps.length,
        stepName,
        progressText: `第 ${step} / ${activeRow.steps.length} 幕`,
        stepLabel: `第${stepName}幕 · ${stepRow.title}`,
        body: stepRow.text,
        action: stepRow.action,
        hint: stepRow.hint?.trim() || '',
        objective:
          step === 4 && (stepRow.choices?.length ?? 0) > 0
            ? `作出抉择：${stepRow.choices!.map((c) => c.label).join(' / ')}`
            : `${stepRow.action}${stepRow.title ? `（${stepRow.title}）` : ''}`,
        deposit: activeRow ? depositPaidOf(active, activeRow) : 0,
        battleStarted: active.battleStarted === true,
        fleeText:
          step === 3 && active.battleStarted === true ? activeRow.fleeText?.trim() || '' : '',
        choices: step === 4 ? (stepRow.choices ?? []) : [],
        foe: step === 3 && foeBase ? scaleChainFoe(foeBase, realm) : null,
        startedAt: num(active.startedAt),
      };
    }
  }

  let cost: JourneyCostView;
  let blockers: JourneyBlocker[];
  if (active && activeRowForCost) {
    const built = costOf(state, activeRowForCost, active, null);
    cost = built.cost;
    blockers = built.blockers;
  } else if (offer) {
    cost = offer.cost;
    blockers = offer.blockers;
  } else if (result && !active) {
    const r = chainRowById(content, result.id);
    const built = costOf(state, r, null, {
      kind: result.kind,
      deposit: result.deposit.paid,
      depositNote: result.deposit.note,
    });
    cost = built.cost;
    blockers = built.blockers;
  } else {
    const built = costOf(state, row, null, null);
    cost = built.cost;
    blockers = built.blockers;
  }

  // ----- legacy done（旧档只有 eventChainDone，没有 result） -----
  let legacyDone: JourneyLegacyDone | null = null;
  if (!active && !result) {
    const done = Array.isArray(flags.eventChainDone) ? flags.eventChainDone.map(String) : [];
    if (done.length) {
      const doneRows =
        content.EVENT_CHAINS && Array.isArray(content.EVENT_CHAINS)
          ? (content.EVENT_CHAINS as EventChainRow[])
          : [];
      const last = [...done].reverse().find((id) => doneRows.some((r) => r.id === id));
      const doneRow = last ? doneRows.find((r) => r.id === last) : undefined;
      if (doneRow) {
        legacyDone = {
          id: doneRow.id,
          title: doneRow.title,
          volume: volumeOf(doneRow),
          label: '已了 · 走到了头',
          text: doneRow.doneText?.trim() || '',
        };
      }
    }
  }

  // ----- stage -----
  let stage: JourneyStage = 'idle';
  if (active && activeStep) stage = 'active';
  else if (resultStage) stage = 'result';
  else if (offer) stage = 'offer';
  else if (legacyDone) stage = 'legacy-done';

  // ----- manual（显式重开：不自动邀约，只在玩家亲手点「重新接起」时激活） -----
  const manual: JourneyManualOffer[] = [];
  const allRows = Array.isArray(content.EVENT_CHAINS)
    ? (content.EVENT_CHAINS as EventChainRow[])
    : [];
  {
    const done = Array.isArray(flags.eventChainDone) ? flags.eventChainDone.map(String) : [];
    for (const r of allRows) {
      if (done.includes(r.id)) continue;
      if (active && active.id === r.id) continue;
      if (stage === 'offer' && offer?.id === r.id) continue;
      if (stage === 'result' && result?.id === r.id) continue;
      const built = costOf(state, r, null, null);
      manual.push({
        id: r.id,
        title: r.title,
        volume: volumeOf(r),
        label: r.steps[0]?.action ?? '应下这一程',
        testId: `journey-manual-start-${r.id}`,
        costText: built.cost.text,
        shortfall: built.cost.shortfall,
        eligible: built.cost.affordable && state.meta.phase === 'play',
        stonesDelta: 0,
      });
    }
  }

  // ----- actions -----
  let actions: JourneyAction[] = [];
  if (stage === 'active' && active && activeRow) {
    actions = buildActions(state, activeRow, active, null, cost);
  } else if (stage === 'offer' && offer) {
    const r = chainRowById(content, offer.id);
    if (r) actions = buildActions(state, r, null, offer, cost);
  } else if (stage === 'result' || stage === 'legacy-done') {
    actions = [
      {
        id: 'continue',
        testId: 'journey-continue',
        label: '继续行事',
        detail: '收下这段回响，回到行事页。',
        tone: 'primary',
        enabled: true,
        client: 'continue',
        stonesDelta: 0,
      },
    ];
  }

  // ----- retreat -----
  const paidNow = cost.paid;
  const retreat: JourneyRetreat = {
    text:
      (activeRowForCost ?? row)?.retreatText?.trim() ||
      (paidNow > 0 ? '可暂且放下；已垫的灵石不退。' : '可暂且放下，不耗灵石。'),
    depositNote: depositNoteOf(activeRowForCost ?? row, paidNow, cost.required),
    paid: paidNow,
    retained: paidNow > 0,
  };

  // ----- risk（第三幕） -----
  let risk: JourneyRisk | null = null;
  if (activeStep && activeStep.step === 3 && activeRowForCost) {
    const base = activeRowForCost.steps[2]?.foe;
    const foe = activeStep.foe ?? (base ? scaleChainFoe(base, 0) : null);
    if (foe) {
      risk = {
        foe,
        hint: activeRowForCost.steps[2]?.hint?.trim() || '',
        winText: activeRowForCost.winText?.trim() || '',
        loseText: activeRowForCost.loseText?.trim() || '',
        fleeText: activeRowForCost.fleeText?.trim() || '',
      };
    }
  }

  const title = activeRowForCost?.title || offer?.title || result?.title || row?.title || '';
  const volume = activeRowForCost
    ? volumeOf(activeRowForCost)
    : offer
      ? offer.volume
      : row
        ? volumeOf(row)
        : '';

  return {
    stage,
    hasStory: stage !== 'idle',
    volume,
    rowId: activeRowForCost?.id || offer?.id || result?.id || row?.id || '',
    title,
    active: activeStep,
    offer,
    result,
    legacyDone,
    manual,
    actions,
    blockers,
    cost,
    retreat,
    risk,
  };
}
