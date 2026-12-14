import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { log, n, rec, set, v, vn } from './base.ts';

/**
 * 二周目道痕传承（Feat-5C · 方向七）。
 *
 * 上一世结局由 web 端写入本机 `wendao.inheritance.v1`，新一世创角后调用
 * `do_inherit claim` 领取；core 只认「一世一次」，不读取本机存储，也不新增域键。
 * 传承只给道痕（悟性/声望），不携带旧档资源与修为。
 */

export interface InheritanceMark {
  ending: string;
  name: string;
  at: number;
}

export function inheritanceOf(view: Record<string, unknown>): InheritanceMark | null {
  const raw = rec(rec(view.flags).inheritanceMark);
  const ending = String(raw.ending ?? '').trim();
  if (!ending) return null;
  return {
    ending,
    name: String(raw.name ?? '无名').trim() || '无名',
    at: Math.max(0, n(raw.at)),
  };
}

export function claimInheritance(ctx: CmdCtx, ending: string, name: string): void {
  if (inheritanceOf(v(ctx))) throw new CoreError('COMMAND_PRECONDITION', '这一世已经承过前世道痕');
  const cleanEnding = ending.trim().slice(0, 24);
  if (!cleanEnding) throw new CoreError('COMMAND_PRECONDITION', '前世结局缺失，无法传承');
  const flags = rec(v(ctx).flags);
  flags.inheritanceMark = {
    ending: cleanEnding,
    name: name.trim().slice(0, 24) || '无名',
    at: ctx.s.meta.turn,
  };
  set(ctx, 'flags', flags);
  set(ctx, 'insightXp', vn(ctx, 'insightXp') + 10);
  set(ctx, 'fame', vn(ctx, 'fame') + 5);
  log(
    ctx,
    `前世道痕入体：${cleanEnding} · ${String(rec(flags.inheritanceMark).name)}。悟性 +10，声望 +5。`,
    'good',
    'story',
  );
}
