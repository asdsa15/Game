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
  // W6-2 兽阵：阵位齐备才给加成，避免空阵白拿收益。
  const formation = beastFormationBonus(ctx);
  if (formation > 0) power *= 1 + formation;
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
    // 显化态要带上 id/evol：W4-4 的三阶被动（狐火/崩山/引雷）靠这两个字段判定。
    combat.beast = {
      id: beast.id,
      evol: beastEvolStage(beast),
      name: beast.name,
      el: beast.el,
      hp: hpMax,
      hpMax,
    };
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
  const path = String(benming.path ?? '');
  let damage = 0;
  let note = '';
  if (benming.form === 'sword') {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.18) * (0.9 + ctx.rng.next() * 0.2),
    );
    if (hasEffect(combat, 'foe', 'mark')) damage = Math.round(damage * 1.15);
    note = '剑魄斩，光如匹练';
    if (path === 'blade') {
      if (hasEffect(combat, 'foe', 'mark')) damage = Math.round(damage * 1.15);
      note = '剑魄斩·裂——顺着破绽再进一寸';
    } else if (path === 'swift') {
      damage = Math.round(damage * 1.1);
      benming.dmg = num(benming.dmg) + 4;
      view.benming = benming;
      note = '剑魄斩·追——三剑连缀，器身也吃了力';
    } else if (path === 'ward') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.2 });
      note = '剑幕横起，格住来势';
    }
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
    if (path === 'guard') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.25 });
      note = '镇岳印护身，罩下一层山影';
    } else if (path === 'forbid') {
      applyEffect(ctx, combat, 'foe', { type: 'weaken', turns: 3 });
      note = '镇岳印·禁——封住其气机（压制 3 回合）';
    } else if (path === 'zhen') {
      note = '镇岳印·断——正压在其起手处';
    }
  } else if (benming.form === 'mirror') {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.06) * (0.9 + ctx.rng.next() * 0.2),
    );
    applyEffect(ctx, combat, 'me', { type: 'observed', source: 'bm_skill', value: 1 });
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 2 });
    note = '照影——破绽毕现（下一击无视卸力）';
    if (path === 'rebound') {
      damage = Math.round(damage * 1.2);
      note = '照影·反——借其力还其身';
    } else if (path === 'hide') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.3 });
      note = '照影·藏——镜中留下一个替身';
    } else if (path === 'reflect') {
      note = '照影·明——纤毫毕现，标记更牢';
    }
  } else if (benming.form === 'bell') {
    applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.3 });
    note = '钟鸣护体，罩住周身（下次受击减伤 30%）';
    if (path === 'firm') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.25 });
      note = '钟鸣·固——常驻一层厚壁';
    } else if (path === 'awake') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.2 });
      note = '钟鸣·醒——一声荡尽杂念';
    } else if (path === 'toll') {
      note = '钟鸣——一圈一圈护住同行';
    }
  } else {
    damage = Math.round(
      num(combat.foe?.hpMax) * num(form.skillDmg, 0.12) * (0.9 + ctx.rng.next() * 0.2),
    );
    applyEffect(ctx, combat, 'foe', { type: 'burn', turns: 2, mul: 1, source: 'bm_skill' });
    note = '摄魂幡招来余焰（灼烧 2 回合）';
    if (path === 'devour') {
      applyEffect(ctx, combat, 'foe', { type: 'burn', turns: 3, mul: 1, source: 'bm_skill' });
      note = '摄魂·噬——余焰缠身不去（灼烧 3 回合）';
    } else if (path === 'puppet') {
      applyEffect(ctx, combat, 'foe', { type: 'weaken', turns: 2 });
      note = '摄魂·役——幡影扯住其手脚（压制 2 回合）';
    } else if (path === 'deliver') {
      const heal = Math.max(1, Math.round(num(view.hpMax) * 0.04));
      view.hp = Math.min(num(view.hpMax), num(view.hp) + heal);
      note = `摄魂·渡——夺其气，气血 +${heal}`;
    }
  }
  // 器域被动（W4-1 P1）：一层增伤、二层减伤、三层回血。
  const domain = clamp(num(benming.domain), 0, 3);
  if (domain >= 1) damage = Math.round(damage * 1.1);
  if (domain >= 2)
    applyEffect(ctx, combat, 'me', { type: 'shield', source: 'bm_skill', value: 0.1 });
  if (domain >= 3) {
    const heal = Math.max(1, Math.round(num(view.hpMax) * 0.02));
    view.hp = Math.min(num(view.hpMax), num(view.hp) + heal);
    note = `${note}；器域归一，气血 +${heal}`;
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

/** W4-4 灵兽进化：BEAST_GROWTH 的 evol 行（kind:'evol' + beastId + stage）。 */
export function beastEvolRows(ctx: CmdCtx, beastId: string): Record<string, unknown>[] {
  return table<Record<string, unknown>>(ctx, 'BEAST_GROWTH').filter(
    (row) => row.kind === 'evol' && row.beastId === beastId,
  );
}

/** 当前进化阶：1 为初始形态，2/3 为已进化形态；旧档无 evol 字段按 1 处理。 */
export function beastEvolStage(beast: Record<string, unknown>): number {
  return clamp(Math.trunc(num(beast.evol, 1)), 1, 3);
}

/** 下一阶行；已至三阶或该兽无进化路径时返回 null。 */
export function beastEvolNext(
  ctx: CmdCtx,
  beast: Record<string, unknown>,
): Record<string, unknown> | null {
  const stage = beastEvolStage(beast) + 1;
  if (stage > 3) return null;
  return beastEvolRows(ctx, String(beast.id ?? '')).find((row) => num(row.stage) === stage) ?? null;
}

/** W6-2 兽阵：BEAST_FORMATION 24 套（六阵 × 四档），阵位 slosts 默认 3。 */
/**
 * 主战兽当前形态的数值加成（W4-4 被动）：只取 `barn[warBeast]` 的当前阶那一行，
 * 低阶形态的加成不累加；未进化或非主战兽视为 0。
 */
export function beastEvolMods(ctx: CmdCtx): { atk: number; def: number } {
  const view = gameView(ctx.s);
  const beast = warBeast(view);
  if (!beast) return { atk: 0, def: 0 };
  const stage = beastEvolStage(beast);
  if (stage <= 1) return { atk: 0, def: 0 };
  const row = beastEvolRows(ctx, String(beast.id ?? '')).find((item) => num(item.stage) === stage);
  const mods = rec(row?.mods);
  return { atk: Math.max(0, num(mods.atk)), def: Math.max(0, num(mods.def)) };
}

export function beastFormationRows(ctx: CmdCtx): Record<string, unknown>[] {
  return table<Record<string, unknown>>(ctx, 'BEAST_FORMATION');
}

/**
 * 当前所布之阵（未布阵返回 null）。
 * 存 `meta.flags.beastFormation` 而不是新建 beasts 域键：新增域键会写进每个存档的
 * 规范化形状，令既有黄金基线的 stateHash 全漂移（实测 4 份），而基线按约定不得重生成。
 */
export function beastFormationOf(ctx: CmdCtx): Record<string, unknown> | null {
  const flags = rec(gameView(ctx.s).flags);
  const id = String(flags.beastFormation ?? '');
  if (!id) return null;
  return beastFormationRows(ctx).find((row) => row.id === id) ?? null;
}

/** 当前所布之阵的 id（面板与日志用；未布阵返回空串）。 */
export function beastFormationId(ctx: CmdCtx): string {
  return String(rec(gameView(ctx.s).flags).beastFormation ?? '');
}

/** 已布阵的战力加成；兽数不足阵位时按 0 计。 */
export function beastFormationBonus(ctx: CmdCtx): number {
  const row = beastFormationOf(ctx);
  if (!row) return 0;
  const slots = Math.max(0, num(row.slots, 3));
  if (arr(gameView(ctx.s).barn).length < slots) return 0;
  return Math.max(0, num(rec(row.bonus).power));
}

export interface NatalDomainLayerView {
  level: number;
  name: string;
  passive: string;
  skill: string;
  art: string;
  itemId: string;
  itemName: string;
  count: number;
  owned: number;
  base: number;
  rate: number;
  reached: boolean;
  isNext: boolean;
}

export interface NatalTrialView {
  level: number;
  name: string;
  art: string;
  warn: string;
  prompt: string;
}

export interface NatalDomainView {
  forged: boolean;
  tier: number;
  unlocked: boolean;
  domain: number;
  domainXp: number;
  scar: number;
  temper: number;
  layers: NatalDomainLayerView[];
  nextLayer: NatalDomainLayerView | null;
  nextTrial: NatalTrialView | null;
  canBreakthrough: boolean;
  blockReason: string;
}

/** 器劫成算：底率 + 器质/500 − 裂纹×0.05，区间 [0.1, 0.85]。 */
export function benmingTrialRate(benming: Record<string, unknown>, base: number): number {
  return clamp(base + num(benming.temper) / 500 - num(benming.scar) * 0.05, 0.1, 0.85);
}

/** 本命器域与器劫只读视图：单一真源，前端直接消费成算与材料门槛。 */
export function natalDomainView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): NatalDomainView {
  const benming = rec(view.benming);
  const forged = Boolean(benming.form);
  const tier = Math.max(1, Math.trunc(num(benming.tier, 1)));
  const unlocked = forged && tier >= 4;
  const domain = clamp(Math.trunc(num(benming.domain)), 0, 3);
  const domainXp = clamp(num(benming.domainXp), 0, 100);
  const scar = clamp(Math.trunc(num(benming.scar)), 0, 3);
  const temper = clamp(num(benming.temper), 0, 100);
  const bagMat = rec(view.bagMat);
  const mats = Array.isArray(content.MATERIAL_EXT)
    ? (content.MATERIAL_EXT as Record<string, unknown>[])
    : [];
  const natalRows = Array.isArray(content.NATAL_GROWTH)
    ? (content.NATAL_GROWTH as Record<string, unknown>[])
    : [];
  const domainRows = natalRows
    .filter((row) => row.kind === 'domain')
    .sort((a, b) => num(a.level) - num(b.level));
  const trialRows = natalRows.filter((row) => row.kind === 'trial');

  const layers: NatalDomainLayerView[] = domainRows.map((row) => {
    const level = Math.trunc(num(row.level));
    const itemId = String(row.itemId ?? '');
    const matRow = mats.find((item) => item.id === itemId);
    const count = Math.max(1, Math.trunc(num(row.count, 2)));
    const owned = Math.max(0, Math.trunc(num(bagMat[itemId])));
    const base = num(row.base, 0.5);
    return {
      level,
      name: String(row.name ?? `器域·${level}层`),
      passive: String(row.passive ?? ''),
      skill: String(row.skill ?? ''),
      art: String(row.art ?? ''),
      itemId,
      itemName: String(matRow?.name ?? itemId),
      count,
      owned,
      base,
      rate: benmingTrialRate(benming, base),
      reached: unlocked && domain >= level,
      isNext: unlocked && domain + 1 === level,
    };
  });

  const nextLayer =
    unlocked && domain < 3 ? (layers.find((row) => row.level === domain + 1) ?? null) : null;
  const nextTrialRow = nextLayer
    ? (trialRows.find((row) => Math.trunc(num(row.level)) === nextLayer.level) ?? null)
    : null;
  const nextTrialTexts = rec(nextTrialRow?.texts);
  const nextTrial: NatalTrialView | null = nextTrialRow
    ? {
        level: Math.trunc(num(nextTrialRow.level)),
        name: String(nextTrialRow.name ?? '器劫'),
        art: String(nextTrialRow.art ?? ''),
        warn: String(nextTrialTexts.warn ?? ''),
        prompt: String(nextTrialTexts.prompt ?? ''),
      }
    : null;

  let blockReason = '';
  if (!forged) blockReason = '本命未铸';
  else if (!unlocked) blockReason = '本命合道（四阶）后方开器域';
  else if (domain >= 3) blockReason = '器域已满';
  else if (domainXp < 100) blockReason = `器域感悟未满（${Math.round(domainXp)}/100）`;
  else if (nextLayer && nextLayer.owned < nextLayer.count)
    blockReason = `材料不足：${nextLayer.itemName} ${nextLayer.owned}/${nextLayer.count}`;

  return {
    forged,
    tier,
    unlocked,
    domain,
    domainXp,
    scar,
    temper,
    layers,
    nextLayer,
    nextTrial,
    canBreakthrough: unlocked && !blockReason,
    blockReason,
  };
}
