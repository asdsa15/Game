import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { gameView } from '../state/view.ts';
import { arr, log, n, rec, setv, vnum } from './combat-model.ts';
import { optionalTable } from './base.ts';
import { applyEffect, reduceEffectTicks } from './combat-effects.ts';
import { beastEvolStage, beastPower, warBeast } from './companions.ts';

export type BeastStance = 'assist' | 'guard' | 'standby';

export interface BeastOrderSpec {
  beastId: string;
  beastName: string;
  orderName: string;
  mpCost: number;
  mul: number;
  effect: 'dodge_mark' | 'slow' | 'shred_interrupt' | 'burn' | 'shield_cleanse' | 'haste_mark';
  desc: string;
}

export interface BeastBranchSpec {
  branchId: string;
  title: string;
  role: string;
  orderBonus: string;
  tradeoff: string;
}

export const BEAST_ORDER_SPECS: readonly BeastOrderSpec[] = [
  {
    beastId: 'huyao',
    beastName: '狐妖',
    orderName: '留影',
    mpCost: 10,
    mul: 0.95,
    effect: 'dodge_mark',
    desc: '狐妖幻出灵影惑敌，为主人提供闪避并在敌身留下破绽。',
  },
  {
    beastId: 'jiaolong',
    beastName: '蛟',
    orderName: '卷潮',
    mpCost: 12,
    mul: 1.15,
    effect: 'slow',
    desc: '蛟尾掀动寒潮扑击，造成水系伤害并迟滞敌方 2 回合。',
  },
  {
    beastId: 'shixiong',
    beastName: '石熊',
    orderName: '顶肩',
    mpCost: 12,
    mul: 1.2,
    effect: 'shred_interrupt',
    desc: '石熊沉身猛撞，破甲并打断敌方蓄力。',
  },
  {
    beastId: 'yanque',
    beastName: '焰雀',
    orderName: '掠羽',
    mpCost: 10,
    mul: 1.1,
    effect: 'burn',
    desc: '焰雀振翅掠过，洒下炽羽灼烧敌方 2 回合。',
  },
  {
    beastId: 'xuangui',
    beastName: '玄龟',
    orderName: '负碑',
    mpCost: 12,
    mul: 0.7,
    effect: 'shield_cleanse',
    desc: '玄龟负碑横挡，为主人套上 35% 减伤玄甲并净化负面。',
  },
  {
    beastId: 'leiying',
    beastName: '雷鹰',
    orderName: '听雷',
    mpCost: 12,
    mul: 1.18,
    effect: 'haste_mark',
    desc: '雷鹰长唳引电，点出破绽并使下次出招提前 1 拍。',
  },
];

export const BEAST_STAGE2_BRANCHES: Record<string, readonly [BeastBranchSpec, BeastBranchSpec]> = {
  huyao: [
    {
      branchId: 'huyao_miying',
      title: '迷影九尾',
      role: '控场破绽',
      orderBonus: '留影闪避 + 敌方压制 2 回合',
      tradeoff: '直伤略降',
    },
    {
      branchId: 'huyao_huhu',
      title: '赤焰灵狐',
      role: '狐火灼烧',
      orderBonus: '留影附带狐火灼烧',
      tradeoff: '失去闪避',
    },
  ],
  jiaolong: [
    {
      branchId: 'jiao_han',
      title: '寒渊冰蛟',
      role: '迟滞断招',
      orderBonus: '卷潮迟滞延至 3 回合',
      tradeoff: '耗灵 +2',
    },
    {
      branchId: 'jiao_nu',
      title: '怒涛破浪',
      role: '首击爆发',
      orderBonus: '卷潮伤害 +30% 并破护体',
      tradeoff: '无迟滞',
    },
  ],
  shixiong: [
    {
      branchId: 'xiong_shan',
      title: '负山玄熊',
      role: '厚盾护主',
      orderBonus: '顶肩叠 25% 护盾',
      tradeoff: '不打断蓄力',
    },
    {
      branchId: 'xiong_beng',
      title: '崩岳力熊',
      role: '重击破甲',
      orderBonus: '顶肩破甲提至 30% 并强制打断',
      tradeoff: '兽自损气血 6%',
    },
  ],
  yanque: [
    {
      branchId: 'que_chi',
      title: '炽羽火雀',
      role: '引爆灼烧',
      orderBonus: '掠羽引爆已有灼烧',
      tradeoff: '单次耗灵 +2',
    },
    {
      branchId: 'que_xun',
      title: '迅风灵雀',
      role: '抢拍协击',
      orderBonus: '掠羽令主人提前 1 拍',
      tradeoff: '灼烧减为 1 回合',
    },
  ],
  xuangui: [
    {
      branchId: 'gui_bi',
      title: '镇海玉龟',
      role: '极御反伤',
      orderBonus: '负碑减伤提至 45%',
      tradeoff: '无净化',
    },
    {
      branchId: 'gui_ling',
      title: '灵甲寿龟',
      role: '回血净化',
      orderBonus: '负碑回血 10% 并净化两层负面',
      tradeoff: '护盾降为 25%',
    },
  ],
  leiying: [
    {
      branchId: 'ying_ji',
      title: '疾电苍鹰',
      role: '连拍追击',
      orderBonus: '听雷提前 2 拍并必出破绽',
      tradeoff: '兽气血上限偏低',
    },
    {
      branchId: 'ying_tian',
      title: '天雷神鹰',
      role: '雷劫重创',
      orderBonus: '听雷追加 25% 穿透雷伤',
      tradeoff: '不再提前行动拍',
    },
  ],
};

export function beastStanceOf(beast: Record<string, unknown> | null): BeastStance {
  const s = String(beast?.stance ?? 'assist');
  return s === 'guard' || s === 'standby' ? s : 'assist';
}

export function beastStanceLabel(stance: BeastStance): string {
  return stance === 'guard' ? '护卫' : stance === 'standby' ? '待命' : '协击';
}

export function setBeastStance(ctx: CmdCtx, stance: BeastStance): { ok: boolean; reason?: string } {
  const v = gameView(ctx.s);
  const list = arr(v.barn);
  if (!list.length) return { ok: false, reason: '兽栏尚无灵兽' };
  const idx = Math.max(0, Math.min(list.length - 1, Math.trunc(n(v.warBeast))));
  const beast = rec(list[idx]);
  beast.stance = stance;
  list[idx] = beast;
  v.barn = list;
  log(ctx, `${String(beast.name ?? '灵兽')}出战姿态切为「${beastStanceLabel(stance)}」。`, 'good');
  return { ok: true };
}

export function setBeastBranch(ctx: CmdCtx, branchId: string): { ok: boolean; reason?: string } {
  const v = gameView(ctx.s);
  const list = arr(v.barn);
  if (!list.length) return { ok: false, reason: '兽栏尚无灵兽' };
  const idx = Math.max(0, Math.min(list.length - 1, Math.trunc(n(v.warBeast))));
  const beast = rec(list[idx]);
  const options = BEAST_STAGE2_BRANCHES[String(beast.id ?? '')];
  const hit = options?.find((b) => b.branchId === branchId);
  if (!hit) return { ok: false, reason: '该灵兽无此进化分叉' };
  beast.branch = branchId;
  list[idx] = beast;
  v.barn = list;
  log(ctx, `${String(beast.name ?? '灵兽')}定下二阶进化路数：「${hit.title}」。`, 'good');
  return { ok: true };
}

export function supportBeastIndexOf(legacyView: Record<string, unknown>): number {
  const flags = rec(legacyView.flags);
  const raw = flags.supportBeast;
  return typeof raw === 'number' && Number.isInteger(raw) ? raw : -1;
}

export function setSupportBeast(ctx: CmdCtx, barnIndex: number): { ok: boolean; reason?: string } {
  const v = gameView(ctx.s);
  const list = arr(v.barn);
  if (barnIndex < 0 || barnIndex >= list.length) return { ok: false, reason: '无效兽栏编号' };
  if (barnIndex === Math.trunc(n(v.warBeast))) return { ok: false, reason: '该兽已是主战兽' };
  const flags = rec(v.flags);
  flags.supportBeast = barnIndex;
  setv(ctx, 'flags', flags);
  const beast = rec(list[barnIndex]);
  log(ctx, `将「${String(beast.name ?? '灵兽')}」编为援兽，战中可换阵一次。`, 'good');
  return { ok: true };
}

export function beastOrderFor(beastId: unknown): BeastOrderSpec | null {
  const id = String(beastId ?? '');
  return BEAST_ORDER_SPECS.find((row) => row.beastId === id) ?? null;
}

/**
 * 兽令真源：内容表 BEAST_ORDER_EXT 优先，core 常量兜底。
 *
 * 与体质同理——扩展表供设计者调整兽令参数，常量保留给无 ctx 的前端视图使用。
 */
export function beastOrderForWithContent(ctx: CmdCtx, beastId: unknown): BeastOrderSpec | null {
  const id = String(beastId ?? '');
  const rows = optionalTable<Record<string, unknown>[]>(ctx, 'BEAST_ORDER_EXT') ?? [];
  const found = rows.find((row) => String(row.beastId ?? '') === id);
  return found ? (found as unknown as BeastOrderSpec) : beastOrderFor(beastId);
}

/** 结算兽令首招（beast_order）与低阶/三阶协击（beast_combo，每战 1 次）。 */
export function executeBeastOrderAction(
  ctx: CmdCtx,
  combat: CombatState,
  kind: 'beast_order' | 'beast_combo',
): { damage: number; note: string } | null {
  const v = gameView(ctx.s);
  const beast = warBeast(v);
  const field = rec(combat.beast);
  if (!beast || !beast.id || n(field.hp) <= 0) return null;
  if (n(beast.fatigueUntilTurn) > ctx.s.meta.turn) return null;

  const beastName = String(field.name ?? beast.name ?? '灵兽');
  const power = beastPower(ctx);
  const baseDamage = Math.round(
    n(combat.foe?.hpMax) * 0.14 * power * (0.94 + ctx.rng.next() * 0.12),
  );
  const evol = beastEvolStage(beast);

  if (kind === 'beast_combo') {
    if (combat.beastComboUsed) return null;
    if (n(beast.bond) < 30 || vnum(ctx, 'mp') < 12) return null;
    setv(ctx, 'mp', vnum(ctx, 'mp') - 12);
    const hpCost = Math.max(2, Math.round(n(field.hpMax) * 0.08));
    field.hp = Math.max(1, n(field.hp) - hpCost);
    combat.beast = field;
    combat.beastComboUsed = true;
    beast.bond = Math.min(100, n(beast.bond) + 1);
    const stageMul = evol >= 3 ? 1.9 : 1.6;
    return {
      damage: Math.round(baseDamage * stageMul),
      note: `【${evol >= 3 ? '三阶合击' : '人兽协击'}】你与${beastName}前后夹击（兽 −${hpCost}，亲密 +1）`,
    };
  }

  const spec = beastOrderFor(field.id ?? beast.id);
  const mpCost = spec?.mpCost ?? 10;
  if (vnum(ctx, 'mp') < mpCost) return null;
  setv(ctx, 'mp', vnum(ctx, 'mp') - mpCost);
  const branch = String(field.branch ?? beast.branch ?? '');
  const trainedMul = beast.learnedOrder ? 1.15 : 1;
  const formation = String(v.beastFormation ?? '');
  const formationMul = formation === 'fengshi' ? 1.15 : 1;
  if (formation === 'fangyuan') {
    applyEffect(ctx, combat, 'me', { type: 'shield', source: 'beast_formation', value: 0.1 });
  } else if (formation === 'heyi') {
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 1 });
  } else if (formation === 'yanxing') {
    combat.playerNextAt = Math.max(n(combat.clock), n(combat.playerNextAt) - 1);
  } else if (formation === 'changshe') {
    applyEffect(ctx, combat, 'foe', {
      type: 'burn',
      turns: 1,
      mul: 0.8,
      source: 'beast_formation',
    });
  } else if (formation === 'bagua') {
    reduceEffectTicks(combat, 'me', 'poison');
  }
  const activeSpirits = arr(v.spirits).filter((s) => rec(s).equipped).length;
  const spiritComboMul = activeSpirits >= 2 ? 1.08 : 1;
  const dmg = Math.round(
    baseDamage *
      (spec?.mul ?? 1.1) *
      trainedMul *
      formationMul *
      spiritComboMul *
      (branch === 'jiao_nu' ? 1.3 : branch === 'ying_tian' ? 1.25 : 1),
  );

  if (spec?.effect === 'dodge_mark') {
    if (branch !== 'huyao_huhu')
      applyEffect(ctx, combat, 'me', { type: 'dodge', source: 'beast_order' });
    else applyEffect(ctx, combat, 'foe', { type: 'burn', turns: 2, mul: 1, source: 'beast_order' });
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 2 });
    if (branch === 'huyao_miying') applyEffect(ctx, combat, 'foe', { type: 'weaken', turns: 2 });
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】残影惑敌，点出破绽` };
  }
  if (spec?.effect === 'slow') {
    if (branch !== 'jiao_nu') {
      applyEffect(ctx, combat, 'foe', { type: 'slow', turns: branch === 'jiao_han' ? 3 : 2 });
    }
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】寒潮卷地，冲击敌阵` };
  }
  if (spec?.effect === 'shred_interrupt') {
    applyEffect(ctx, combat, 'foe', {
      type: 'shred',
      turns: 2,
      v: branch === 'xiong_beng' ? 0.3 : 0.2,
    });
    if (branch === 'xiong_shan') {
      applyEffect(ctx, combat, 'me', { type: 'shield', source: 'beast_order', value: 0.25 });
    } else {
      applyEffect(ctx, combat, 'foe', { type: 'interrupt', source: 'beast_order' });
    }
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】沉肩顶撞，震裂敌防` };
  }
  if (spec?.effect === 'burn') {
    applyEffect(ctx, combat, 'foe', {
      type: 'burn',
      turns: branch === 'que_xun' ? 1 : 2,
      mul: 1,
      source: 'beast_order',
    });
    if (branch === 'que_xun')
      combat.playerNextAt = Math.max(n(combat.clock), n(combat.playerNextAt) - 1);
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】炽羽掠过，洒下离火` };
  }
  if (spec?.effect === 'shield_cleanse') {
    applyEffect(ctx, combat, 'me', {
      type: 'shield',
      source: 'beast_order',
      value: branch === 'gui_bi' ? 0.45 : branch === 'gui_ling' ? 0.25 : 0.35,
    });
    if (branch !== 'gui_bi') {
      reduceEffectTicks(combat, 'me', 'poison');
      reduceEffectTicks(combat, 'me', 'slow');
    }
    if (branch === 'gui_ling') {
      const heal = Math.max(4, Math.round(vnum(ctx, 'hpMax') * 0.1));
      setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
    }
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】负碑护主，稳住阵脚` };
  }
  if (spec?.effect === 'haste_mark') {
    applyEffect(ctx, combat, 'foe', { type: 'mark', turns: 2, value: 2 });
    if (branch !== 'ying_tian') {
      const cut = branch === 'ying_ji' ? 2 : 1;
      combat.playerNextAt = Math.max(n(combat.clock), n(combat.playerNextAt) - cut);
    }
    return { damage: dmg, note: `【${beastName}·${spec.orderName}】引雷照隙，先机在握` };
  }
  return { damage: dmg, note: `【${beastName}·兽令】腾跃扑击` };
}

/** 供 combat-action 直接调用的兽令/协击/换兽入口。 */
export function executeCombatBeastOrder(
  ctx: CmdCtx,
  combat: CombatState,
  kind: 'beast_order' | 'beast_combo' | 'beast_swap',
): { damage: number; note: string; accepted: boolean } {
  if (kind === 'beast_swap') {
    const res = swapCombatBeast(ctx, combat);
    return res.ok
      ? { damage: 0, note: res.note ?? '', accepted: true }
      : { damage: 0, note: '', accepted: false };
  }
  const res = executeBeastOrderAction(ctx, combat, kind);
  return res
    ? { damage: res.damage, note: res.note, accepted: true }
    : { damage: 0, note: '', accepted: false };
}

/** P2 战中换兽：每战限 1 次，耗 1 拍。 */
export function swapCombatBeast(
  ctx: CmdCtx,
  combat: CombatState,
): { ok: boolean; reason?: string; note?: string } {
  if (combat.beastSwapUsed) return { ok: false, reason: '本场已换过援兽（每战限 1 次）' };
  const v = gameView(ctx.s);
  const list = arr(v.barn);
  const supIdx = supportBeastIndexOf(v);
  if (supIdx < 0 || supIdx >= list.length || supIdx === Math.trunc(n(v.warBeast))) {
    return { ok: false, reason: '尚未编入可用援兽' };
  }
  const sup = rec(list[supIdx]);
  if (n(sup.bond) < 0 || n(sup.fatigueUntilTurn) > ctx.s.meta.turn) {
    return { ok: false, reason: '援兽状态不佳，此刻无法出战' };
  }
  const hpMax = Math.max(24, Math.round(32 + 26 * beastPower(ctx)));
  combat.beast = {
    id: sup.id,
    evol: beastEvolStage(sup),
    branch: sup.branch ?? null,
    name: sup.name,
    el: sup.el,
    hp: hpMax,
    hpMax,
  };
  combat.beastSwapUsed = true;
  combat.playerNextAt = n(combat.clock) + 1;
  return { ok: true, note: `鸣哨换兽：援兽「${String(sup.name ?? '灵兽')}」破阵入场（耗 1 拍）` };
}
