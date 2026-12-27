/**
 * 斗法策略与只读视图（大改版 B3/B4/B6）。
 *
 * 这里只做三件事：
 * 1. 把真实战斗状态「隔离开」后，复用内核同一套 `ensureCombatClock` / `generateCombatActions`
 *    生成动作清单——查询绝不写真实存档、绝不消费随机；
 * 2. 把公开可观测的信息整理成 UI 能直接读的时钟 / 意图 / 守势 / 合法动作 / 预览；
 * 3. 提供两套纯函数策略「稳守」「抢攻」，只从合法动作里选，返回带理由的决策。
 *
 * 本文件不新增任何战斗规则、不改数值与随机次序：所有合法性、费用、耗时都来自内核。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import { makeRng } from '../engine/rng.ts';
import type { GameState } from '../state/types.ts';
import type { CombatState, EffectState } from '../state/combat.ts';
import { gameView } from '../state/view.ts';
import { arr, n, rec } from './base.ts';
import { combatTiming, ensureCombatClock } from './combat-clock.ts';
import { generateCombatActions, type CombatActionInstance } from './combat-actions.ts';
import { effectIsActive, effectsOf, hasEffect } from './combat-effect-state.ts';

export type CombatPolicyId = 'steady' | 'rush';

export interface CombatPolicyDef {
  id: CombatPolicyId;
  name: string;
  tagline: string;
  boundaries: string[];
  reserveMp: number;
  stopHpPct: number;
  lowHpDefensive: number;
}

export const COMBAT_POLICIES: Record<CombatPolicyId, CombatPolicyDef> = {
  steady: {
    id: 'steady',
    name: '稳守',
    tagline: '灵力留 20 · 不用丹符 · 气血降至 35% 时停',
    boundaries: [
      '灵力保留至少 20',
      '不用丹药、符箓、神通、权柄与大招',
      '不逃、不议和、不动用灵兽或本命',
      '气血低于 35% 停手交还',
    ],
    reserveMp: 20,
    stopHpPct: 0.35,
    lowHpDefensive: 0.6,
  },
  rush: {
    id: 'rush',
    name: '抢攻',
    tagline: '优先高收益安全招 · 不用丹符 · 气血降至 20% 时停',
    boundaries: [
      '只出合法且能赶在敌方行动前落点的招',
      '不用丹药、符箓、神通、权柄与大招',
      '不逃、不议和、不动用灵兽或本命',
      '气血低于 20%，或重击将至而气血不足四成时停手',
    ],
    reserveMp: 0,
    stopHpPct: 0.2,
    lowHpDefensive: 0.4,
  },
};

export interface CombatPolicyOpts {
  /** 不传 = 手动模式（只返回合法动作，不替玩家选招）。 */
  policy?: CombatPolicyId | null;
}

export interface CombatPolicyActionView {
  id: string;
  source: string;
  label: string;
  sub: string;
  arg: unknown;
  /** 内核当前是否受理（ready === true，含距离/窗口/冷却）。 */
  legal: boolean;
  /** 内核不可用原因（合法时为 null）。 */
  reason: string | null;
  /** 是否在所选策略边界内。 */
  policyAllowed: boolean;
  /** 策略边界拒绝原因。 */
  policyReason: string | null;
  /** legal && policyAllowed。 */
  allowed: boolean;
  ticks: number;
  recovery: number;
  endsAt: number;
  nextInputAt: number;
  mpCost: number;
  mpAfter: number;
  riskyHp: boolean;
  damageLike: boolean;
  usesLeft: number | null;
}

export interface CombatIntentView {
  id: string;
  srcId: string;
  at: number;
  in: number;
  type: string;
  kind: 'charge' | 'release' | 'attack' | 'other';
  kindLabel: string;
  name: string;
  tell: string;
  target: 'me' | 'self' | 'position';
  targetLabel: string;
  interruptible: boolean;
  damaging: boolean;
  heavy: boolean;
  mul: number;
  hits: number;
}

export interface CombatHitPreview {
  at: number;
  in: number;
  name: string;
  kindLabel: string;
  heavy: boolean;
  interruptible: boolean;
  targetLabel: string;
  /** 有把握才展示：不预告随机伤害数值。 */
  damageText: string;
}

export interface CombatGuardView {
  active: boolean;
  reduction: number;
  expiresAt: number | null;
  label: string;
  note: string;
}

export type CombatPace =
  'inactive' | 'recovery' | 'enemy' | 'holding' | 'steady' | 'ready' | 'settle';

export type CombatPolicyDecision =
  | {
      kind: 'action';
      actionId: string;
      sub: string;
      arg: unknown;
      label: string;
      reason: string;
      endsAt: number;
      nextInputAt: number;
      mpCost: number;
      riskyHp: boolean;
    }
  | { kind: 'wait'; waitKind: 'recovery' | 'enemy'; reason: string; untilAt: number | null }
  | {
      kind: 'stop';
      code: 'inactive' | 'ended' | 'hp-low' | 'threat' | 'no-action' | 'settle';
      reason: string;
    }
  | { kind: 'manual'; reason: string };

export interface CombatKeyMoment {
  kind: 'heavy' | 'interrupt' | 'cost' | 'phase';
  reason: string;
  actionId?: string;
}

export interface CombatPolicyView {
  active: boolean;
  ended: boolean;
  originKind: string;
  practice: boolean;
  chainStep: number;
  bossPhase2: boolean;
  foeName: string;
  policy: CombatPolicyDef | null;
  phase: 'player' | 'cast' | 'enemy' | 'settle' | 'none';
  clock: number;
  playerNextAt: number;
  foeNextAt: number | null;
  canAct: boolean;
  hp: { cur: number; max: number; pct: number };
  mp: { cur: number; max: number; pct: number };
  foeHp: { cur: number; max: number; pct: number };
  pace: CombatPace;
  paceLabel: string;
  paceDetail: string;
  wait: {
    active: boolean;
    auto: boolean;
    label: string;
    reason: string;
    untilAt: number | null;
  };
  guard: CombatGuardView;
  intents: CombatIntentView[];
  currentIntent: CombatIntentView | null;
  nextHit: CombatHitPreview | null;
  actions: CombatPolicyActionView[];
  legalActionIds: string[];
  allowedActionIds: string[];
  decision: CombatPolicyDecision;
  keyMoments: CombatKeyMoment[];
  turnKey: string;
  warnings: string[];
}

/** 不造成伤害的敌方意图：结算时只做自身准备，但仍会清掉我方守势。 */
const HARMLESS_INTENTS = new Set(['gather', 'guard', 'counter', 'flee', 'charge', 'move']);
const INTENT_KIND_LABELS: Record<string, string> = {
  charge: '蓄势',
  burst: '释放',
  attack: '攻势',
  gather: '聚气',
  guard: '护体',
  counter: '反击',
  flee: '欲遁',
  move: '换位',
};

function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function sandboxCtx(state: GameState, content: Readonly<Record<string, unknown>>): CmdCtx {
  return {
    s: state,
    c: content,
    // 只读查询专用零进位随机源：即便被调用也不会触碰真实存档的随机游标。
    rng: makeRng(0),
    emit: () => undefined,
    now: () => 0,
  };
}

function intentKind(type: string, heavy: boolean): CombatIntentView['kind'] {
  if (type === 'charge') return 'charge';
  if (type === 'burst') return 'release';
  if (type === 'attack' && heavy) return 'attack';
  return 'other';
}

function intentView(raw: Record<string, unknown>, clock: number): CombatIntentView {
  const type = String(raw.type ?? 'attack');
  const mul = n(raw.mul, 1);
  const hits = n(raw.hits, 1);
  const damaging = !HARMLESS_INTENTS.has(type);
  const heavy = type === 'burst' || mul >= 1.2 || hits >= 2;
  const kind = intentKind(type, heavy);
  const kindLabel = heavy && type === 'attack' ? '重击' : (INTENT_KIND_LABELS[type] ?? '意图');
  const target: CombatIntentView['target'] = damaging
    ? 'me'
    : type === 'move'
      ? 'position'
      : 'self';
  return {
    id: String(raw.id ?? ''),
    srcId: String(raw.srcId ?? ''),
    at: n(raw.at),
    in: n(raw.at) - clock,
    type,
    kind,
    kindLabel,
    name: String(raw.name ?? INTENT_KIND_LABELS[type] ?? '敌方意图'),
    tell: String(raw.tell ?? ''),
    target,
    targetLabel: target === 'me' ? '我方' : target === 'position' ? '身位' : '自身',
    interruptible: raw.interruptible === true,
    damaging,
    heavy,
    mul,
    hits,
  };
}

function lowestEffect(c: CombatState, side: 'me' | 'foe', type: string): EffectState | undefined {
  return effectsOf(c, side).find((item) => item.type === type && effectIsActive(item, c));
}

function hpCostArtifactName(state: GameState, content: Readonly<Record<string, unknown>>): string {
  const equipped = rec(gameView(state).equipped);
  const ext = Array.isArray(content.ARTIFACT_EXT)
    ? (content.ARTIFACT_EXT as Record<string, unknown>[])
    : [];
  for (const id of Object.values(equipped)) {
    const row = ext.find((item) => rec(item).id === id);
    if (row && n(rec(row.bonus).hpCost) > 0) return String(row.name ?? '法器');
  }
  return '';
}

function skillMul(content: Readonly<Record<string, unknown>>, name: string): number | null {
  const rows = Array.isArray(content.SKILLS) ? (content.SKILLS as Record<string, unknown>[]) : [];
  const row = rows.find((item) => rec(item).name === name);
  const mul = n(rec(row).mul, 0);
  return mul > 0 ? mul : null;
}

/** 策略边界：先按来源/子类给出是否允许，再检查灵力保留与限次。 */
function policyBoundary(
  action: CombatActionInstance,
  def: CombatPolicyDef,
  ctx: {
    mpCur: number;
    mpMax: number;
    mpCost: number;
    counterOnFoe: boolean;
    observedOnMe: boolean;
    riskyHp: boolean;
  },
): { allowed: boolean; reason: string | null } {
  const deny = (reason: string) => ({ allowed: false, reason });
  const sub = action.sub;
  const source = action.source;
  if (source === 'pill') return deny('策略边界：不用丹药');
  if (source === 'talisman') return deny('策略边界：不用符箓');
  if (source === 'shentong') return deny('策略边界：不耗神通');
  if (source === 'authority') return deny('策略边界：不动用权柄');
  if (source === 'favor') return deny('策略边界：不动用人情');
  if (source === 'shi') return deny('策略边界：不动用神势');
  if (source === 'beast') return deny('策略边界：不代灵兽出手');
  if (source === 'natal') return deny('策略边界：不动用本命神通');
  if (source === 'dao') return deny('策略边界：不动用道法');
  if (source === 'base') {
    if (sub === 'talk') return deny('策略边界：不议和');
    if (sub === 'flee') return deny('策略边界：不逃');
    if (sub === 'exit-practice') return deny('策略边界：不主动退出演武');
    if (
      sub !== 'attack' &&
      sub !== 'defend' &&
      sub !== 'rest' &&
      sub !== 'observe' &&
      sub !== 'move'
    ) {
      return deny(`策略边界：不用「${action.label}」`);
    }
  }
  if (source === 'skill') {
    if (sub === 'swap_skill') return deny('策略边界：不换招');
    if (typeof action.usesLeft === 'number') return deny('策略边界：不耗限次招式');
  }
  if (source !== 'base' && source !== 'skill') return deny(`策略边界：不用「${action.label}」`);
  if (sub === 'attack' && ctx.counterOnFoe) return deny('敌方反击架势：普攻会被反制');
  if (sub === 'attack' && ctx.riskyHp) return deny('法器反噬：此击会额外损耗气血');
  if (source === 'skill' && ctx.riskyHp) return deny('法器反噬：此法会额外损耗气血');
  if (ctx.mpCost > 0 && ctx.mpCur - ctx.mpCost < def.reserveMp) {
    return deny(
      `留灵边界：用后剩 ${Math.max(0, ctx.mpCur - ctx.mpCost)} 灵力，需保留 ${def.reserveMp}`,
    );
  }
  if (sub === 'rest' && ctx.mpCur >= ctx.mpMax) {
    return deny('灵力已满，调息无益');
  }
  if (sub === 'observe' && ctx.observedOnMe) return deny('已观察过，再看无益');
  if (sub === 'move') {
    if (action.arg !== 'far') return deny('策略边界：只拉远身位，不主动贴近');
    if (ctx.mpCur >= ctx.mpMax) return deny('灵力已满，无需再拉远回灵');
  }
  return { allowed: true, reason: null };
}

/**
 * 只读战斗策略视图。
 *
 * @param state   真实存档（不会被修改）
 * @param content 内容表（只读）
 * @param opts    policy 为空 = 手动模式，只返回合法性，不代选
 */
export function combatPolicyView(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
  opts: CombatPolicyOpts = {},
): CombatPolicyView {
  const def = opts.policy ? (COMBAT_POLICIES[opts.policy] ?? null) : null;
  const phaseAll = String(state.meta.phase ?? '');
  const rawDomain = state.domains?.combat;
  const rawCombat =
    rawDomain && typeof rawDomain === 'object' && !Array.isArray(rawDomain)
      ? (rec(rawDomain).combat as CombatState | undefined)
      : undefined;
  const active = phaseAll === 'combat' && !!rawCombat && typeof rawCombat === 'object';

  if (!active || !rawCombat) {
    return {
      active: false,
      ended: phaseAll !== 'combat' && !!state.meta?.started,
      originKind: '',
      practice: false,
      chainStep: 0,
      bossPhase2: false,
      foeName: '',
      policy: def,
      phase: 'none',
      clock: 0,
      playerNextAt: 0,
      foeNextAt: null,
      canAct: false,
      hp: { cur: 0, max: 0, pct: 0 },
      mp: { cur: 0, max: 0, pct: 0 },
      foeHp: { cur: 0, max: 0, pct: 0 },
      pace: 'inactive',
      paceLabel: '不在战斗中',
      paceDetail: '',
      wait: { active: false, auto: false, label: '', reason: '', untilAt: null },
      guard: {
        active: false,
        reduction: 0,
        expiresAt: null,
        label: '当前无守势',
        note: '',
      },
      intents: [],
      currentIntent: null,
      nextHit: null,
      actions: [],
      legalActionIds: [],
      allowedActionIds: [],
      decision: { kind: 'stop', code: 'inactive', reason: '当前不在战斗中' },
      keyMoments: [],
      turnKey: '',
      warnings: [],
    };
  }

  /* —— 隔离副本：查询阶段所有调用都落在副本上 —— */
  const sandbox = cloneState(state);
  const ctx = sandboxCtx(sandbox, content);
  const combat = rec(rec(sandbox.domains.combat).combat) as unknown as CombatState;
  ensureCombatClock(combat);
  let instances: CombatActionInstance[] = [];
  try {
    instances = generateCombatActions(ctx, combat);
  } catch {
    // 内容缺失时退化为已落盘的动作清单，保证 UI 不白屏。
    instances = Array.isArray(rawCombat.actions)
      ? (rawCombat.actions as unknown as CombatActionInstance[])
      : [];
  }

  const view = gameView(sandbox);
  const hpCur = n(view.hp);
  const hpMax = Math.max(1, n(view.hpMax));
  const mpCur = n(view.mp);
  const mpMax = Math.max(1, n(view.mpMax));
  const hpPct = Math.min(1, Math.max(0, hpCur / hpMax));
  const mpPct = Math.min(1, Math.max(0, mpCur / mpMax));
  const foe = rec(combat.foe);
  const foeHpCur = Math.max(0, n(foe.hp));
  const foeHpMax = Math.max(1, n(foe.hpMax));
  const foeHpPct = Math.min(1, Math.max(0, foeHpCur / foeHpMax));
  const clock = n(combat.clock);
  const playerNextAt = n(combat.playerNextAt);
  const foeNextAt = typeof combat.foeNextAt === 'number' ? combat.foeNextAt : null;
  const phase = (['player', 'cast', 'enemy', 'settle'] as const).includes(
    combat.phase as 'player' | 'cast' | 'enemy' | 'settle',
  )
    ? (combat.phase as 'player' | 'cast' | 'enemy' | 'settle')
    : 'player';
  const canAct = phase === 'player' && clock >= playerNextAt;

  const origin = rec(combat.origin);
  const originKind = String(origin.kind ?? '');
  const practice = originKind === 'practice';
  const chainStep = n(origin.step);
  const bossPhase2 = combat.bossPhase2 === true;
  const foeName = String(foe.name ?? '敌方');

  const intents = arr(combat.intentQueue)
    .map((item) => intentView(rec(item), clock))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const currentIntent = intents[0] ?? null;
  const firstHit = intents.find((item) => item.damaging) ?? null;
  const nextHit: CombatHitPreview | null = firstHit
    ? {
        at: firstHit.at,
        in: firstHit.in,
        name: firstHit.name,
        kindLabel: firstHit.kindLabel,
        heavy: firstHit.heavy,
        interruptible: firstHit.interruptible,
        targetLabel: firstHit.targetLabel,
        damageText: '伤害随出手浮动，不预告精确数值；守势、符盾与护脉会按公开规则减伤',
      }
    : null;

  /* —— 守势（defending）：敌方下一次行动结算时消散（即使那一下只是蓄势） —— */
  const guardEffect = lowestEffect(combat, 'me', 'defending');
  const guardActive = !!guardEffect;
  const guardReduction = guardActive ? n(guardEffect?.value, n(guardEffect?.mul, 0.5)) : 0;
  const nextResolveAt = foeNextAt ?? (currentIntent ? currentIntent.at : null);
  const guardExpiresAt = guardActive ? nextResolveAt : null;
  const guardLabel = guardActive
    ? guardExpiresAt !== null
      ? `守势生效中 · 第 ${guardExpiresAt} 拍敌方行动结算时消散`
      : '守势生效中 · 敌方下一次行动结算时消散'
    : '当前无守势';
  const guardNote = guardActive
    ? currentIntent?.type === 'charge'
      ? `敌方下一拍是「${currentIntent.name}」（蓄势，不造成伤害），守势会在第 ${currentIntent.at} 拍该次行动结算后消散，不会延续到释放`
      : `守势持续到第 ${guardExpiresAt ?? clock} 拍敌方行动结算；结算后即消散，需要再防御才能续上`
    : '防御可获守势（敌方重击时约减伤一半并借力回灵）；守势在敌方下一次行动结算后消散';
  const guard: CombatGuardView = {
    active: guardActive,
    reduction: guardReduction,
    expiresAt: guardExpiresAt,
    label: guardLabel,
    note: guardNote,
  };

  /* —— 动作清单：与执行共用内核的合法性与费用 —— */
  const riskyArtifact = hpCostArtifactName(state, content);
  const riskyHp = riskyArtifact !== '';
  const counterOnFoe = hasEffect(combat, 'foe', 'counter');
  const observedOnMe = hasEffect(combat, 'me', 'observed');
  const actions: CombatPolicyActionView[] = instances.map((instance) => {
    const timing = combatTiming(instance.sub);
    const ticks = n(instance.cost?.ticks, timing.ticks);
    const recovery = n(instance.recovery, timing.recovery);
    // 费用只取内核注入到实例上的 cost（与执行同源）；CombatTiming 只有拍数/恢复/冷却。
    const mpCost = Math.max(0, n(instance.cost?.mp, 0));
    const legal = instance.ready === true;
    const reason =
      typeof instance.reason === 'string' && instance.reason !== ''
        ? instance.reason
        : legal
          ? null
          : '此刻不可用';
    const damageLike =
      instance.sub === 'attack' || (instance.source === 'skill' && instance.sub !== 'swap_skill');
    const risky =
      riskyHp &&
      ((instance.sub === 'attack' && instance.source === 'base') ||
        (instance.source === 'skill' && instance.sub !== 'swap_skill'));
    const boundary = def
      ? policyBoundary(instance, def, {
          mpCur,
          mpMax,
          mpCost,
          counterOnFoe,
          observedOnMe,
          riskyHp: risky,
        })
      : { allowed: true, reason: null };
    return {
      id: String(instance.id ?? instance.sub ?? ''),
      source: String(instance.source ?? ''),
      label: String(instance.label ?? instance.sub ?? '行动'),
      sub: String(instance.sub ?? ''),
      arg: instance.arg ?? null,
      legal,
      reason,
      policyAllowed: boundary.allowed,
      policyReason: boundary.reason,
      allowed: legal && boundary.allowed,
      ticks,
      recovery,
      endsAt: clock + ticks,
      nextInputAt: clock + ticks + recovery,
      mpCost,
      mpAfter: mpCur - mpCost,
      riskyHp: risky,
      damageLike,
      usesLeft: typeof instance.usesLeft === 'number' ? instance.usesLeft : null,
    };
  });
  const legalActionIds = actions.filter((item) => item.legal).map((item) => item.id);
  const allowedActionIds = actions.filter((item) => item.allowed).map((item) => item.id);

  /* —— 节奏状态：恢复中 / 稳守 / 持守待击 / 主动等待 —— */
  const waitUntil =
    phase === 'enemy' || (phase === 'player' && !canAct)
      ? (foeNextAt ?? (phase === 'player' ? playerNextAt : null))
      : phase === 'cast' || phase === 'player'
        ? playerNextAt
        : null;
  let pace: CombatPace;
  let paceLabel: string;
  let paceDetail: string;
  if (phase === 'settle') {
    pace = 'settle';
    paceLabel = '战斗结算';
    paceDetail = '胜负已分，等待结算收尾';
  } else if (phase === 'cast' || (phase === 'player' && clock < playerNextAt)) {
    pace = 'recovery';
    paceLabel = `恢复中 · 第 ${playerNextAt} 拍可再出手`;
    paceDetail = `当前第 ${clock} 拍；这是行动后的调息恢复，无需你输入，自动模式会代你等待到第 ${playerNextAt} 拍`;
  } else if (phase === 'enemy') {
    if (guardActive) {
      pace = 'holding';
      paceLabel = `持守待击 · 第 ${waitUntil ?? clock} 拍敌方行动结算`;
      paceDetail = guardNote;
    } else if (def?.id === 'steady') {
      pace = 'steady';
      paceLabel = `稳守 · 等敌方行动结算（第 ${waitUntil ?? clock} 拍）`;
      paceDetail = '无需你输入；敌方行动结算且未分胜负后，才轮到你再次出手';
    } else {
      pace = 'enemy';
      paceLabel = `敌方行动中 · 第 ${waitUntil ?? clock} 拍结算`;
      paceDetail = '无需你输入；敌方行动结算且未分胜负后，才轮到你再次出手';
    }
  } else if (canAct) {
    pace = 'ready';
    paceLabel = '轮到你出手';
    paceDetail = '主动等待是战术选择：让过这一段窗口，由你决定';
  } else {
    pace = 'recovery';
    paceLabel = `恢复中 · 第 ${playerNextAt} 拍可再出手`;
    paceDetail = '调息恢复中，无需你输入';
  }

  const waitActive = canAct;
  const waitAuto = !canAct && (phase === 'cast' || phase === 'enemy' || phase === 'player');
  let waitLabel: string;
  let waitReason: string;
  if (waitActive) {
    waitLabel = '主动等待';
    waitReason = '你现在可以出手；选择等待是主动让过窗口，让敌方行动推进到下一拍';
  } else if (phase === 'settle') {
    waitLabel = '等待结算';
    waitReason = '战斗即将结束';
  } else if (phase === 'enemy') {
    waitLabel = guardActive ? '持守待击（代你等待）' : '代你等待敌方行动';
    waitReason = `${paceDetail}（推进到第 ${waitUntil ?? clock} 拍）`;
  } else {
    waitLabel = '恢复中（代你等待）';
    waitReason = `恢复中：第 ${playerNextAt} 拍才可再次出手（当前第 ${clock} 拍）；无需你输入`;
  }
  const wait = {
    active: waitActive,
    auto: waitAuto,
    label: waitLabel,
    reason: waitReason,
    untilAt: waitUntil,
  };

  const warnings: string[] = [];
  if (riskyHp) {
    warnings.push(
      `身佩「${riskyArtifact}」：出手命中会反噬气血（约 ${Math.max(5, Math.round(hpMax * 0.01))} 点），普攻并非无代价`,
    );
  }
  if (guardActive && currentIntent?.type === 'charge') {
    warnings.push(
      `第 ${currentIntent.at} 拍敌方只是蓄势：守势会在该拍结算后消散，不会保住到 ${currentIntent.at + 4} 拍的释放`,
    );
  }
  if (currentIntent?.type === 'burst' && guardActive) {
    warnings.push(`守势已就位：第 ${currentIntent.at} 拍释放落下时约减伤一半，随后消散`);
  }

  const turnKey = [originKind, String(chainStep), bossPhase2 ? 'p2' : 'p1', foeName].join('|');

  /* —— 决策 —— */
  let decision: CombatPolicyDecision;
  if (!def) {
    decision = {
      kind: 'manual',
      reason: canAct ? '手动模式：由你选择合法动作或主动等待' : waitReason,
    };
  } else if (phase === 'settle') {
    decision = { kind: 'stop', code: 'settle', reason: '战斗结算中，不再出手' };
  } else if (!canAct) {
    decision = {
      kind: 'wait',
      waitKind: phase === 'enemy' ? 'enemy' : 'recovery',
      reason: waitReason,
      untilAt: waitUntil,
    };
  } else if (hpCur * 100 < def.stopHpPct * 100 * hpMax) {
    decision = {
      kind: 'stop',
      code: 'hp-low',
      reason: `${def.name}停手：气血 ${(hpPct * 100).toFixed(1)}% 低于 ${Math.round(def.stopHpPct * 100)}%，交还给你决定`,
    };
  } else if (
    def.id === 'rush' &&
    nextHit?.heavy &&
    hpCur * 100 < def.lowHpDefensive * 100 * hpMax
  ) {
    decision = {
      kind: 'stop',
      code: 'threat',
      reason: `抢攻停手：重击「${nextHit.name}」第 ${nextHit.at} 拍落下，气血 ${(hpPct * 100).toFixed(1)}% 不足 ${Math.round(def.lowHpDefensive * 100)}%，不赌命`,
    };
  } else {
    const incoming = currentIntent?.damaging === true;
    const heavyIncoming = incoming && currentIntent?.heavy === true;
    // 守势只会在敌方行动结算时消散：守势已挂在身，就同一拍来袭而言已经“先手挡住”，
    // 此时可趁守势仍在，做能在该拍前收招的出手；只有找不到这样的出手时才续防。
    const guarded = guardActive === true;
    const lowDefensive = hpCur * 100 <= def.lowHpDefensive * 100 * hpMax;
    type Ranked = {
      action: CombatPolicyActionView;
      tier: number;
      order: (number | string)[];
      reason: string;
    };
    const ranked: Ranked[] = [];
    const candidates = actions.filter((item) => item.allowed);
    for (const a of candidates) {
      if (a.sub === 'defend') {
        if (def.id === 'steady') {
          if (heavyIncoming) {
            ranked.push({
              action: a,
              tier: guarded ? 2 : 0,
              order: [0, a.ticks],
              reason: guarded
                ? `稳守：守势已覆盖第 ${foeNextAt} 拍的重击，若没有能在此之前收招的出手就续防`
                : `稳守：第 ${foeNextAt} 拍敌方将「${currentIntent?.kindLabel}」${currentIntent?.name ?? ''}${currentIntent?.heavy ? '（重击）' : ''}，先防御卸力并借机回灵；守势会在该拍敌方行动结算后消散`,
            });
          } else if (incoming && lowDefensive) {
            ranked.push({
              action: a,
              tier: guarded ? 2 : 0,
              order: [0, a.ticks],
              reason: guarded
                ? `稳守：守势已覆盖第 ${foeNextAt} 拍的来袭，若没有能在此之前收招的出手就续防`
                : `稳守：气血 ${(hpPct * 100).toFixed(1)}% 不足六成，先防御挡下第 ${foeNextAt} 拍的来袭`,
            });
          } else if (incoming) {
            ranked.push({
              action: a,
              tier: 2,
              order: [0, a.ticks],
              reason: `稳守：来袭只是普通攻势${foeNextAt !== null ? `（第 ${foeNextAt} 拍）` : ''}，若没有更稳妥的出手就留守势`,
            });
          } else {
            ranked.push({
              action: a,
              tier: 3,
              order: [3, a.ticks],
              reason: `稳守：敌方下一拍并非伤害行动，留守势等下一拍公开意图`,
            });
          }
        } else {
          // 抢攻：重击将至且气血不足四成的局面已在上面直接停手交还（不赌命），
          // 这里只处理“来袭不是重击”时的兜底守势，避免出现永远选不到的死分支。
          if (!heavyIncoming) {
            ranked.push({
              action: a,
              tier: 2,
              order: [1, a.ticks],
              reason: '抢攻：这一拍没有能落地的攻势，留守势缩短窗口',
            });
          }
        }
        continue;
      }
      if (a.damageLike) {
        if (def.id === 'steady') {
          if (heavyIncoming && !guarded) continue; // 重击将至且未设防：稳守只先防御
          if ((heavyIncoming || lowDefensive) && guarded && a.endsAt > (foeNextAt ?? -1)) continue; // 收不了招的，不碰守势
          const isAttack = a.sub === 'attack';
          if (heavyIncoming && guarded) {
            ranked.push({
              action: a,
              tier: 0,
              order: [0, a.ticks, a.mpCost, a.id],
              reason: `稳守：守势已挂到第 ${foeNextAt} 拍重击；趁守势仍在，先出手「${a.label}」（${a.endsAt} 拍收招，不会提前耗掉守势）`,
            });
            continue;
          }
          const where =
            foeNextAt !== null
              ? `第 ${a.endsAt} 拍落点，早于敌方第 ${foeNextAt} 拍行动`
              : `第 ${a.endsAt} 拍落点`;
          const why = incoming
            ? `来袭只是普通攻势（第 ${foeNextAt} 拍），气血 ${(hpPct * 100).toFixed(1)}% 尚可，先出手`
            : currentIntent
              ? `敌方下一拍是「${currentIntent.kindLabel}·${currentIntent.name}」（非伤害），可在窗口内稳妥出手`
              : '当前没有将至的敌方伤害，先稳妥出手';
          ranked.push({
            action: a,
            tier: 1,
            order: [isAttack ? 0 : 1, a.ticks, a.mpCost, a.id],
            reason: `稳守：${isAttack ? '普攻不耗灵力' : `「${a.label}」用后留 ${a.mpAfter} 灵力`}，${why}；${where}`,
          });
        } else {
          const power = a.sub === 'attack' ? 1 : (skillMul(content, String(a.arg ?? a.label)) ?? 1);
          const where = foeNextAt !== null ? `第 ${a.endsAt} 拍落点` : `第 ${a.endsAt} 拍落点`;
          ranked.push({
            action: a,
            tier: 1,
            order: [-Math.round(power * 100), a.ticks, a.mpCost, a.id],
            reason: `抢攻：${incoming ? `敌方第 ${foeNextAt} 拍只是${currentIntent?.kindLabel ?? '攻势'}，` : ''}取合法招式中威力系数最高的「${a.label}」（系数 ${power}，耗灵 ${a.mpCost}，${a.ticks} 拍，${where}${a.riskyHp ? '；有法器反噬' : ''}）`,
          });
        }
        continue;
      }
      if (a.sub === 'rest') {
        // 回灵预览与执行同口径：镜像 combat-action.ts 的调息公式 max(20, round(mpMax * 0.12))；
        // 改 combat-action.ts 时必须同步这里（core 单测 combat-policy.test.ts 守两者一致）。
        const gain = Math.min(mpMax - mpCur, Math.max(20, Math.round(mpMax * 0.12)));
        if (gain > 0) {
          ranked.push({
            action: a,
            tier: 3,
            order: [mpPct < 0.5 ? 0 : 4, a.ticks, 0, a.id],
            reason: `${def.name}：灵力 ${mpPct * 100 < 1 ? '不足' : '偏低'}，调息 ${a.ticks} 拍回复 ${gain} 点灵力（当前 ${mpCur}/${mpMax}）`,
          });
        }
        continue;
      }
      if (a.sub === 'observe') {
        // 观察只用来读“不会造成直接伤害”的下一拍（蓄势/聚气/护体等）；来袭拍不拿观察去赌。
        if (incoming) continue;
        ranked.push({
          action: a,
          tier: 3,
          order: [1, a.ticks, 0, a.id],
          reason: currentIntent
            ? `${def.name}：敌方下一拍是「${currentIntent.kindLabel}·${currentIntent.name}」（不造成直接伤害），先观察取其破绽，为下一击做准备`
            : `${def.name}：当前没有将至的直接伤害，先观察取其破绽，为下一击做准备`,
        });
        continue;
      }
      if (a.sub === 'move') {
        // 拉远回灵：镜像 combat-action.ts 的 max(8, round(mpMax * 0.08))，改数值时两处同步。
        const gain = Math.min(mpMax - mpCur, Math.max(8, Math.round(mpMax * 0.08)));
        ranked.push({
          action: a,
          tier: 3,
          order: [2, a.ticks, 0, a.id],
          reason: `${def.name}：拉远身位${gain > 0 ? `并回复 ${gain} 点灵力` : ''}，避开近身重击的锋芒`,
        });
      }
    }
    ranked.sort((x, y) => {
      if (x.tier !== y.tier) return x.tier - y.tier;
      const len = Math.max(x.order.length, y.order.length);
      for (let i = 0; i < len; i += 1) {
        const xv = x.order[i] ?? 0;
        const yv = y.order[i] ?? 0;
        if (xv === yv) continue;
        return xv < yv ? -1 : 1;
      }
      return x.action.id < y.action.id ? -1 : x.action.id > y.action.id ? 1 : 0;
    });
    const pick = ranked[0];
    if (pick) {
      decision = {
        kind: 'action',
        actionId: pick.action.id,
        sub: pick.action.sub,
        arg: pick.action.arg,
        label: pick.action.label,
        reason: pick.reason,
        endsAt: pick.action.endsAt,
        nextInputAt: pick.action.nextInputAt,
        mpCost: pick.action.mpCost,
        riskyHp: pick.action.riskyHp,
      };
    } else {
      decision = {
        kind: 'stop',
        code: 'no-action',
        reason: `「${def.name}」此刻没有符合边界且合法的动作，停手交还给你决定`,
      };
    }
  }

  /* —— 半自动关键时点（不含“转段”，转段由调度器对比授权时的 turnKey 判定） —— */
  const keyMoments: CombatKeyMoment[] = [];
  if (def && canAct) {
    if (
      currentIntent?.damaging &&
      currentIntent.heavy &&
      foeNextAt !== null &&
      foeNextAt - clock <= 2
    ) {
      keyMoments.push({
        kind: 'heavy',
        reason: `第 ${foeNextAt} 拍敌方将「${currentIntent.kindLabel}」${currentIntent.name}（重击）；这是最后一次可输入时机，交由你接手`,
      });
    }
    if (
      currentIntent?.type === 'charge' &&
      currentIntent.interruptible &&
      foeNextAt !== null &&
      foeNextAt - clock <= 3
    ) {
      keyMoments.push({
        kind: 'interrupt',
        reason: `第 ${foeNextAt} 拍敌方蓄势将成；这是最后可打断/应对的输入时机，交由你接手`,
      });
    }
    if (decision.kind === 'action' && (decision.mpCost > 0 || decision.riskyHp)) {
      keyMoments.push({
        kind: 'cost',
        actionId: decision.actionId,
        reason: `下一步「${decision.label}」会${decision.mpCost > 0 ? `消耗 ${decision.mpCost} 点灵力` : ''}${decision.mpCost > 0 && decision.riskyHp ? '，且' : ''}${decision.riskyHp ? '触发法器反噬' : ''}，属于新代价，交由你决定`,
      });
    }
  }

  return {
    active: true,
    ended: false,
    originKind,
    practice,
    chainStep,
    bossPhase2,
    foeName,
    policy: def,
    phase,
    clock,
    playerNextAt,
    foeNextAt,
    canAct,
    hp: { cur: hpCur, max: hpMax, pct: hpPct },
    mp: { cur: mpCur, max: mpMax, pct: mpPct },
    foeHp: { cur: foeHpCur, max: foeHpMax, pct: foeHpPct },
    pace,
    paceLabel,
    paceDetail,
    wait,
    guard,
    intents,
    currentIntent,
    nextHit,
    actions,
    legalActionIds,
    allowedActionIds,
    decision,
    keyMoments,
    turnKey,
    warnings,
  };
}

/** 半自动：在视图的关键时点之上，再叠加“转段”（对比授权时的 turnKey）。 */
export function combatSemiKeyMoments(
  view: CombatPolicyView,
  baselineTurnKey: string | null,
): CombatKeyMoment[] {
  const moments = [...view.keyMoments];
  if (baselineTurnKey !== null && view.active && view.turnKey !== baselineTurnKey) {
    moments.push({
      kind: 'phase',
      reason: `战局转段（${baselineTurnKey || '起始'} → ${view.turnKey || '当前'}），交由你接手`,
    });
  }
  return moments;
}

/** 策略会「停手交还」的决策码：血线、重击威胁、此刻无合乎边界的招。 */
export const COMBAT_HANDOVER_CODES = ['hp-low', 'threat', 'no-action'] as const;
export type CombatHandoverCode = (typeof COMBAT_HANDOVER_CODES)[number];

export interface CombatPolicyHandover {
  code: CombatHandoverCode;
  reason: string;
}

/**
 * 「停手交还」的唯一口径（core / sim / web 共用）：
 * 仍在我方战斗态、未结算，策略主动不再代选。它只代表自动线到此为止、
 * **胜负未分、待玩家决定后续**，不是战败；真实失败只由战斗结算
 * （settleLose）产生（重伤 / 濒死）。`inactive` / `settle` 等不算交还。
 */
export function combatPolicyHandover(view: CombatPolicyView): CombatPolicyHandover | null {
  if (!view.active || view.ended || view.phase === 'settle') return null;
  const d = view.decision;
  if (d.kind !== 'stop') return null;
  if (!(COMBAT_HANDOVER_CODES as readonly string[]).includes(d.code)) return null;
  return { code: d.code as CombatHandoverCode, reason: d.reason };
}

/** 把决策整理成调度器可直接读的停/推进/动作文案；手动模式下返回 null。 */
export function describeCombatDecision(view: CombatPolicyView): string {
  const d = view.decision;
  if (d.kind === 'action') return `下一步：${d.label}（${d.reason}）`;
  if (d.kind === 'wait') return d.reason;
  if (d.kind === 'stop') return d.reason;
  return d.reason;
}
