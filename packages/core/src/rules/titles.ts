import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { requireTitles } from '../state/titles.ts';
import { gameView } from '../state/view.ts';
import type { GameState } from '../state/types.ts';
import { normalizeTitleBonus, wornTitleBonuses } from './bonus.ts';
import { stableStringify } from '../engine/hash.ts';

export const TITLE_CONDITION_TYPES = [
  'achieve',
  'fate',
  'ending',
  'realm',
  'craft',
  'fame',
  'kill',
  'age',
] as const;
export type TitleConditionType = (typeof TITLE_CONDITION_TYPES)[number];

export interface TitleDefinition {
  id: string;
  name: string;
  desc: string;
  cond: {
    type: TitleConditionType;
    ref?: string;
    n?: number;
  };
  bonus?: {
    kind: 'life_max' | 'power' | 'craft_speed' | 'tianyi';
    ref?: string;
    pct?: number;
    flat?: number;
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function titleDefinitions(ctx: CmdCtx): TitleDefinition[] {
  const raw = ctx.c.TITLES;
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object'
      ? Object.entries(raw).map(([id, value]) => ({ id, ...record(value) }))
      : [];
  const out: TitleDefinition[] = [];
  for (const value of rows) {
    const row = record(value);
    const id = String(row.id ?? '');
    const cond = record(row.condition ?? row.cond);
    const target = cond.target ?? cond.ref;
    const threshold = cond.value ?? cond.n;
    if (!id || !TITLE_CONDITION_TYPES.includes(cond.type as TitleConditionType)) continue;
    const bonus = normalizeTitleBonus(row);
    out.push({
      id,
      name: String(row.name ?? id),
      desc: String(row.desc ?? ''),
      cond: {
        type: cond.type as TitleConditionType,
        ...(typeof target === 'string' ? { ref: target } : {}),
        ...(typeof threshold === 'number' && Number.isFinite(threshold) ? { n: threshold } : {}),
      },
      ...(bonus ? { bonus } : {}),
    });
  }
  return out;
}

/** 内容表里是否有可参与授予的称号定义；空表时 apply 不必做任何探测。 */
export function hasTitleContent(ctx: CmdCtx): boolean {
  const raw = ctx.c.TITLES;
  return Array.isArray(raw)
    ? raw.length > 0
    : !!raw && typeof raw === 'object' && Object.keys(raw).length > 0;
}

/**
 * 称号条件只读取这些字段；用它们做小型指纹，替代 apply 出口的全量状态 hash。
 * 新增称号条件类型时必须同步这里，详见 titleConditionMet。
 */
export function titleInputsFingerprint(state: GameState): string {
  const view = gameView(state);
  const cultivate = state.domains.cultivate as Record<string, unknown> | undefined;
  return stableStringify({
    ach: view.ach,
    fate: view.fate,
    flags: view.flags ?? null,
    logSeq: view.logSeq ?? 0,
    fatePoints: view.fatePoints ?? view.fate_points ?? null,
    endingId: view.endingId ?? null,
    craft: view.craft ?? null,
    craftLv: view.craftLv ?? null,
    fame: view.fame ?? null,
    tally: view.tally ?? null,
    cultivate: cultivate
      ? { xRealm: cultivate.xRealm, pillar: cultivate.pillar, age: cultivate.age }
      : null,
  });
}

function conditionValue(
  ctx: CmdCtx,
  type: TitleConditionType,
  ref: string | undefined,
  n: number,
): boolean {
  const view = gameView(ctx.s);
  const cultivate = ctx.s.domains.cultivate ? requireCultivate(ctx.s) : undefined;
  switch (type) {
    case 'achieve': {
      if (!ref) return false;
      const value = record(view.ach)[ref];
      return typeof value === 'boolean' ? value : number(value) >= n;
    }
    case 'fate': {
      if (!ref) return false;
      if (ref !== 'fate_points') return record(view.fate).id === ref;
      const fate = record(view.fate);
      const points = number(
        view.fatePoints ??
          view.fate_points ??
          fate.points ??
          fate.fatePoints ??
          record(view.tally).fatePoints,
      );
      return points >= n;
    }
    case 'ending':
      return !!ref && view.endingId === ref;
    case 'realm': {
      if (!cultivate) return false;
      const realmKeys = ['taixi', 'lianqi', 'zhuji', 'zifu', 'jindan', 'daotai'];
      const keyedRealm = ref ? realmKeys.indexOf(ref) : -1;
      if (keyedRealm >= 0) return cultivate.xRealm >= keyedRealm;
      const target = n || Number(ref ?? 0);
      if (ref === 'shen') return cultivate.pillar >= target;
      if (ref === 'xian') return cultivate.xRealm >= target;
      return cultivate.xRealm >= target;
    }
    case 'craft':
      return (
        !!ref && (number(record(view.craftLv)[ref]) >= n || number(record(view.craft)[ref]) >= n)
      );
    case 'fame':
      return number(view.fame) >= n;
    case 'kill':
      return number(record(view.tally).kill) >= n;
    case 'age':
      return !!cultivate && cultivate.age >= n;
  }
}

export function titleConditionMet(ctx: CmdCtx, title: TitleDefinition): boolean {
  return conditionValue(ctx, title.cond.type, title.cond.ref, title.cond.n ?? 1);
}

/** 命令成功后的纯结算钩子；只追加未拥有称号，不递归调用命令。 */
export function refreshTitles(ctx: CmdCtx): string[] {
  if (!Array.isArray(ctx.c.TITLES) && (!ctx.c.TITLES || typeof ctx.c.TITLES !== 'object'))
    return [];
  const definitions = titleDefinitions(ctx);
  if (!definitions.length) return [];
  const titles = requireTitles(ctx.s);
  const owned = new Set(titles.owned);
  const granted: string[] = [];
  for (const title of definitions) {
    if (owned.has(title.id) || !titleConditionMet(ctx, title)) continue;
    owned.add(title.id);
    granted.push(title.id);
  }
  if (!granted.length) return [];
  titles.owned = [...owned];
  const meta = ctx.s.domains.meta as Record<string, unknown>;
  meta.titles = titles;
  for (const id of granted) {
    const title = definitions.find((item) => item.id === id)!;
    ctx.emit({ type: 'notice', text: `获得称号「${title.name}」`, cls: 'good' });
  }
  return granted;
}

export function cmdTitleWear(ctx: CmdCtx, id: string): void {
  const titles = requireTitles(ctx.s);
  const title = titleDefinitions(ctx).find((item) => item.id === id);
  if (!title) throw new CoreError('COMMAND_PRECONDITION', '称号不存在');
  if (!titles.owned.includes(id)) throw new CoreError('COMMAND_PRECONDITION', '尚未获得此称号');
  if (titles.worn === id) return;
  const cultivate = ctx.s.domains.cultivate ? requireCultivate(ctx.s) : undefined;
  if (cultivate && cultivate.lifeMax > 0) {
    const before = wornTitleBonuses(ctx, titles.worn).life_max;
    const after = wornTitleBonuses(ctx, id).life_max;
    const beforeMul = Math.max(0, 1 + before.pct);
    const base = cultivate.lifeMax / beforeMul - before.flat;
    cultivate.lifeMax = Math.max(20, (base + after.flat) * Math.max(0, 1 + after.pct));
  }
  titles.worn = id;
  const meta = ctx.s.domains.meta as Record<string, unknown>;
  meta.titles = titles;
  ctx.emit({ type: 'log', text: `佩戴称号「${title.name}」。`, cls: 'good', cat: 'misc' });
}
