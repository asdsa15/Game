/**
 * W7-2 信仰天劫三型（神道方案 §六·三）。
 * 骨架复用 TRIB_LAYERS 口径：天劫强度 = 基础 × 怨念系数 × (1 − 正祀减免)，
 * 三型分别是 怨念天劫（逾期哗变）/ 斩念天劫（主动直面执念）/ 飞升天劫（神性满档）。
 * 本文件只算与结算，不改既有破境渡劫（break-xian）通道。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { clamp, log, n, rec, set, v, vn } from './base.ts';
import { shenxingRows } from './shenxing.ts';
import { requireCultivate } from '../state/cultivate.ts';

export const SHEN_TRIB = {
  /** 怨念满额线（愿债逾期累计，`settleVowMonth` 每次 +ceil(debt/2)）。 */
  resentmentFull: 10,
  /** 怨念每点给天劫加的强度。 */
  resentmentStep: 0.06,
  /** 正祀减免：虔诚 ≥ 1.2 视为正祀。 */
  pietyLine: 1.2,
  orthodoxRelief: 0.15,
  /** 飞升成功基准，强度越高越难。 */
  ascendBase: 0.7,
  ascendSlope: 0.25,
  /** 斩念成功基准。 */
  heartBase: 0.55,
} as const;

export type ShenTribKind = 'ascend' | 'resentment' | 'heart';

/** 天劫强度：基础 1 × 怨念系数 × (1 − 正祀减免)。 */
export function shenTribMul(ctx: CmdCtx): number {
  const resentment = Math.max(0, n(v(ctx).resentment));
  const piety = vn(ctx, 'piety', 1);
  const relief = piety >= SHEN_TRIB.pietyLine ? SHEN_TRIB.orthodoxRelief : 0;
  return (1 + Math.min(SHEN_TRIB.resentmentFull, resentment) * SHEN_TRIB.resentmentStep) * (1 - relief);
}

/** 神性是否已满档（SHENXING_TIERS 末档，旧档按 0 视为未满）。 */
export function shenxingFull(ctx: CmdCtx): boolean {
  const rows = shenxingRows(ctx);
  if (!rows.length) return false;
  return n(v(ctx).shenxing, 0) >= rows.length - 1;
}

/** 当前已到哪一型天劫（可同时有怨念与飞升，先报怨念）。 */
export function shenTribDue(ctx: CmdCtx): ShenTribKind | null {
  if (n(v(ctx).resentment) >= SHEN_TRIB.resentmentFull) return 'resentment';
  if (shenxingFull(ctx)) return 'ascend';
  return null;
}

/** 斩念天劫可主动请劫：至少要有香火与执念（怨念或愿债）才谈得上直面。 */
export function heartTribReady(ctx: CmdCtx): boolean {
  return n(v(ctx).resentment) > 0 || vn(ctx, 'vowDebt', 0) > 0;
}

/**
 * 破境并入：神道玩家破境时，若已到天劫，由神道天劫接管本次天劫。
 *
 * 只回「怨念」（信众哗变）与「斩念」（直面执念）；飞升（`ascend`）**不并入**——
 * 它成功即置 `shenge` 结局，塞进破境链中途会把"破境成功"变成"游戏结束"。
 * 飞升仍走独立入口 `do_shentrib ascend`。
 */
export function shenBreakTribKind(ctx: CmdCtx): 'resentment' | 'heart' | null {
  const c = requireCultivate(ctx.s);
  if (c.cultivation === 'xian') return null;
  if (n(v(ctx).resentment) >= SHEN_TRIB.resentmentFull) return 'resentment';
  if (heartTribReady(ctx)) return 'heart';
  return null;
}

/** 破境结算时调用：本次天劫若带 `shen` 标记，落地对应神道天劫。 */
export function settleShenBreakTrib(ctx: CmdCtx, trib: unknown): void {
  const kind = rec(trib).shen;
  if (kind !== 'resentment' && kind !== 'heart') return;
  faceShenTrib(ctx, kind);
}

/** 斩念成功加成：功德越高，越压得住执念。 */
function heartChance(ctx: CmdCtx): number {
  return clamp(SHEN_TRIB.heartBase + Math.min(0.3, vn(ctx, 'merit') / 1000), 0.2, 0.85);
}

export interface ShenTribResult {
  kind: ShenTribKind;
  ok: boolean;
  lines: string[];
}

/** 结算一次信仰天劫。飞升成功即置 shenge 结局（由调用方判 phase）。 */
export function faceShenTrib(ctx: CmdCtx, kind: ShenTribKind): ShenTribResult {
  const mul = shenTribMul(ctx);
  const incense = vn(ctx, 'xianghuo');

  if (kind === 'resentment') {
    if (n(v(ctx).resentment) < SHEN_TRIB.resentmentFull)
      throw new CoreError('COMMAND_PRECONDITION', '怨念未满，尚无哗变之劫');
    const broken = Math.max(1, Math.round(mul));
    set(ctx, 'templeBroken', n(v(ctx).templeBroken) + broken);
    set(ctx, 'xianghuo', Math.max(0, Math.round(incense * 0.85)));
    set(ctx, 'karma', vn(ctx, 'karma') + Math.round(20 * mul));
    set(ctx, 'resentment', Math.floor(n(v(ctx).resentment) / 2));
    log(
      ctx,
      `信众哗变：${broken} 处庙宇连环受损，香火散了一成五，业力浮起。怨念压回半程。`,
      'danger',
      'story',
    );
    return { kind, ok: false, lines: [`${broken} 处庙宇受损`] };
  }

  if (kind === 'heart') {
    if (!heartTribReady(ctx))
      throw new CoreError('COMMAND_PRECONDITION', '心无执念，请不出斩念之劫');
    const chance = heartChance(ctx);
    if (ctx.rng.next() < chance) {
      set(ctx, 'miaoSites', n(v(ctx).miaoSites) + 1);
      set(ctx, 'resentment', Math.max(0, n(v(ctx).resentment) - 2));
      log(ctx, '斩念既过：心魔退去，庙址又拓出一格，执念轻了两分。', 'good', 'story');
      return { kind, ok: true, lines: ['庙址 +1'] };
    }
    set(ctx, 'xianghuo', Math.max(0, Math.round(incense * 0.7)));
    log(ctx, '斩念未过：心魔反噬，香火散了三成。', 'danger', 'story');
    return { kind, ok: false, lines: ['香火散三成'] };
  }

  // 飞升天劫
  if (!shenxingFull(ctx))
    throw new CoreError('COMMAND_PRECONDITION', '神性未满，飞升之劫不降');
  const chance = clamp(SHEN_TRIB.ascendBase - (mul - 1) * SHEN_TRIB.ascendSlope, 0.15, 0.85);
  if (ctx.rng.next() < chance) {
    set(ctx, 'endingId', 'shenge');
    ctx.s.meta.phase = 'over';
    set(ctx, 'combat', null);
    set(
      ctx,
      'deathReason',
      '神性满百，飞升天劫渡过。你不再坐于庙中，而化为这一界的天光。',
    );
    log(ctx, '飞升天劫渡过——神格飞升。', 'good', 'story');
    return { kind, ok: true, lines: ['神格飞升'] };
  }
  set(ctx, 'shenxing', 0);
  set(ctx, 'xianghuo', Math.max(0, Math.round(incense * 0.7)));
  set(ctx, 'resentment', n(v(ctx).resentment) + 2);
  log(
    ctx,
    '飞升天劫未过：神性清空重计，香火散了三成，庙中灯火暗了一夜。',
    'danger',
    'story',
  );
  return { kind, ok: false, lines: ['神性清空'] };
}