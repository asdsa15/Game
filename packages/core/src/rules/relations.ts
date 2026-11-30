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
}
