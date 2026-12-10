import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import type { DungeonRun } from '../state/dungeon.ts';
import { gameView } from '../state/view.ts';
import { clamp } from './cultivate.ts';
import { dungeonDefinitions, type DungeonRow } from './dungeon-rewards.ts';
import { arr, ledger, n, rec, set, vn } from './world.ts';

export interface EffectSpec {
  kind: string;
  amount?: number;
  percent: boolean;
  refId: string;
}

export const EFFECTS = new Set([
  'none',
  'stones',
  'hpLoss',
  'mpLoss',
  'hpHeal',
  'mpHeal',
  'material',
  'pill',
  'talisman',
  'relic',
  'gongfa',
  'book',
  'artifact',
  'disk',
  'recipe',
  'spirit',
  'insight',
  'beastBond',
  'natalXp',
  'fame',
  'merit',
  'karma',
  'clue',
  'combat',
  'boss',
  'retreat',
]);

export function effectSpec(option: DungeonRow): EffectSpec {
  const rawValue = option.effect;
  const raw =
    rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)
      ? (rawValue as DungeonRow)
      : {};
  const kind = String((typeof rawValue === 'string' ? rawValue : (raw.kind ?? raw.type)) || 'none');
  if (!EFFECTS.has(kind)) throw new CoreError('SAVE_STATE_INVALID', `未知秘境效果：${kind}`);
  const loot = option.loot;
  const lootRow =
    loot && typeof loot === 'object' && !Array.isArray(loot) ? (loot as DungeonRow) : {};
  const amountValue =
    raw.amount ?? raw.value ?? option.amount ?? option.value ?? lootRow.count ?? lootRow.amount;
  const amount = amountValue === undefined ? undefined : n(amountValue);
  const refValue =
    raw.refId ??
    raw.id ??
    option.refId ??
    lootRow.refId ??
    lootRow.id ??
    (typeof loot === 'string' ? loot : undefined);
  return {
    kind,
    amount,
    percent: raw.percent === true || option.percent === true || amount === undefined,
    refId: refValue === undefined ? '' : String(refValue),
  };
}

export function costEntries(cost: unknown): [string, number][] {
  if (cost === undefined || cost === null || cost === '') return [];
  if (typeof cost === 'number') return [['stones', cost]];
  if (typeof cost === 'string') {
    const match =
      /^(stones|hp|mp|xianghuo|merit|karma|fame|insightXp)\s*[:=]\s*(-?\d+(?:\.\d+)?)$/i.exec(
        cost.trim(),
      );
    if (match) return [[String(match[1]), Number(match[2])]];
    const amount = Number(cost);
    if (Number.isFinite(amount)) return [['stones', amount]];
    throw new CoreError('SAVE_STATE_INVALID', '秘境选项代价格式无效');
  }
  if (cost && typeof cost === 'object' && !Array.isArray(cost)) {
    return Object.entries(cost as DungeonRow).map(([key, value]) => [key, n(value)]);
  }
  throw new CoreError('SAVE_STATE_INVALID', '秘境选项代价格式无效');
}

export function canPay(ctx: CmdCtx, cost: unknown): boolean {
  return costEntries(cost).every(([key, amount]) => vn(ctx, key) >= Math.max(0, amount));
}

export function payCost(ctx: CmdCtx, cost: unknown): void {
  for (const [key, amount] of costEntries(cost)) {
    if (amount <= 0) continue;
    set(ctx, key, Math.max(0, vn(ctx, key) - amount));
    if (key === 'stones') ledger(ctx, 'out', '秘境开销', amount);
  }
}

export function conditionMet(ctx: CmdCtx, run: DungeonRun, option: DungeonRow): boolean {
  const required = option.requiresFlag ?? option.requireFlag;
  if (required !== undefined && !run.flags[String(required)]) return false;
  const condition = option.condition;
  if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
    for (const [key, value] of Object.entries(condition as DungeonRow)) {
      if (key === 'flag' && !run.flags[String(value)]) return false;
      if (key !== 'flag' && vn(ctx, key) < n(value)) return false;
    }
  }
  return true;
}

export function applyScalarEffect(ctx: CmdCtx, spec: EffectSpec): void {
  const view = gameView(ctx.s);
  const amount = spec.amount ?? 0;
  switch (spec.kind) {
    case 'stones':
      set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') + Math.trunc(amount)));
      if (amount > 0) ledger(ctx, 'in', '秘境所得', Math.trunc(amount));
      return;
    case 'hpLoss':
    case 'hpHeal': {
      const delta = spec.percent
        ? Math.round((vn(ctx, 'hpMax') * (amount || 10)) / 100)
        : Math.trunc(amount || 10);
      const next =
        spec.kind === 'hpLoss' ? vn(ctx, 'hp') - Math.abs(delta) : vn(ctx, 'hp') + Math.abs(delta);
      set(ctx, 'hp', clamp(next, spec.kind === 'hpLoss' ? 1 : 0, vn(ctx, 'hpMax')));
      return;
    }
    case 'mpLoss':
    case 'mpHeal': {
      const delta = spec.percent
        ? Math.round((vn(ctx, 'mpMax') * (amount || 10)) / 100)
        : Math.trunc(amount || 10);
      const next =
        spec.kind === 'mpLoss' ? vn(ctx, 'mp') - Math.abs(delta) : vn(ctx, 'mp') + Math.abs(delta);
      set(ctx, 'mp', clamp(next, 0, vn(ctx, 'mpMax')));
      return;
    }
    case 'insight': {
      const stats = rec(view.stats);
      stats.insight = clamp(n(stats.insight, 8) + Math.trunc(amount || 1), 1, 20);
      set(ctx, 'stats', stats);
      return;
    }
    case 'beastBond': {
      const gain = Math.trunc(amount || 1);
      set(ctx, 'beastBond', clamp(vn(ctx, 'beastBond') + gain, -99, 100));
      const barn = arr(view.barn).map(rec);
      const index = clamp(Math.trunc(vn(ctx, 'warBeast')), 0, Math.max(0, barn.length - 1));
      const beast = barn[index];
      if (beast) {
        beast.bond = clamp(n(beast.bond) + gain, -99, 100);
        set(ctx, 'barn', barn);
      }
      return;
    }
    case 'natalXp': {
      const gain = Math.trunc(amount || 1);
      const benming = rec(view.benming);
      if (benming.form) {
        benming.xp = clamp(n(benming.xp) + gain, 0, 100);
        set(ctx, 'benming', benming);
      } else {
        set(ctx, 'insightXp', vn(ctx, 'insightXp') + gain * 2);
      }
      return;
    }
    case 'fame':
    case 'merit':
    case 'karma':
      set(ctx, spec.kind, vn(ctx, spec.kind) + Math.trunc(amount || 1));
      return;
    case 'clue': {
      const known = rec(view.dungeonKnown);
      const target = spec.refId || dungeonDefinitions(ctx).find((row) => !known[row.id])?.id;
      if (target) known[target] = true;
      set(ctx, 'dungeonKnown', known);
      if (!target) set(ctx, 'insightXp', vn(ctx, 'insightXp') + 1);
      return;
    }
    default:
      return;
  }
}

export function entryConditionMet(ctx: CmdCtx, expression: unknown): boolean {
  const view = gameView(ctx.s);
  if (expression === undefined || expression === null || expression === '') return true;
  if (typeof expression === 'object' && !Array.isArray(expression)) {
    return Object.entries(rec(expression)).every(([key, value]) => {
      if (key === 'flag') {
        const flags = rec(view.flags);
        return (Array.isArray(value) ? value : [value]).every((id) => !!flags[String(id)]);
      }
      if (key === 'realm') return n(view.xRealm) >= n(value);
      if (key === 'origin')
        return String(rec(view.origin).id ?? view.origin ?? '') === String(value);
      return entryConditionMet(ctx, `${key}:${String(value)}`);
    });
  }
  if (Array.isArray(expression)) return expression.every((part) => entryConditionMet(ctx, part));
  if (typeof expression !== 'string') return false;
  const text = expression.trim();
  if (!text) return true;
  // 只解释受限的与/或/非表达式，不使用 eval。
  for (const token of ['||', '&&']) {
    const parts = text.split(token);
    if (parts.length > 1) {
      return parts
        .map((part) => entryConditionMet(ctx, part))
        .reduce((left, right) => (token === '&&' ? left && right : left || right));
    }
  }
  if (text.startsWith('!')) return !entryConditionMet(ctx, text.slice(1));
  if (text.startsWith('(') && text.endsWith(')')) return entryConditionMet(ctx, text.slice(1, -1));
  const match = /^(flag|realm|origin)\s*(:|=|>=|<=|>|<)\s*(.+)$/.exec(text);
  if (!match) throw new CoreError('SAVE_STATE_INVALID', `未知秘境解锁条件：${text}`);
  const [, kind, operator, raw] = match;
  const value = raw!.trim();
  if (kind === 'flag') return !!rec(view.flags)[value];
  if (kind === 'origin') return String(rec(view.origin).id ?? view.origin ?? '') === value;
  const threshold = /^(\d+)$/.exec(value);
  if (!threshold) throw new CoreError('SAVE_STATE_INVALID', `秘境境界条件无效：${text}`);
  const realm = n(view.xRealm);
  const required = Number(threshold[1]);
  if (operator === '>') return realm > required;
  if (operator === '<') return realm < required;
  if (operator === '<=') return realm <= required;
  if (operator === '=') return realm === required;
  return realm >= required;
}
