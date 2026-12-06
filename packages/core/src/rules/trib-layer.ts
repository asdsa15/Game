/**
 * 劫层（F20）：同一次天劫里的**逐层加码**。
 *
 * 与既有天劫结算的关系写死为【叠加】，不是替代：
 * - `TRIBULATION` 仍决定这次考验什么（道心 / 气海 / 神器 / 肉身 / 恩义）、失败代价与文案；
 * - `TRIB_LAYERS` 只决定"第几层、加多少难度、过关给什么补偿"。
 *
 * 为什么不做成替代：天劫结算已经绑在 `break-xian` 的成败链上（`tribFailPenalty` 里有
 * 五种专属惩罚，每种都写到具体字段），替换掉等于重写整套破境；而劫层要解决的只是
 * "一次天劫太扁平、只有一次判定"的问题。叠加能保住既有 golden 基线。
 *
 * 层数不存档：由已完成破境次数（`tally.breakCount`）推导，纯函数、可重放。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';
import { clamp } from './base.ts';
import { table } from './base.ts';
import { log, n, rec, set, v, vn } from './world.ts';

type Row = Record<string, unknown>;

export interface TribLayer {
  id: string;
  name: string;
  rank: number;
  trib: string;
  /** 该层失败时，在既有失败惩罚之上**额外**扣的修为比例（0.05 = 5%）。 */
  failMul: number;
  reward: { kind: string; refId: string; count: number };
  text: string;
}

export interface TribLayerView {
  trib: string;
  /** 本次天劫一共有几层。 */
  total: number;
  /** 当前进行到第几层（1 起）。 */
  current: number;
  layers: TribLayer[];
  /** 当前层。 */
  layer: TribLayer | null;
}

/** 劫层的上限：任何 trib 最多三层，多写的层不参与结算（写死防止内容表失控）。 */
export const TRIB_LAYER_MAX = 3;
/** 每层额外扣的修为上限，避免叠出"一次天劫修为止损一半"。 */
export const TRIB_LAYER_FAIL_CAP = 0.5;

export function tribLayerDefinitions(ctx: CmdCtx): TribLayer[] {
  return table<TribLayer[]>(ctx, 'TRIB_LAYERS');
}

/** 当前进行到第几层：按已完成破境次数取模，最后一次永远是最高层（收尾感）。 */
export function currentLayerRank(completed: number, total: number): number {
  if (total <= 0) return 0;
  const safeTotal = Math.min(total, TRIB_LAYER_MAX);
  const count = Math.max(0, Math.trunc(completed));
  // 第 1 次破境走第 1 层，第 2 次第 2 层，第 3 次第 3 层，之后每到第 3 次收在最上层。
  return clamp((count % safeTotal) + 1, 1, safeTotal);
}

/** 只读视图：前端直接读 state + content，不经 CmdCtx（对标 getTrialInfo）。 */
export function getTribLayerInfo(
  state: GameState,
  tribId: unknown,
  content: Readonly<Record<string, unknown>> = {},
): TribLayerView {
  const id = String(tribId ?? '');
  const rows = Array.isArray(content.TRIB_LAYERS) ? (content.TRIB_LAYERS as TribLayer[]) : [];
  const layers = rows
    .filter((row) => row.trib === id && row.rank >= 1 && row.rank <= TRIB_LAYER_MAX)
    .sort((a, b) => a.rank - b.rank);
  if (!layers.length) return { trib: id, total: 0, current: 0, layers: [], layer: null };
  const view = gameView(state) as Record<string, unknown>;
  const completed = n(rec(view.tally).breakCount);
  const current = currentLayerRank(completed, layers.length);
  return {
    trib: id,
    total: layers.length,
    current,
    layers,
    layer: layers.find((row) => row.rank === current) ?? layers[0]!,
  };
}

/**
 * 劫层失败时在既有惩罚之上**额外**扣的修为。
 *
 * 返回实际扣除的点数（整数），并在有扣除时记一条日志——静默扣数值最招人恨。
 * 不改 `tribFailPenalty` 的既有行为：本函数只在它之后调用。
 */
export function applyTribLayerPenalty(ctx: CmdCtx, tribId: unknown): number {
  const info = getTribLayerInfo(ctx.s, tribId, ctx.c as Record<string, unknown>);
  const layer = info.layer;
  if (!layer) return 0;
  const raw = vn(ctx, 'xiuwei');
  if (raw <= 0) return 0;
  const ratio = clamp(n(layer.failMul), 0, TRIB_LAYER_FAIL_PENALTY_MAX);
  const loss = Math.min(raw, Math.max(1, Math.round(raw * ratio)));
  set(ctx, 'xiuwei', raw - loss);
  log(ctx, `${layer.name}未过：修为再削 ${loss}。`, 'danger', 'combat');
  return loss;
}

/** 与 TRIB_LAYER_FAIL_CAP 同义，导出给内容校验用（两处上限必须一致）。 */
export const TRIB_LAYER_FAIL_PENALTY_MAX = TRIB_LAYER_FAIL_CAP;

/** 劫层过关的补偿：走既有 applyEffect 之外的最小集合，不引新货币。 */
export function grantTribLayerReward(ctx: CmdCtx, tribId: unknown): string | null {
  const info = getTribLayerInfo(ctx.s, tribId, ctx.c as Record<string, unknown>);
  const layer = info.layer;
  if (!layer) return null;
  const count = Math.max(1, Math.trunc(n(layer.reward.count, 1)));
  if (layer.reward.kind === 'stones') {
    set(ctx, 'stones', vn(ctx, 'stones') + count);
    return `${layer.name}既过，得灵石 ${count}`;
  }
  return null;
}

/** 破境成功时记一层：劫层进度由这个计数推导（纯派生，不存额外字段）。 */
export function recordTribLayerPass(ctx: CmdCtx): void {
  const tally = rec(v(ctx).tally);
  tally.breakCount = n(tally.breakCount) + 1;
  set(ctx, 'tally', tally);
}

export type { Row as TribLayerRow };
