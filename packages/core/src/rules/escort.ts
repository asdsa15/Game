/**
 * C3 · 护运目标型战斗纯规则（大改版 §5.9）。
 *
 * 严格约束：
 * - 纯函数、零 RNG、无副作用，适合纸面演武与后续正式护运战共用。
 * - 先结算伤害与濒死，再验剩余货量，最后结算抵达（绝不先发奖再算死亡）。
 * - 守恒：initialCargo === cargo + lost。
 */

export type EscortAction = 'ward' | 'bodyguard' | 'wait';
export type EscortStatus = 'ongoing' | 'arrived_full' | 'arrived_partial' | 'cargo_lost' | 'dead';

export interface EscortThreat {
  at: number;
  damage: number;
  label: string;
}

export interface EscortState {
  initialCargo: number;
  cargo: number;
  lost: number;
  durability: number;
  wardLayers: number;
  playerHp: number;
  safeAt: number;
  clock: number;
  threats: EscortThreat[];
  threatIndex: number;
  status: EscortStatus;
  history: Array<{ at: number; action: EscortAction; note: string }>;
}

export function createEscortState(input: {
  cargo: number;
  durability?: number;
  wardLayers: number;
  playerHp: number;
  safeAt: number;
  threats: EscortThreat[];
}): EscortState {
  const cargo = Math.max(0, Math.trunc(input.cargo));
  const sorted = [...input.threats].sort((a, b) => a.at - b.at);
  return {
    initialCargo: cargo,
    cargo,
    lost: 0,
    durability: Math.max(1, Math.trunc(input.durability ?? 2)),
    wardLayers: Math.max(0, Math.trunc(input.wardLayers)),
    playerHp: Math.max(0, Math.trunc(input.playerHp)),
    safeAt: Math.max(0, Math.trunc(input.safeAt)),
    clock: 0,
    threats: sorted,
    threatIndex: 0,
    status: cargo <= 0 ? 'cargo_lost' : input.playerHp <= 0 ? 'dead' : 'ongoing',
    history: [],
  };
}

/** 构造 §5.9 默认评审局：甲局（先轻 12 后重 30）或乙局（先重 30 后轻 12）。 */
export function createEscortPuzzle(variant: 'A' | 'B'): EscortState {
  return createEscortState({
    cargo: 2,
    durability: 2,
    wardLayers: 1,
    playerHp: 86,
    safeAt: 24,
    threats:
      variant === 'A'
        ? [
            { at: 10, damage: 12, label: '轻击' },
            { at: 20, damage: 30, label: '重击' },
          ]
        : [
            { at: 10, damage: 30, label: '重击' },
            { at: 20, damage: 12, label: '轻击' },
          ],
  });
}

function finalizeIfDone(state: EscortState): EscortState {
  if (state.playerHp <= 0) return { ...state, status: 'dead' };
  if (state.cargo <= 0) return { ...state, status: 'cargo_lost' };
  if (state.threatIndex >= state.threats.length) {
    return {
      ...state,
      clock: Math.max(state.clock, state.safeAt),
      status: state.cargo >= state.initialCargo ? 'arrived_full' : 'arrived_partial',
    };
  }
  return state;
}

/** 对当前下一个指定威胁执行一次 2 拍决定（ward / bodyguard / wait）。 */
export function stepEscort(current: EscortState, action: EscortAction): EscortState {
  if (current.status !== 'ongoing') return current;
  const threat = current.threats[current.threatIndex];
  if (!threat) return finalizeIfDone(current);

  const next: EscortState = {
    ...current,
    clock: threat.at,
    threatIndex: current.threatIndex + 1,
    history: [...current.history],
  };

  if (action === 'ward') {
    if (next.wardLayers < 1) {
      // 护印已尽时不可白挡，按放弃保护结算并记录原因。
      const drop = Math.min(next.cargo, Math.ceil(next.initialCargo / 2));
      next.durability = Math.max(0, next.durability - 1);
      next.cargo -= drop;
      next.lost += drop;
      next.history.push({ at: threat.at, action, note: `护印已尽，损失 ${drop} 份药材` });
    } else {
      next.wardLayers -= 1;
      next.history.push({ at: threat.at, action, note: `启用护印挡下「${threat.label}」` });
    }
  } else if (action === 'bodyguard') {
    next.playerHp = Math.max(0, next.playerHp - threat.damage);
    next.history.push({
      at: threat.at,
      action,
      note: `替箱承击，气血 -${threat.damage}（余 ${next.playerHp}）`,
    });
  } else {
    const drop = Math.min(next.cargo, Math.ceil(next.initialCargo / 2));
    next.durability = Math.max(0, next.durability - 1);
    next.cargo -= drop;
    next.lost += drop;
    next.history.push({ at: threat.at, action, note: `放弃保护，损失 ${drop} 份药材` });
  }

  return finalizeIfDone(next);
}
