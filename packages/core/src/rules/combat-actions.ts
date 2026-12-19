import type { CmdCtx } from '../engine/ctx.ts';
import { requireCultivate } from '../state/cultivate.ts';
import type { CombatState } from '../state/combat.ts';
import { table } from './cultivate.ts';
import { beastPower, warBeast } from './companions.ts';
import { activeBodyNatalSpec, readReserveSkills } from './body-root.ts';
import { beastOrderForWithContent, supportBeastIndexOf } from './beast-orders.ts';
import { optionalTable } from './base.ts';
import {
  arr,
  isShen,
  n,
  rec,
  shentongCost,
  skillSpec,
  stParts,
  vnum,
  view,
} from './combat-model.ts';
import {
  COMBAT_PILL_LIMIT,
  combatActionBlockReason,
  combatActionKey,
  combatTiming,
  ensureCombatClock,
} from './combat-clock.ts';
import { hasEffect } from './combat-effects.ts';
import {
  combatRangeOk,
  currentCombatRange,
  inferCombatRange,
  positionForRange,
  type CombatRange,
} from './combat-position.ts';

export type CombatActionSource =
  | 'base'
  | 'skill'
  | 'shentong'
  | 'talisman'
  | 'pill'
  | 'beast'
  | 'natal'
  | 'authority'
  | 'shi'
  | 'favor'
  | 'dao';

export interface CombatActionInstance {
  [key: string]: unknown;
  id: string;
  source: CombatActionSource;
  label: string;
  sub: string;
  arg: string | null;
  ready: boolean;
  reason: string | null;
  cost: { ticks: number; mp: number };
  recovery: number;
  cooldown: number;
  cooldownRemaining: number;
  readyAt: number;
  castTime: number;
  range: string;
  requiredRange: CombatRange;
  rangeOk: boolean;
  currentRange: string;
  targetPosition: string;
  tags: string[];
  group: string;
  hint: string;
  disabled: boolean;
  fitsWindow: boolean;
  stock?: number;
  usesLeft?: number;
}

const PILL_TYPES = new Set([
  'hp',
  'hpPct',
  'hpFull',
  'cure',
  'mp',
  'mpPct',
  'mpFull',
  'guard',
  'cleanseCtl',
  'antidote',
  'burst',
  'regen',
  'mix',
]);

interface ActionDraft {
  source: CombatActionSource;
  label: string;
  sub: string;
  arg?: string;
  group: string;
  hint: string;
  mp?: number;
  tags?: string[];
  range?: CombatRange;
  kind?: string;
  targetPosition?: string;
  reason?: string | null;
  stock?: number;
  usesLeft?: number;
}

function idOf(sub: string, arg?: string): string {
  return arg === undefined ? `base:${sub}` : `${sub}:${encodeURIComponent(arg)}`;
}

function skillCost(combat: CombatState, base: number): number {
  let cost = base;
  if (hasEffect(combat, 'me', 'mpSave')) cost = Math.max(0, Math.round(cost * 0.5));
  if (hasEffect(combat, 'me', 'lock')) cost = Math.round(cost * 1.3);
  return cost;
}

function shentongActionCost(ctx: CmdCtx, combat: CombatState, name: string): number {
  if (combat.stance === 'sixiang' && !rec(combat.stanceUsed).stFree) return 0;
  return shentongCost(ctx, name);
}

/**
 * 按当前存档、装备、背包和战斗状态生成行动条；不消耗随机数，也不复制结算逻辑。
 * 暂时没有条件满足的行动也保留，以便 UI 展示明确的不可用原因。
 */
export function generateCombatActions(ctx: CmdCtx, combat: CombatState): CombatActionInstance[] {
  ensureCombatClock(combat);
  const data = view(ctx);
  const drafts: ActionDraft[] = [
    { source: 'base', label: '普攻', sub: 'attack', group: '基础', hint: '稳妥一击，不耗灵力' },
    {
      source: 'base',
      label: '直取',
      sub: 'zhiquan',
      group: '基础',
      hint: '基础搏杀之招，不占招式格（镇压八方后可连携）',
      tags: ['base', 'zhiquan'],
    },
    {
      source: 'base',
      label: '防御',
      sub: 'defend',
      group: '基础',
      hint: '守势减伤且不断连招；接重击/连击触发卸力回灵并看破破绽',
    },
    ...(['near', 'mid', 'far'] as const).map((target) => ({
      source: 'base' as const,
      label: `移至${target === 'near' ? '近' : target === 'mid' ? '中' : '远'}距离`,
      sub: 'move',
      arg: target,
      group: '基础',
      hint:
        target === 'near'
          ? '贴近蓄势（势 +1），解锁近战招式'
          : target === 'far'
            ? '拉远调息（回灵力），可避近身蓄力重击'
            : '收步居中（可解迟滞），兼顾进退',
      targetPosition: target,
      reason: hasEffect(combat, 'me', 'moveUsed')
        ? '本轮意图已移动过'
        : rec(combat.position).me === target
          ? '已在此距离'
          : null,
    })),
    {
      source: 'base',
      label: '调息',
      sub: 'rest',
      group: '基础',
      hint: '回复灵力，但会消耗敌方意图窗口',
    },
    {
      source: 'base',
      label: '观察',
      sub: 'observe',
      group: '基础',
      hint: '看破破绽，强化后续攻击',
    },
    { source: 'base', label: '交涉', sub: 'talk', group: '基础', hint: '尝试以言周旋，止战脱身' },
    {
      source: 'base',
      label: '遁走',
      sub: 'flee',
      group: '基础',
      hint: '尝试脱离战斗，失败仍消耗行动',
    },
    {
      source: 'dao',
      label: '道基功法',
      sub: 'cast',
      group: '功法',
      hint: '施展当前道基功法',
      mp: 30,
      tags: ['dao'],
    },
    {
      source: 'authority',
      label: '动用权柄',
      sub: 'quanbing',
      group: '条件',
      hint: '消耗 50 香火，以神道权柄压制敌人',
      tags: ['shen', 'authority'],
      reason: !isShen(ctx) ? '仅神道可用' : vnum(ctx, 'xianghuo') < 50 ? '香火不足（需 50）' : null,
    },
    {
      source: 'shi',
      label: '借势反震',
      sub: 'shi',
      group: '条件',
      hint: '消耗全部势层，反震敌人并转入守势',
      tags: ['shi'],
      reason: n(combat.shiLayers) < 1 ? '尚无势可借' : null,
    },
  ];

  const equippedSkills = new Set(arr(data.skillsEquip).map(String));
  if (typeof combat.swappedInSkill === 'string' && combat.swappedInSkill) {
    equippedSkills.add(combat.swappedInSkill);
  }
  /**
   * 术法每场次数上限（路线图第 3 周 `SKILLS.uses`）。
   *
   * 此前术法只受灵力约束：灵力够就能一直放，强招与普招的区别只有 `mul`。
   * `uses` 让强招变成"每场有限次"，与神通的"每场一次"同构——计数复用 `stUsed`，
   * 键加 `skill:` 前缀，避免与神通同名时互相覆盖。
   * 表里不写 `uses` 即不限次，保持旧内容包行为不变。
   */
  const skillUsedOf = (name: string): number => n(rec(combat.stUsed)[`skill:${name}`], 0);
  const skillUsesLeft = (row: Record<string, unknown>, name: string): number | undefined => {
    const cap = n(row.uses, 0);
    if (cap <= 0) return undefined;
    return Math.max(0, cap - skillUsedOf(name));
  };
  // 术法来源两张表：legacy SKILLS（深冻结基线）+ 扩展表 SKILL_EXT（P1 新增流派招）。
  // 扩展表优先，缺失时只剩基线表（旧内容包 / 精简测试桩仍能跑）。
  const skillRows: Record<string, unknown>[] = [
    ...(optionalTable<Record<string, unknown>[]>(ctx, 'SKILL_EXT') ?? []),
    ...table<Record<string, unknown>[]>(ctx, 'SKILLS'),
  ];
  for (const row of skillRows) {
    const name = String(row.name ?? '');
    if (row.id === 'zhiquan' || name === '直取') continue;
    if (!name || (!equippedSkills.has(String(row.id)) && !equippedSkills.has(name))) continue;
    const skill = skillSpec(ctx, name);
    if (!skill) continue;
    const mp = skillCost(combat, skill.cost);
    const left = skillUsesLeft(row, name);
    drafts.push({
      source: 'skill',
      label: skill.name,
      sub: 'skill',
      arg: skill.name,
      group: '术法',
      hint: left === undefined ? String(skill.desc ?? `耗灵力 ${mp}`) : `本场余 ${left} 次`,
      mp,
      tags: [skill.kind, equippedSkills.has(String(skill.id)) ? 'equipped' : 'gongfa'],
      kind: skill.kind,
      ...(left === undefined ? {} : { usesLeft: left }),
      reason: left === 0 ? '本场次数已尽' : vnum(ctx, 'mp') < mp ? `灵力不足（需 ${mp}）` : null,
    });
  }
  for (const id of equippedSkills) {
    if (id.startsWith('fa:')) {
      const skill = skillSpec(ctx, id.slice(3));
      if (skill) {
        const mp = skillCost(combat, skill.cost);
        // 功法术法（fa: 前缀）从 GONGFA 派生，没有 SKILLS 行的 uses；
        // 若要限次，需要它的 SKILLS 同名行，此处按不限处理。
        const gongfaLeft = (() => {
          const row = table<Record<string, unknown>[]>(ctx, 'SKILLS').find(
            (item) => String(item.name) === skill.name,
          );
          return row ? skillUsesLeft(row, skill.name) : undefined;
        })();
        drafts.push({
          source: 'skill',
          label: skill.name,
          sub: 'skill',
          arg: skill.name,
          group: '术法',
          hint:
            gongfaLeft === undefined
              ? String(skill.desc ?? `耗灵力 ${mp}`)
              : `本场余 ${gongfaLeft} 次`,
          mp,
          tags: [skill.kind, 'gongfa'],
          kind: skill.kind,
          ...(gongfaLeft === undefined ? {} : { usesLeft: gongfaLeft }),
          reason:
            gongfaLeft === 0
              ? '本场次数已尽'
              : vnum(ctx, 'mp') < mp
                ? `灵力不足（需 ${mp}）`
                : null,
        });
      }
    }
  }

  for (const reserveId of readReserveSkills(data)) {
    if (equippedSkills.has(reserveId)) continue;
    const spec = skillSpec(ctx, reserveId.startsWith('fa:') ? reserveId.slice(3) : reserveId);
    if (!spec) continue;
    drafts.push({
      source: 'skill',
      label: `换招·${spec.name}`,
      sub: 'swap_skill',
      arg: reserveId,
      group: '术法',
      hint: '临阵换用备用招式（耗 2 拍，每战限 1 次）',
      tags: ['skill', 'swap'],
      usesLeft: combat.skillSwapUsed ? 0 : 1,
      reason: combat.skillSwapUsed ? '本场已换过招式' : null,
    });
  }

  const stUsed = rec(combat.stUsed);
  for (const raw of arr(requireCultivate(ctx.s).shenTong)) {
    const name = String(raw);
    const mp = shentongActionCost(ctx, combat, name);
    drafts.push({
      source: 'shentong',
      label: name,
      sub: 'shentong',
      arg: name,
      group: '神通',
      hint: stParts(ctx, name).join('・') + '神通，每场限用一次',
      mp,
      tags: ['shentong', ...stParts(ctx, name)],
      usesLeft: stUsed[name] ? 0 : 1,
      reason: stUsed[name] ? '本场已施展' : vnum(ctx, 'mp') < mp ? `灵力不足（需 ${mp}）` : null,
    });
  }

  const talismans = rec(data.talismans);
  for (const row of table<Record<string, unknown>[]>(ctx, 'TALISMANS')) {
    const id = String(row.id ?? '');
    const stock = n(talismans[id]);
    if (!id || row.use !== 'combat' || stock < 1) continue;
    const cd = n(rec(combat.cooldowns)[`tal:${id}`]);
    const cleanseBlocked =
      row.kind === 'cleanse' &&
      !['poison', 'burn', 'slow', 'lock'].some((key) => hasEffect(combat, 'me', key));
    drafts.push({
      source: 'talisman',
      label: String(row.name ?? id),
      sub: 'tal',
      arg: id,
      group: '符箓',
      hint: String(row.eff ?? row.desc ?? '消耗一张战斗符箓'),
      tags: [
        'talisman',
        String(row.cat ?? ''),
        String(row.kind ?? ''),
        String(row.el ?? ''),
      ].filter(Boolean),
      stock,
      reason:
        cd > n(combat.clock)
          ? `尚需 ${cd - n(combat.clock)} 拍恢复`
          : cleanseBlocked
            ? '身上无可净化之负面'
            : null,
    });
  }

  const bag = rec(data.bag);
  const pillsLeft = Math.max(0, COMBAT_PILL_LIMIT - n(combat.pillCount));
  for (const row of table<Record<string, unknown>[]>(ctx, 'PILL_EXT')) {
    const id = String(row.id ?? '');
    const stock = n(bag[id]);
    if (!id || stock < 1 || !PILL_TYPES.has(String(row.type))) continue;
    drafts.push({
      source: 'pill',
      label: String(row.name ?? id),
      sub: 'pill',
      arg: id,
      group: '丹药',
      hint: String(row.desc ?? '战斗中服丹，消耗行动与恢复时间'),
      tags: ['pill', String(row.type ?? '')],
      stock,
      usesLeft: pillsLeft,
      reason: pillsLeft < 1 ? '本场丹药已用尽（每场两次）' : null,
    });
  }

  const beast = rec(combat.beast);
  const activeBeast = warBeast(data);
  const beastName = String(beast.name ?? activeBeast?.name ?? '灵兽');
  const beastReason = !beast.name
    ? '尚无灵兽'
    : !activeBeast?.id
      ? '灵兽已离队'
      : n(beast.hp) <= 0
        ? '灵兽已无法行动'
        : null;
  drafts.push(
    {
      source: 'beast',
      label: `${beastName}扑咬`,
      sub: 'ext',
      arg: 'beast_atk',
      group: '灵兽',
      hint: '命令灵兽攻击，可能受亲密影响',
      tags: ['beast', 'attack'],
      reason: beastReason,
    },
    {
      source: 'beast',
      label: `${beastName}护主`,
      sub: 'ext',
      arg: 'beast_guard',
      group: '灵兽',
      hint: '命令灵兽戒备，替主人挡下一次攻击',
      tags: ['beast', 'guard'],
      reason: beastReason,
    },
    {
      source: 'beast',
      label: `${beastName}显化`,
      sub: 'ext',
      arg: 'beast_skill',
      group: '灵兽',
      hint: '消耗灵兽气血，施展更强一击',
      tags: ['beast', 'skill'],
      reason:
        beastReason ??
        (beastPower(ctx) < 1.5 || n(activeBeast?.bond) < 60
          ? '妖力不足，显化需妖力 1.5 且亲密 60'
          : null),
    },
  );

  const orderSpec = beastOrderForWithContent(ctx, beast.id ?? activeBeast?.id);
  if (orderSpec) {
    drafts.push({
      source: 'beast',
      label: `${beastName}·${orderSpec.orderName}`,
      sub: 'beast_order',
      arg: orderSpec.beastId,
      group: '灵兽',
      hint: orderSpec.desc,
      mp: orderSpec.mpCost,
      tags: ['beast', 'beast_order'],
      reason:
        beastReason ??
        (vnum(ctx, 'mp') < orderSpec.mpCost ? `灵力不足（需 ${orderSpec.mpCost}）` : null),
    });
  }
  drafts.push({
    source: 'beast',
    label: '人兽协击',
    sub: 'beast_combo',
    group: '灵兽',
    hint: '与主战灵兽合力夹击（每战限 1 次，需亲密 30、灵力 12）',
    mp: 12,
    tags: ['beast', 'beast_combo'],
    usesLeft: combat.beastComboUsed ? 0 : 1,
    reason:
      beastReason ??
      (combat.beastComboUsed
        ? '本场已施展过协击'
        : n(activeBeast?.bond) < 30
          ? '亲密不足（需 30）'
          : vnum(ctx, 'mp') < 12
            ? '灵力不足（需 12）'
            : null),
  });
  const supIdx = supportBeastIndexOf(data);
  if (supIdx >= 0) {
    const supBeast = rec(arr(data.barn)[supIdx]);
    drafts.push({
      source: 'beast',
      label: `换阵·${String(supBeast.name ?? '援兽')}`,
      sub: 'beast_swap',
      group: '灵兽',
      hint: '鸣哨换入援兽出战（每战限 1 次，耗 1 拍）',
      tags: ['beast', 'beast_swap'],
      usesLeft: combat.beastSwapUsed ? 0 : 1,
      reason: combat.beastSwapUsed ? '本场已换过援兽' : null,
    });
  }

  const bodyNatal = activeBodyNatalSpec(ctx);
  if (bodyNatal) {
    const cd = n(rec(combat.cooldowns)[`body_natal:${bodyNatal.natalSkillId}`]);
    drafts.push({
      source: 'natal',
      label: bodyNatal.natalSkillName,
      sub: 'body_natal',
      arg: bodyNatal.natalSkillId,
      group: '本命',
      hint: `${bodyNatal.desc}（耗灵 ${bodyNatal.mpCost} · 冷却 ${bodyNatal.cooldown} 拍）`,
      mp: bodyNatal.mpCost,
      tags: ['natal', 'body_natal', bodyNatal.id],
      reason:
        cd > n(combat.clock)
          ? `尚需 ${cd - n(combat.clock)} 拍恢复`
          : vnum(ctx, 'mp') < bodyNatal.mpCost
            ? `灵力不足（需 ${bodyNatal.mpCost}）`
            : null,
    });
  }

  const benming = rec(data.benming);
  const natalForm = rec(
    table<Record<string, unknown>[]>(ctx, 'NATAL_FORMS').find((row) => row.id === benming.form),
  );
  const natalMp = n(natalForm.skillCost, 12);
  drafts.push({
    source: 'natal',
    label: String(natalForm.skill ?? benming.name ?? '本命法技'),
    sub: 'ext',
    arg: 'bm_skill',
    group: '本命',
    hint: String(natalForm.skillNote ?? '施展本命法技，消耗灵力并增加器损'),
    mp: natalMp,
    tags: ['natal', String(benming.form ?? '')].filter(Boolean),
    reason: !benming.form
      ? '本命尚未铸成'
      : n(benming.tier) < 2
        ? '本命尚未通灵（需二阶）'
        : n(benming.dmg) >= 80
          ? '本命器损已满'
          : vnum(ctx, 'mp') < natalMp
            ? `灵力不足（需 ${natalMp}）`
            : null,
  });
  drafts.push({
    source: 'natal',
    label: '本命出鞘',
    sub: 'ext',
    arg: 'bm_pre',
    group: '本命',
    hint: '消耗行动与恢复时间，挡下一击并增加器损',
    tags: ['natal', 'guard'],
    usesLeft: combat.bmPreUsed ? 0 : 1,
    reason: !benming.form
      ? '本命尚未铸成'
      : n(benming.tier) < 3
        ? '本命尚未阶成（需三阶）'
        : combat.bmPreUsed
          ? '本场已出鞘'
          : null,
  });

  const pending = rec(data.favorPending);
  const canFavor = arr(data.hooksGiven)
    .map(rec)
    .some((hook) => !hook.done && (!pending.to || pending.to === hook.to));
  drafts.push({
    source: 'favor',
    label: '求助助战',
    sub: 'favor',
    group: '条件',
    hint: '消耗一份未了因果，请故人出手相助',
    tags: ['favor'],
    usesLeft: combat.favorUsed ? 0 : 1,
    reason: combat.favorUsed ? '本场已请求助战' : canFavor ? null : '此刻无人可援',
  });

  return drafts.map((draft) => {
    const timing = combatTiming(draft.sub);
    const key = combatActionKey(draft.sub, draft.arg);
    const readyAt = n(rec(combat.cooldowns)[key]);
    const cooldownRemaining = Math.max(0, readyAt - n(combat.clock));
    const fitsWindow =
      typeof combat.foeNextAt !== 'number' || n(combat.clock) + timing.ticks <= combat.foeNextAt;
    const requiredRange = inferCombatRange({
      sub: draft.sub,
      arg: draft.arg,
      source: draft.source,
      tags: draft.tags,
      kind: draft.kind,
      range: draft.range,
    });
    const rangeOk = combatRangeOk(combat, requiredRange);
    const rangeReason =
      requiredRange === 'any' || rangeOk
        ? null
        : `距离不够（需${requiredRange === 'near' ? '近' : requiredRange === 'mid' ? '中' : '远'}，当前${currentCombatRange(combat) === 'near' ? '近' : currentCombatRange(combat) === 'mid' ? '中' : '远'}）`;
    const reason =
      combatActionBlockReason(combat, draft.sub, draft.arg) ?? draft.reason ?? rangeReason;
    return {
      id: idOf(draft.sub, draft.arg),
      source: draft.source,
      label: draft.label,
      sub: draft.sub,
      arg: draft.arg ?? null,
      ready: reason === null,
      reason,
      cost: { ticks: timing.ticks, mp: draft.mp ?? 0 },
      recovery: timing.recovery,
      cooldown: timing.cooldown,
      cooldownRemaining,
      readyAt,
      castTime: 0,
      range: currentCombatRange(combat),
      requiredRange,
      rangeOk,
      currentRange: currentCombatRange(combat),
      targetPosition:
        draft.targetPosition ??
        (requiredRange === 'any'
          ? currentCombatRange(combat)
          : positionForRange(combat, requiredRange)),
      tags: draft.tags ?? ['basic'],
      group: draft.group,
      hint: draft.hint,
      disabled: reason !== null,
      fitsWindow,
      ...(draft.stock === undefined ? {} : { stock: draft.stock }),
      ...(draft.usesLeft === undefined ? {} : { usesLeft: draft.usesLeft }),
    };
  });
}

export function refreshCombatActions(ctx: CmdCtx, combat: CombatState): CombatActionInstance[] {
  const actions = generateCombatActions(ctx, combat);
  combat.actions = actions;
  return actions;
}
