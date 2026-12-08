import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { gameView } from '../state/view.ts';
import { applyEffect, hasEffect } from './combat-effect-state.ts';
import { nextIntent } from './combat-intent.ts';

export function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'combat' });
}
function table<T>(ctx: CmdCtx, key: string): T[] {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as T[]) : [];
}
export function warBeast(view: Record<string, unknown>): Record<string, unknown> | null {
  const list = arr(view.barn);
  if (!list.length) return null;
  return rec(list[clamp(Math.trunc(num(view.warBeast)), 0, list.length - 1)]);
}
function beastTier(ctx: CmdCtx, bond: number): Record<string, unknown> {
  const rows = table<Record<string, unknown>>(ctx, 'BEAST_BOND');
  let tier = rec(rows[0]);
  for (const row of rows) if (bond >= num(row.min)) tier = row;
  return tier;
}
export function beastPower(ctx: CmdCtx): number {
  const view = gameView(ctx.s);
  let power = clamp(num(view.beastPower, 1), 0.5, num(rec(ctx.c.BEAST_CARE).powerCap, 1.8));
  // 灵兽六类：斗兽主攻伐，战力 +15%。其余定位由面板/后续规则消费。
  if (String(warBeast(view)?.cls ?? '') === 'combat') power *= 1.15;
  return power;
}
export function beastAttackBonus(ctx: CmdCtx): number {
  const beast = warBeast(gameView(ctx.s));
  if (!beast || num(beast.bond) < 0) return 0;
  const stock = rec(
    table<Record<string, unknown>>(ctx, 'BEAST_STOCK').find((row) => row.id === beast.id),
  );
  const trust = clamp(0.5 + num(beastTier(ctx, num(beast.bond)).guard) * 0.6, 0.5, 1);
  return Math.max(0, num(stock.atk, 1) * beastPower(ctx) * trust - 1);
}
export function companionMaintenanceCosts(
  view: Record<string, unknown>,
): { name: string; stones: number; xianghuo?: number }[] {
  const costs: { name: string; stones: number; xianghuo?: number }[] = [];
  const benming = rec(view.benming);
  if (num(benming.tier) >= 2)
    costs.push({
      name: `本命温养 · ${String(benming.name ?? '本命法器')}`,
      stones: num(benming.tier) >= 4 ? 12 : num(benming.tier) >= 3 ? 8 : 6,
    });
  if (view.beastOfficer) costs.push({ name: '兽官俸禄', stones: 0, xianghuo: 10 });
  return costs;
}
export function settleCompanionsMonth(ctx: CmdCtx): void {
  const view = gameView(ctx.s);
  const benming = rec(view.benming);
  if (num(benming.dmg) >= 80) {
    const bite = Math.max(1, Math.round(num(view.hpMax) * 0.05));
    view.hp = Math.max(1, num(view.hp) - bite);
    log(ctx, `本命器身裂纹声声作响，气血倒流 −${bite}。`, 'danger');
  }
  const list = arr(view.barn);
  const index = clamp(Math.trunc(num(view.warBeast)), 0, Math.max(0, list.length - 1));
  const beast = rec(list[index]);
  if (!beast.id) return;
  if (view.beastOfficer) beast.bond = clamp(num(beast.bond) + 1, -99, 100);
  const hungry = Math.max(0, ctx.s.meta.turn - num(view.beastFedMonth) - 1);
  if (hungry >= 1) {
    beast.bond = clamp(num(beast.bond) - hungry, -99, 100);
    if (hungry === 1) log(ctx, `${String(beast.name ?? '灵兽')}两天没吃到东西了。`);
  }
  if (hungry >= 2 && ctx.rng.next() < 0.2 + 0.15 * hungry) {
    list.splice(index, 1);
    view.barn = list;
    view.warBeast = 0;
    view.yaoshou = list.length > 0;
    log(ctx, `${String(beast.name ?? '灵兽')}走了。没有回头，也没有留话。`, 'danger');
    return;
  }
  if (hungry >= 2)
    log(ctx, `${String(beast.name ?? '灵兽')}瘦了一圈，眼神里有别的东西。`, 'danger');
}
export function deployCompanions(ctx: CmdCtx, combat: CombatState): void {
  const view = gameView(ctx.s);
  const beast = warBeast(view);
  if (beast && num(beast.bond) >= 0) {
    const stock = rec(
      table<Record<string, unknown>>(ctx, 'BEAST_STOCK').find((row) => row.id === beast.id),
    );
    const hpMax = Math.max(20, Math.round(30 + num(stock.hp, 1) * 25 * beastPower(ctx)));
    combat.beast = { name: beast.name, el: beast.el, hp: hpMax, hpMax };
    log(ctx, `${String(beast.name ?? '灵兽')}绕到你身侧，压低了身子。`);
  }
  const benming = rec(view.benming);
  if (benming.form === 'mirror')
    applyEffect(ctx, combat, 'me', { type: 'observed', source: 'benming', value: 1 });
}
export interface CompanionResult {
  damage: number;
  note: string;
}
export function companionAction(
  ctx: CmdCtx,
  combat: CombatState,
  action: string,
): CompanionResult | null {
  const view = gameView(ctx.s);
  const beast = warBeast(view);
  if (action.startsWith('beast_')) {
    const field = rec(combat.beast);
    if (!beast || !beast.id || num(field.hp) <= 0) return null;
    const stock = rec(
      table<Record<string, unknown>>(ctx, 'BEAST_STOCK').find((row) => row.id === beast.id),
    );
    if (action === 'beast_guard') {
      combat.beastGuard = 1;
      return { damage: 0, note: `${String(field.name ?? '灵兽')}压低身子，盯住对方的手腕` };
    }
    const tier = beastTier(ctx, num(beast.bond));
    if (ctx.rng.next() >= 0.55 + num(tier.guard) * 0.5)
      return { damage: 0, note: `${String(field.name ?? '灵兽')}看了你一眼，没动——它还没那么认你` };
    if (action === 'beast_skill' && (beastPower(ctx) < 1.5 || num(beast.bond) < 60)) return null;
    let damage = Math.round(
      num(combat.foe?.hpMax) *
        0.14 *
        num(stock.atk, 1) *
        beastPower(ctx) *
        (0.9 + ctx.rng.next() * 0.2),
    );
    if (action === 'beast_skill') {
      const cost = Math.round(num(field.hpMax) * 0.1);
      field.hp = Math.max(0, num(field.hp) - cost);
      combat.beast = field;
      damage = Math.round(damage * 1.5);
      return {
        damage,
        note: `${String(field.name ?? '灵兽')}显出半截真身，一击如山倾（兽 −${cost}）`,
      };
    }
    return { damage, note: `${String(field.name ?? '灵兽')}扑咬其面门` };
  }
  if (action === 'bm_pre') {
    const benming = rec(view.benming);
    if (!benming.form || num(benming.tier) < 3 || combat.bmPreUsed) return null;
    combat.bmPreUsed = true;
    combat.bmVeil = 1;
    return {
      damage: 0,
      note: `${String(benming.name ?? '本命法器')}出鞘悬于身前，挡下一击（器损 +18）`,
    };
  }
  if (action !== 'bm_skill') return null;
  const benming = rec(view.benming);
  const form = rec(
    table<Record<string, unknown>>(ctx, 'NATAL_FORMS').find((row) => row.id === benming.form),
  );
  if (!benming.form || num(benming.tier) < 2 || num(benming.dmg) >= 80) return null;
  const cost = num(form.skillCost, 12);
  if (num(view.mp) < cost) return null;
  view.mp = num(view.mp) - cost;
  benming.dmg = num(benming.dmg) + 6;
  benming.skillsUsed = num(benming.skillsUsed) + 1;
  view.benming = benming;
  let damage = 0;
  let note = '';
  if (benming.form === 'sword') {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.18) * (0.9 + ctx.rng.next() * 0.2),
    );
    if (hasEffect(combat, 'foe', 'mark')) damage = Math.round(damage * 1.15);
    note = '剑魄斩，光如匹练';
  } else if (benming.form === 'seal') {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.1) * (0.9 + ctx.rng.next() * 0.2),
    );
    const intent = nextIntent(combat);
    if (intent?.type === 'charge' && intent.interruptible) {
      applyEffect(ctx, combat, 'foe', { type: 'interrupt', source: 'bm_skill' });
      note = '镇岳印打断其蓄力！';
    } else {
      applyEffect(ctx, combat, 'foe', { type: 'weaken', turns: 2 });
      note = '镇岳印压下其势（压制 2 回合）';
    }
  } else if (benming.form === 'mirror') {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.06) * (0.9 + ctx.rng.next() * 0.2),
    );
    applyEffect(ctx, combat, 'me', { type: 'observed', source: 'bm_skill', value: 1 });
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 2 });
    note = '照影——破绽毕现（下一击无视卸力）';
  } else if (benming.form === 'bell') {
    applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.3 });
    note = '钟鸣护体，罩住周身（下次受击减伤 30%）';
  } else {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.12) * (0.9 + ctx.rng.next() * 0.2),
    );
    applyEffect(ctx, combat, 'foe', { type: 'burn', turns: 2, mul: 1, source: 'bm_skill' });
    note = '摄魂幡招来余焰（灼烧 2 回合）';
  }
  return { damage, note: `${note}（${String(benming.name ?? '本命')}）` };
}
export function companionGuard(ctx: CmdCtx, combat: CombatState, damage: number): boolean {
  const view = gameView(ctx.s);
  const field = rec(combat.beast);
  if (combat.beastGuard && num(field.hp) > 0) {
    combat.beastGuard = 0;
    const taken = Math.max(1, Math.round(damage * 0.5));
    field.hp = Math.max(0, num(field.hp) - taken);
    combat.beast = field;
    log(ctx, `${String(field.name ?? '灵兽')}替你挡下这一击（兽 −${taken}）。`, 'good');
    return true;
  }
  const benming = rec(view.benming);
  if (combat.bmVeil) {
    combat.bmVeil = 0;
    benming.dmg = num(benming.dmg) + 18;
    view.benming = benming;
    log(ctx, `${String(benming.name ?? '本命法器')}浮在身前，替你受了这一击（器损 +18）。`, 'good');
    return true;
  }
  if (!combat.beastDone) {
    const beast = warBeast(view);
    if (!beast || !beast.id) return false;
    combat.beastDone = true;
    const tier = beastTier(ctx, num(beast.bond));
    const roll = ctx.rng.next();
    if (roll < num(tier.guard)) {
      if (num(field.hp) > 0) {
        field.hp = Math.max(0, num(field.hp) - Math.max(1, Math.round(damage * 0.5)));
        combat.beast = field;
      }
      log(ctx, `${String(beast.name ?? '灵兽')}从斜里扑出来，替你挡了这一下。`, 'good');
      return true;
    }
    if (roll < num(tier.guard) + num(tier.bite)) {
      const bite = Math.max(1, Math.round(num(view.hpMax) * 0.06 * beastPower(ctx)));
      view.hp = Math.max(0, num(view.hp) - bite);
      log(
        ctx,
        `${String(beast.name ?? '灵兽')}忽然回头咬了你一口——它还没认你。气血 −${bite}`,
        'danger',
      );
      return true;
    }
  }
  return false;
}
