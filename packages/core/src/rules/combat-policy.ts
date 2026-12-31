import type { CombatState } from '../state/combat.ts';
import type { GameState } from '../state/types.ts';
import { toLegacyView } from '../state/cultivate.ts';

/**
 * 只读自动斗法策略引擎（大改版 B3 / B4）。
 *
 * 严格约束：
 * - 纯函数：不改写 `combat` / `state`，不调用 `ensureCombatClock`，不消耗随机数。
 * - 只读公开信息（`combat.actions` / `intentQueue` / `effects` / `hp` / `mp`）。
 * - 默认禁用丹药、符箓、求助、逃跑与交涉；绝不替玩家承担不可逆消耗。
 * - 区分强制等待（`recovery` / `enemy`）与主动持守（`hold`）。
 */

export type CombatPolicyMode = 'manual' | 'semi' | 'auto';
export type CombatPolicyPreset = 'steady' | 'rush';
export type CombatWaitKind = 'recovery' | 'enemy' | 'hold';
export type CombatPauseCode =
  | 'manual'
  | 'low_hp'
  | 'key_threat'
  | 'no_safe_action'
  | 'settled'
  | 'limit';

export interface CombatPolicyConfig {
  mode: CombatPolicyMode;
  preset: CombatPolicyPreset;
  mpReserve: number;
  hpStopRatio: number;
  allowConsumables: boolean;
  autoSkipForcedWait: boolean;
  maxSteps: number;
}

export const DEFAULT_COMBAT_POLICY: CombatPolicyConfig = {
  mode: 'semi',
  preset: 'steady',
  mpReserve: 20,
  hpStopRatio: 0.35,
  allowConsumables: false,
  autoSkipForcedWait: true,
  maxSteps: 120,
};

export interface PolicyActionRef {
  id: string;
  sub: string;
  arg: string | null;
  label: string;
  note?: string;
}

export interface CombatPolicyDecision {
  kind: 'wait' | 'action' | 'pause';
  waitKind?: CombatWaitKind;
  action?: PolicyActionRef;
  reason: string;
  threatKey?: string;
  pauseCode?: CombatPauseCode;
  recommendations?: PolicyActionRef[];
}

export interface PolicyVitals {
  hp: number;
  hpMax: number;
  mp: number;
  mpMax: number;
}

interface RawAction {
  id: string;
  source: string;
  sub: string;
  arg: string | null;
  label: string;
  ready: boolean;
  costTicks: number;
  costMp: number;
  recovery: number;
}

interface RawIntent {
  id: string;
  at: number;
  type: string;
  name: string;
  mul: number;
  hits: number;
  interruptible: boolean;
}

const rec = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const FORBIDDEN_AUTO_SUBS = new Set(['flee', 'talk', 'bluff']);
const CONSUMABLE_SOURCES = new Set(['pill', 'talisman', 'favor']);

function readActions(combat: CombatState): RawAction[] {
  const list = combat.actions;
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    const row = rec(item);
    const cost = rec(row.cost);
    const argVal = row.arg;
    return {
      id: String(row.id ?? row.sub ?? ''),
      source: String(row.source ?? row.sub ?? ''),
      sub: String(row.sub ?? ''),
      arg: argVal === undefined || argVal === null ? null : String(argVal),
      label: String(row.label ?? row.sub ?? '行动'),
      ready: row.ready !== false && row.disabled !== true,
      costTicks: Math.max(0, num(cost.ticks)),
      costMp: Math.max(0, num(cost.mp)),
      recovery: Math.max(0, num(row.recovery)),
    };
  });
}

function readNextIntent(combat: CombatState): RawIntent | null {
  const q = combat.intentQueue;
  if (Array.isArray(q) && q.length > 0) {
    const sorted = [...q].map(rec).sort((a, b) => num(a.at) - num(b.at));
    const head = sorted[0];
    if (!head) return null;
    const type = String(head.type ?? 'attack');
    return {
      id: String(head.id ?? `${type}:${num(head.at)}`),
      at: num(head.at),
      type,
      name: String(head.name ?? '攻击'),
      mul: num(head.mul, 1),
      hits: num(head.hits, 1),
      interruptible: type === 'charge' ? head.interruptible !== false : head.interruptible === true,
    };
  }
  const legacy = rec(combat.foeIntent);
  if (!legacy.type) return null;
  const type = String(legacy.type);
  const at = num(combat.foeNextAt);
  return {
    id: String(legacy.id ?? `${type}:${at}`),
    at,
    type,
    name: String(legacy.name ?? '攻击'),
    mul: num(legacy.mul, 1),
    hits: num(legacy.hits, 1),
    interruptible: type === 'charge' ? legacy.interruptible !== false : legacy.interruptible === true,
  };
}

function hasDefending(combat: CombatState): boolean {
  if (combat.defending === true) return true;
  const me = rec(combat.effects).me;
  if (!Array.isArray(me)) return false;
  return me.some((item) => String(rec(item).type ?? '') === 'defending');
}

function toRef(action: RawAction, note?: string): PolicyActionRef {
  return {
    id: action.id,
    sub: action.sub,
    arg: action.arg,
    label: action.label,
    ...(note ? { note } : {}),
  };
}

function canUseMp(action: RawAction, vitals: PolicyVitals, policy: CombatPolicyConfig): boolean {
  if (action.costMp <= 0) return true;
  return vitals.mp >= action.costMp && vitals.mp - action.costMp >= Math.max(0, policy.mpReserve);
}

export function decideCombatStep(
  combat: CombatState | null,
  vitals: PolicyVitals,
  config: Partial<CombatPolicyConfig> = {},
  acknowledgedThreats: readonly string[] = [],
  stepsTaken = 0,
): CombatPolicyDecision {
  const policy: CombatPolicyConfig = { ...DEFAULT_COMBAT_POLICY, ...config };

  if (!combat || combat.phase === 'settle') {
    return {
      kind: 'pause',
      pauseCode: 'settled',
      reason: '战斗已结束或正在结算。',
    };
  }

  const clock = Math.max(0, num(combat.clock));
  const playerNextAt = Math.max(0, num(combat.playerNextAt));
  const phase = String(combat.phase ?? 'player');

  // 无输入阶段：恢复中或敌方意图结算，与战术性主动等待严格区分。
  if (phase === 'cast' || phase === 'enemy' || clock < playerNextAt) {
    if (policy.mode === 'manual' && !policy.autoSkipForcedWait) {
      return {
        kind: 'pause',
        pauseCode: 'manual',
        reason: phase === 'enemy' ? '敌方意图将至，手动推进。' : '角色恢复中，手动推进。',
      };
    }
    return {
      kind: 'wait',
      waitKind: phase === 'enemy' ? 'enemy' : 'recovery',
      reason: phase === 'enemy' ? '结算敌方意图' : '推进恢复阶段',
    };
  }

  if (policy.mode === 'manual') {
    return {
      kind: 'pause',
      pauseCode: 'manual',
      reason: '轮到你出招。',
    };
  }

  if (stepsTaken >= policy.maxSteps) {
    return {
      kind: 'pause',
      pauseCode: 'limit',
      reason: `本次托管已达 ${policy.maxSteps} 条上限，请确认后继续。`,
    };
  }

  const hpRatio = vitals.hpMax > 0 ? vitals.hp / vitals.hpMax : 1;
  if (vitals.hpMax > 0 && hpRatio <= policy.hpStopRatio) {
    return {
      kind: 'pause',
      pauseCode: 'low_hp',
      reason: `气血降至 ${Math.round(hpRatio * 100)}%，触及停机底线，请亲自接手。`,
    };
  }

  const actions = readActions(combat);
  const allowed = actions.filter((action) => {
    if (!action.ready) return false;
    if (FORBIDDEN_AUTO_SUBS.has(action.sub)) return false;
    if (!policy.allowConsumables && CONSUMABLE_SOURCES.has(action.source)) return false;
    return true;
  });

  const find = (pred: (a: RawAction) => boolean): RawAction | undefined => allowed.find(pred);
  const defend = find((a) => a.sub === 'defend');
  const attack = find((a) => a.sub === 'attack');
  const zhiquan = find((a) => a.sub === 'zhiquan');
  const observe = find((a) => a.sub === 'observe');
  const farMove = find((a) => a.sub === 'move' && a.arg === 'far');
  const cast = find((a) => a.sub === 'cast' && canUseMp(a, vitals, policy));
  const skill = find((a) => a.sub === 'skill' && canUseMp(a, vitals, policy));

  const next = readNextIntent(combat);
  const ticksLeft = next ? next.at - clock : Number.POSITIVE_INFINITY;
  const isCharge = next?.type === 'charge';
  const isBurst = Boolean(
    next && (next.type === 'burst' || next.mul >= 1.2 || next.hits >= 2),
  );
  const defending = hasDefending(combat);
  const threatKey = next ? `${next.id}:${next.at}:${next.type}` : undefined;

  // 守势已立且重击将至：主动持守待击（区别于恢复推进）。
  if (defending && isBurst) {
    return {
      kind: 'wait',
      waitKind: 'hold',
      reason: `守势已立，持守待击（距敌击 ${Math.max(0, ticksLeft)} 拍）`,
      threatKey,
    };
  }

  // 半自动：关键威胁首次出现时停在玩家仍可改招的输入点。
  if (
    policy.mode === 'semi' &&
    threatKey &&
    (isBurst || isCharge) &&
    !acknowledgedThreats.includes(threatKey)
  ) {
    const recs: PolicyActionRef[] = [];
    if (defend) {
      recs.push(
        toRef(defend, `用 ${defend.costTicks} 拍立守势，接下重击可卸力看破`),
      );
    }
    if (isCharge && observe) {
      recs.push(toRef(observe, `用 ${observe.costTicks} 拍观察，看破敌势破绽`));
    }
    if (attack) {
      const recoveryEnd = clock + attack.costTicks + attack.recovery;
      const unsafe = next ? recoveryEnd >= next.at : false;
      recs.push(
        toRef(
          attack,
          unsafe
            ? `用 ${attack.costTicks} 拍 + 恢复 ${attack.recovery} 拍，收招时将赶不及补防`
            : `用 ${attack.costTicks} 拍抢攻`,
        ),
      );
    }
    const reason = isBurst
      ? defending
        ? `敌方「${next?.name}」将在 ${Math.max(0, ticksLeft)} 拍后落下。`
        : `敌方「${next?.name}」将在 ${Math.max(0, ticksLeft)} 拍后落下，当前守势已散。`
      : `敌方正在蓄势「${next?.name}」，第 ${next?.at} 拍蓄势结束。`;
    return {
      kind: 'pause',
      pauseCode: 'key_threat',
      reason,
      threatKey,
      recommendations: recs.slice(0, 3),
    };
  }

  // 稳守策略
  if (policy.preset === 'steady') {
    if (isBurst && !defending) {
      if (defend) {
        return {
          kind: 'action',
          action: toRef(defend),
          reason: `稳守：敌方重击将于 ${Math.max(0, ticksLeft)} 拍后落下，先立守势`,
          threatKey,
        };
      }
      if (farMove) {
        return {
          kind: 'action',
          action: toRef(farMove),
          reason: '稳守：来不及立守势，拉远避锋',
          threatKey,
        };
      }
    }
    if (isCharge && !defending && observe && (!attack || ticksLeft <= 4)) {
      return {
        kind: 'action',
        action: toRef(observe),
        reason: '稳守：敌方蓄势，观察看破破绽',
        threatKey,
      };
    }
    if (cast && !isBurst) {
      return {
        kind: 'action',
        action: toRef(cast),
        reason: '稳守：灵力充裕，施展道基功法',
      };
    }
    if (skill && !isBurst) {
      return {
        kind: 'action',
        action: toRef(skill),
        reason: `稳守：施展「${skill.label}」`,
      };
    }
    if (attack) {
      return {
        kind: 'action',
        action: toRef(attack),
        reason: '稳守：普攻周旋',
      };
    }
    if (defend) {
      return {
        kind: 'action',
        action: toRef(defend),
        reason: '稳守：暂立守势待机',
      };
    }
  } else {
    // 抢攻策略
    if (isBurst && !defending && ticksLeft <= 2 && defend) {
      return {
        kind: 'action',
        action: toRef(defend),
        reason: '抢攻：重击迫近，先挡一击再反打',
        threatKey,
      };
    }
    if (cast) {
      return {
        kind: 'action',
        action: toRef(cast),
        reason: '抢攻：优先施展道基功法',
      };
    }
    if (skill) {
      return {
        kind: 'action',
        action: toRef(skill),
        reason: `抢攻：施展「${skill.label}」`,
      };
    }
    if (attack) {
      return {
        kind: 'action',
        action: toRef(attack),
        reason: '抢攻：持续压制',
      };
    }
    if (zhiquan) {
      return {
        kind: 'action',
        action: toRef(zhiquan),
        reason: '抢攻：直取要害',
      };
    }
    if (defend) {
      return {
        kind: 'action',
        action: toRef(defend),
        reason: '抢攻：暂无攻招，暂守一拍',
      };
    }
  }

  return {
    kind: 'pause',
    pauseCode: 'no_safe_action',
    reason: '当前没有符合授权的合法招式，请亲自接手。',
  };
}

/** 便捷包装：从完整快照只读派生下一步决策，不修改原快照。 */
export function decideCombatStepFromState(
  state: GameState,
  config: Partial<CombatPolicyConfig> = {},
  acknowledgedThreats: readonly string[] = [],
  stepsTaken = 0,
): CombatPolicyDecision {
  const combatDomain = rec(state.domains.combat);
  const combat = combatDomain.combat;
  if (!combat || typeof combat !== 'object' || Array.isArray(combat)) {
    return { kind: 'pause', pauseCode: 'settled', reason: '当前不在斗法中。' };
  }
  const legacy = toLegacyView(state);
  return decideCombatStep(
    combat as CombatState,
    {
      hp: num(legacy.hp),
      hpMax: Math.max(1, num(legacy.hpMax, 1)),
      mp: num(legacy.mp),
      mpMax: Math.max(1, num(legacy.mpMax, 1)),
    },
    config,
    acknowledgedThreats,
    stepsTaken,
  );
}
