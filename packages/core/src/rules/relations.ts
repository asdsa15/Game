import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';

export interface SchoolRule {
  id: string;
  name: string;
  admit: number;
  upkeep: number;
  stipendMul: number;
  betrayMul: number;
  repMul: number;
  note: string;
}

export const SCHOOL_RULES: SchoolRule[] = [
  {
    id: 'kuan',
    name: '宽',
    admit: 15,
    upkeep: 15,
    stipendMul: 1,
    betrayMul: 0.5,
    repMul: 0.8,
    note: '宽以待下：易收徒，叛者少，声望积得慢。',
  },
  {
    id: 'zhong',
    name: '中',
    admit: 20,
    upkeep: 20,
    stipendMul: 1,
    betrayMul: 1,
    repMul: 1,
    note: '不宽不严：门规如常。',
  },
  {
    id: 'yan',
    name: '严',
    admit: 25,
    upkeep: 30,
    stipendMul: 1.5,
    betrayMul: 1.6,
    repMul: 1.25,
    note: '严刑峻法：声望积得快，离心也快。',
  },
];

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
export function schoolRuleOf(view: Record<string, unknown>): SchoolRule | null {
  const school = rec(view.school);
  if (!school.rule && !school.name) return null;
  return SCHOOL_RULES.find((rule) => rule.id === school.rule) ?? SCHOOL_RULES[1]!;
}
export function schoolUpkeep(view: Record<string, unknown>): number {
  const rule = schoolRuleOf(view);
  if (!rule) return 0;
  const rep = num(rec(view.school).rep);
  return Math.max(5, rule.upkeep - Math.min(6, Math.floor(rep / 20) * 2));
}
export function discipleStipend(view: Record<string, unknown>): number {
  return Math.max(1, Math.round(10 * (schoolRuleOf(view)?.stipendMul ?? 1)));
}
export function relationMaintenanceCosts(
  view: Record<string, unknown>,
): { name: string; stones: number }[] {
  const costs: { name: string; stones: number }[] = [];
  const school = rec(view.school);
  if (schoolRuleOf(view))
    costs.push({ name: `山门维护 · ${String(school.name ?? '')}`, stones: schoolUpkeep(view) });
  const stipend = discipleStipend(view);
  for (const value of arr(view.disciples)) {
    const disciple = rec(value);
    if (disciple.stay)
      costs.push({ name: `弟子供奉 · ${String(disciple.name ?? '门人')}`, stones: stipend });
  }
  return costs;
}
export function discipleSendRisk(
  view: Record<string, unknown>,
  disciple: Record<string, unknown>,
): number {
  let risk = 0.12;
  if (num(disciple.bond) < 0) risk += 0.1;
  const rule = schoolRuleOf(view);
  if (rule?.id === 'yan') risk += 0.06;
  if (rule?.id === 'kuan') risk -= 0.04;
  if (num(view.arrears) > 0) risk += 0.05;
  return Math.max(0.04, Math.min(0.5, risk));
}
export function discipleBetrayChance(
  view: Record<string, unknown>,
  disciple: Record<string, unknown>,
): number {
  const bond = num(disciple.bond);
  let chance = 0;
  if (bond <= -40) chance += 0.27;
  else if (bond <= -20) chance += 0.12;
  const rule = schoolRuleOf(view);
  if (bond < 10 && rule?.id === 'yan') chance += 0.06;
  if (num(view.arrears) > 0) chance += 0.05;
  return Math.max(0, Math.min(0.6, chance * (rule?.betrayMul ?? 1)));
}
export function discipleStage(
  view: Record<string, unknown>,
  disciple: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
) {
  const rows = Array.isArray(content.DISCIPLE_STAGE) ? content.DISCIPLE_STAGE : [];
  let stage = rec(rows[0]);
  for (const value of rows) {
    const row = rec(value);
    if (num(disciple.days) >= num(row.need)) stage = row;
  }
  return { key: String(stage.key ?? 'ru'), name: String(stage.name ?? '入门') };
}
function emit(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' = '',
  cat: 'npc' | 'trade' = 'npc',
): void {
  ctx.emit({ type: 'log', text, cls, cat });
}
function recordOut(
  ctx: CmdCtx,
  disciple: Record<string, unknown>,
  kind: string,
  cause: string,
): void {
  const view = gameView(ctx.s);
  const out = arr(view.disciplesOut);
  out.push({
    name: disciple.name,
    bond: disciple.bond,
    at: `${ctx.s.meta.year}年${ctx.s.meta.month}月`,
    kind,
    cause,
    npcId: disciple.npcId ?? null,
  });
  view.disciplesOut = out;
}
function removeDisciple(ctx: CmdCtx, id: string): Record<string, unknown> | null {
  const view = gameView(ctx.s);
  const list = arr(view.disciples);
  const index = list.findIndex((value) => rec(value).id === id);
  if (index < 0) return null;
  const [disciple] = list.splice(index, 1);
  view.disciples = list;
  return rec(disciple);
}
function selfBetray(ctx: CmdCtx, id: string): void {
  const disciple = removeDisciple(ctx, id);
  if (!disciple) return;
  recordOut(ctx, disciple, 'betray', '夜遁');
  const view = gameView(ctx.s);
  const school = rec(view.school);
  if (schoolRuleOf(view)) {
    school.rep = Math.max(0, num(school.rep) - 4);
    view.school = school;
  }
  view.fame = Math.max(0, num(view.fame) - 2);
  const tally = rec(view.tally);
  tally.dpBetray = num(tally.dpBetray) + 1;
  view.tally = tally;
  emit(
    ctx,
    `${String(disciple.name ?? '弟子')}夜里卷了自己的东西下山。山门没拦——门规里没写这一条。`,
    'danger',
  );
}
export function settleRelationsMonth(ctx: CmdCtx): void {
  const view = gameView(ctx.s);
  if (ctx.s.meta.phase !== 'play') return;
  for (const value of [...arr(view.disciples)]) {
    const disciple = rec(value);
    if (disciple.alive === false) continue;
    if (disciple.stay) {
      disciple.days = num(disciple.days) + 5;
      disciple.stage = discipleStage(view, disciple, ctx.c).key;
      if (num(view.arrears) > 0) {
        disciple.bond = num(disciple.bond) - 3;
        emit(
          ctx,
          `弟子的供奉又拖了一月，${String(disciple.name ?? '弟子')}当面没说，转身时门带得很重。`,
          'danger',
        );
      }
    }
    const chance = discipleBetrayChance(view, disciple);
    if (chance > 0 && ctx.rng.next() < chance) selfBetray(ctx, String(disciple.id));
    else if (num(disciple.bond) <= -20)
      emit(
        ctx,
        `${String(disciple.name ?? '弟子')}近来不与你照面。门里有人在传，说他要走。`,
        'danger',
      );
  }
  const school = rec(view.school);
  if (schoolRuleOf(view)) {
    if (num(view.stones) < schoolUpkeep(view))
      emit(
        ctx,
        `山门这个月的香烛还没着落。${String(school.name ?? '')}的门人开始互相看。`,
        'danger',
        'trade',
      );
    if (num(view.arrears) > 0) {
      school.rep = Math.max(0, num(school.rep) - 2);
      view.school = school;
      emit(ctx, '上月开销没缴清，山门外来打听的人少了一些。声望 −2。', 'danger', 'trade');
    }
  }

  // 人情债：欠账越积越重，久了会损害名声，也会有人上门讨要。
  // debt 是"未清欠账的月数累计"，随 arrears 增长、清账后回落。
  const arrears = num(view.arrears);
  const debt = num(view.debt);
  if (arrears > 0) {
    const next = Math.min(99, debt + arrears);
    view.debt = next;
    // 欠太久：损害名声，并有人上门。
    if (next >= 6 && next % 6 === 0) {
      view.fame = Math.max(0, num(view.fame) - 2);
      emit(ctx, '欠下的人情拖成了话柄，提起你的人时多了几分轻慢。名望 −2。', 'danger', 'npc');
      ctx.emit({
        type: 'prompt',
        promptId: 'debt-call',
        title: '故人上门',
        payload: { debt: next, arrears },
      });
    }
  } else if (debt > 0) {
    // 清账：人情债随时间消解，但不一次性抹平。
    view.debt = Math.max(0, debt - 1);
    if (debt - 1 <= 0) emit(ctx, '欠下的人情终于还清，行走江湖时腰杆直了几分。', 'good', 'npc');
  }

  settleNpcLifelines(ctx, view);
}

/**
 * 方向四 · NPC 自主生命线（月结）。
 *
 * 解决"世界是静的"：玩家不操作，故人也在修行、破境、老去。
 * 铁律：
 *   · 只用现有 `npcs` 活字段（met/alive/fav/disciple）+ 内容表 NPC_POOL.realm/age
 *     与 XIAN_REALMS.need/life，**不新增状态字段、不升 STATE_VERSION**。
 *   · 纯算术推进，**不掷 ctx.rng**——不扰动黄金样本的随机游标，也不让世界演化不可复现。
 *   · 只推进"已结识且存活"的具名 NPC；未结识的不动（世界因玩家的遇见而展开）。
 *   · 每条变化 emit 一条 npc 类纪事（进 chronicle，可被传记选中）；一年最多一条，避免刷屏。
 *   · 不虚构不存在的人：只处理 NPC_POOL 里的具名角色。
 */
function settleNpcLifelines(ctx: CmdCtx, view: Record<string, unknown>): void {
  const npcs = rec(view.npcs);
  const pool = Array.isArray(ctx.c.NPC_POOL) ? (ctx.c.NPC_POOL as Record<string, unknown>[]) : [];
  const realms = Array.isArray(ctx.c.XIAN_REALMS) ? (ctx.c.XIAN_REALMS as Record<string, unknown>[]) : [];
  let changed = false;

  for (const member of pool) {
    const id = String(member.id ?? '');
    if (!id) continue;
    const npc = rec(npcs[id]);
    if (npc.met === undefined || npc.alive === false) continue;

    const baseRealm = Math.max(0, num(member.realm));
    const baseAge = num(member.age, 20);
    const elapsed = num(npc.elapsed);
    const years = Math.floor(elapsed / 12);
    const realmIdx = num(npc.realm, baseRealm);
    const realmRow = realms[realmIdx] ?? {};
    const nextRow = realms[realmIdx + 1] ?? null;
    const name = String(member.name ?? id);

    // 寿元：跨过当前境界寿元则坐化（世界自己在流动，玩家无法挽留）。
    const life = num(realmRow.life, 120);
    if (baseAge + years >= life) {
      npc.alive = false;
      npc.fate = '寿终';
      npc.realm = realmIdx;
      npcs[id] = npc;
      changed = true;
      emit(
        ctx,
        `${name}的寿元到了。听说他在一个清晨没能醒来，走的很安静。`,
        'danger',
        'npc',
      );
      continue;
    }

    // 修炼：每月积累修为；到门槛则破境升一重（封顶于内容表末重）。
    const progress = num(npc.progress) + 3;
    const need = nextRow ? num(nextRow.need, 9999) : 9999;
    if (nextRow && progress >= need) {
      npc.realm = realmIdx + 1;
      npc.progress = 0;
      changed = true;
      emit(
        ctx,
        `${name}闭关数月，一朝破境，已是${String(nextRow.name ?? '')}。`,
        'good',
        'npc',
      );
    } else if (nextRow) {
      npc.progress = progress;
      // 破境在望那年提醒一次，让玩家意识到"他也在变强"。
      if (need > 0 && progress + 36 >= need && years > 0 && years % 3 === 0) {
        changed = true;
        emit(ctx, `听说${name}近来闭关不出，气息比往年沉了几分。`, '', 'npc');
      }
    }

    npc.elapsed = elapsed + 1;
    npcs[id] = npc;
    changed = true;
  }

  if (changed) view.npcs = npcs;
}
