import type { Command, CmdCtx } from '../../engine/ctx.ts';
import { CoreError } from '../../errors.ts';
import { requirePlay } from '../cultivate/shared.ts';
import {
  arr,
  discipleStage,
  discipleSendRisk,
  num,
  rec,
  SCHOOL_RULES,
  schoolRuleOf,
} from '../../rules/relations.ts';
import { advance, bump, ledger, log, set, spend, stat, v, vn } from '../../rules/world.ts';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
const nameOf = (ctx: CmdCtx, id: string): string => {
  const pool = Array.isArray(ctx.c.NPC_POOL) ? ctx.c.NPC_POOL : [];
  const row = rec(pool.find((value) => rec(value).id === id));
  return String(row.name ?? id);
};
const disciple = (ctx: CmdCtx, id: string): Record<string, unknown> | null => {
  const found = arr(v(ctx).disciples).find((value) => rec(value).id === id);
  return found ? rec(found) : null;
};
const updateDisciple = (ctx: CmdCtx, id: string, next: Record<string, unknown>): void => {
  const list = arr(v(ctx).disciples);
  const index = list.findIndex((value) => rec(value).id === id);
  if (index >= 0) list[index] = next;
  set(ctx, 'disciples', list);
};
const stageOf = (ctx: CmdCtx, value: Record<string, unknown>) =>
  discipleStage(v(ctx), value, ctx.c);
const stamp = (ctx: CmdCtx): string => `${ctx.s.meta.year}年${ctx.s.meta.month}月`;
const recordOut = (ctx: CmdCtx, value: Record<string, unknown>, kind: string, cause = ''): void => {
  const out = arr(v(ctx).disciplesOut);
  out.push({
    name: value.name,
    bond: value.bond,
    at: stamp(ctx),
    kind,
    cause,
    npcId: value.npcId ?? null,
  });
  set(ctx, 'disciplesOut', out);
};
const removeDisciple = (ctx: CmdCtx, id: string): Record<string, unknown> | null => {
  const list = arr(v(ctx).disciples);
  const index = list.findIndex((value) => rec(value).id === id);
  if (index < 0) return null;
  const [removed] = list.splice(index, 1);
  set(ctx, 'disciples', list);
  return rec(removed);
};
const markNpc = (ctx: CmdCtx, value: Record<string, unknown>, alive: boolean): void => {
  const id = String(value.npcId ?? '');
  if (!id) return;
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[id]);
  if (!npc.id && !npc.met) return;
  npc.alive = alive;
  npcs[id] = npc;
  set(ctx, 'npcs', npcs);
};

export const cmdDiscipleAdd: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  const npcs = rec(v(ctx).npcs);
  const npc = rec(npcs[id]);
  const row = (Array.isArray(ctx.c.NPC_POOL) ? ctx.c.NPC_POOL : []).find(
    (value) => rec(value).id === id,
  );
  if (!row || !npc.met) throw new CoreError('COMMAND_PRECONDITION', '尚未见过此人');
  const need = schoolRuleOf(v(ctx))?.admit ?? 20;
  if (num(npc.fav) < need) throw new CoreError('COMMAND_PRECONDITION', `好感不足（须 ${need}）`);
  const list = arr(v(ctx).disciples);
  const limit = num(ctx.c.DISCIPLE_LIMIT, 3);
  if (list.length >= limit)
    throw new CoreError('COMMAND_PRECONDITION', `门下已满（上限 ${limit} 人）`);
  const value = {
    id: `dp_${ctx.s.meta.turn}_${list.length}`,
    name: nameOf(ctx, id),
    days: 0,
    bond: num(npc.fav),
    alive: true,
    stage: 'ru',
    npcId: id,
  };
  list.push(value);
  set(ctx, 'disciples', list);
  npc.disciple = true;
  npcs[id] = npc;
  set(ctx, 'npcs', npcs);
  if (value.bond <= -40) bump(ctx, 'badDisciple');
  log(ctx, `${value.name}跪下去，磕了三个头。你受了。`, 'good', 'npc');
  advance(ctx, 1);
};

export const cmdMasterTaken: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const id = args?.id ?? '';
  if (v(ctx).masterId) throw new CoreError('COMMAND_PRECONDITION', '你已有师承');
  const npc = rec(rec(v(ctx).npcs)[id]);
  if (!npc.met) throw new CoreError('COMMAND_PRECONDITION', '尚未见过此人');
  if (num(npc.fav) < 30) throw new CoreError('COMMAND_PRECONDITION', '好感不足（需 30）');
  set(ctx, 'masterId', id);
  log(ctx, `你向${nameOf(ctx, id)}行了礼。他受了，也没多说什么。`, 'good', 'npc');
  advance(ctx, 1);
};

export const cmdDiscipleTeach: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const value = disciple(ctx, args?.id ?? '');
  if (!value || value.alive === false) throw new CoreError('COMMAND_PRECONDITION', '没有这个弟子');
  value.days = num(value.days) + 30;
  value.bond = clamp(num(value.bond) + 8, -99, 100);
  value.stage = stageOf(ctx, value).key;
  updateDisciple(ctx, String(value.id), value);
  log(ctx, '你教了一旬。他学得慢，但没走神。', '', 'npc');
  advance(ctx, 1);
};

export const cmdDiscipleGraduate: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const value = disciple(ctx, args?.id ?? '');
  if (!value) throw new CoreError('COMMAND_PRECONDITION', '没有这个弟子');
  if (stageOf(ctx, value).key !== 'chu')
    throw new CoreError('COMMAND_PRECONDITION', '还没到出师的火候');
  removeDisciple(ctx, String(value.id));
  recordOut(ctx, value, 'graduate');
  set(ctx, 'stones', vn(ctx, 'stones') + 300);
  ledger(ctx, 'in', '弟子出师束脩', 300);
  const rule = schoolRuleOf(v(ctx));
  if (rule) {
    const school = rec(v(ctx).school);
    const gain = Math.round(8 * rule.repMul);
    school.rep = Math.max(0, num(school.rep) + gain);
    set(ctx, 'school', school);
    log(ctx, `弟子出师，道统声望 +${gain}。`, 'good', 'npc');
  }
  log(ctx, `${String(value.name ?? '弟子')}出师了。走的时候回头看了一眼，没说话。`, 'good', 'npc');
  advance(ctx, 1);
};

export const cmdDiscipleBetray: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const value = disciple(ctx, args?.id ?? '');
  if (!value) throw new CoreError('COMMAND_PRECONDITION', '没有这个弟子');
  removeDisciple(ctx, String(value.id));
  recordOut(ctx, value, 'betray', '逐出');
  bump(ctx, 'badDisciple');
  set(ctx, 'karma', vn(ctx, 'karma') + 10);
  log(ctx, `你把他逐出门墙。${String(value.name ?? '弟子')}站在门外，很久才走。`, 'danger', 'npc');
};

export const cmdDiscipleStay: Command<{ id: string; stay: boolean }> = (ctx, args) => {
  requirePlay(ctx);
  const value = disciple(ctx, args?.id ?? '');
  if (!value) throw new CoreError('COMMAND_PRECONDITION', '没有这个弟子');
  if (args?.stay && stageOf(ctx, value).key === 'ru')
    throw new CoreError('COMMAND_PRECONDITION', '火候未到，先授业到承教');
  value.stay = args?.stay === true;
  updateDisciple(ctx, String(value.id), value);
  log(
    ctx,
    value.stay
      ? `${String(value.name ?? '弟子')}留在山中任执事，替你收帖、记账、看门。`
      : `${String(value.name ?? '弟子')}卸了执事的差事，回自己屋里去了。`,
    value.stay ? 'good' : '',
    'npc',
  );
  if (value.stay) advance(ctx, 1);
};

export const cmdDiscipleSend: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const value = disciple(ctx, args?.id ?? '');
  if (!value) throw new CoreError('COMMAND_PRECONDITION', '没有这个弟子');
  if (stageOf(ctx, value).key === 'ru')
    throw new CoreError('COMMAND_PRECONDITION', '火候未到，出门也是白走');
  if (ctx.rng.next() < discipleSendRisk(v(ctx), value)) {
    removeDisciple(ctx, String(value.id));
    recordOut(ctx, value, 'died', '历练折损');
    markNpc(ctx, value, false);
    bump(ctx, 'dpFuneral');
    if (num(value.bond) >= 60) bump(ctx, 'npcFuneral');
    const cost = vn(ctx, 'stones') >= 30 ? 30 : 0;
    if (cost) spend(ctx, cost, '弟子葬礼');
    log(
      ctx,
      `${String(value.name ?? '弟子')}没能回来。你替其收了尸骨，葬在山后。${cost ? '（葬礼 −30 石）' : '（连一口薄棺也是赊的）'}`,
      'danger',
      'npc',
    );
  } else {
    value.days = num(value.days) + 45;
    value.bond = num(value.bond) - 3;
    value.stage = stageOf(ctx, value).key;
    updateDisciple(ctx, String(value.id), value);
    log(
      ctx,
      `${String(value.name ?? '弟子')}出门历练归来，带回一身风尘和一封没写完的信。`,
      'good',
      'npc',
    );
  }
  advance(ctx, 1);
};

export const cmdSchoolFound: Command<{ ruleId: string; name?: string }> = (ctx, args) => {
  requirePlay(ctx);
  if (v(ctx).school) throw new CoreError('COMMAND_PRECONDITION', '已有道统');
  if (vn(ctx, 'stones') < 800) throw new CoreError('COMMAND_PRECONDITION', '灵石不足（需 800）');
  if (!arr(v(ctx).disciples).length && !arr(v(ctx).disciplesOut).length)
    throw new CoreError('COMMAND_PRECONDITION', '门下无人，立不起门户');
  const rule = SCHOOL_RULES.find((item) => item.id === args?.ruleId) ?? SCHOOL_RULES[1]!;
  const name =
    String(args?.name ?? '')
      .trim()
      .slice(0, 8) || '青庐';
  spend(ctx, 800, '立道统');
  set(ctx, 'school', {
    name,
    rule: rule.id,
    site: v(ctx).place,
    rep: 0,
    founded: { y: ctx.s.meta.year, m: ctx.s.meta.month },
  });
  bump(ctx, 'foundedSect');
  log(
    ctx,
    `你在山门上刻下「${name}」二字，门规取「${rule.name}」。刻得很深，怕后人磨去。`,
    'good',
    'npc',
  );
  advance(ctx, 1);
};

export const cmdSchoolLecture: Command = (ctx) => {
  requirePlay(ctx);
  const list = arr(v(ctx).disciples);
  if (!schoolRuleOf(v(ctx))) throw new CoreError('COMMAND_PRECONDITION', '尚未立道统');
  if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '堂下无人，讲给谁听');
  const rule = schoolRuleOf(v(ctx))!;
  const extra = stat(ctx, 'insight') >= 13 ? 2 : 0;
  for (const value of list) {
    const item = rec(value);
    item.days = num(item.days) + 10;
    item.bond = num(item.bond) + 2;
    item.stage = stageOf(ctx, item).key;
  }
  set(ctx, 'disciples', list);
  const school = rec(v(ctx).school);
  const gain = Math.round(3 * rule.repMul) + extra;
  school.rep = Math.max(0, num(school.rep) + gain);
  set(ctx, 'school', school);
  log(
    ctx,
    `你在堂上讲了一旬。${extra ? '有些话不必点透，聪慧的人自己会接下去。' : '底下有人打盹，有人记了半页。'}声望 +${gain}。`,
    'good',
    'npc',
  );
  advance(ctx, 1);
};

export const cmdSchoolRule: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const current = schoolRuleOf(v(ctx));
  const next = SCHOOL_RULES.find((rule) => rule.id === args?.id);
  if (!current || !next || current.id === next.id)
    throw new CoreError('COMMAND_PRECONDITION', '无效门规');
  if (!spend(ctx, 50, '改门规')) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  const school = rec(v(ctx).school);
  school.rule = next.id;
  school.rep = Math.max(0, num(school.rep) - 2);
  set(ctx, 'school', school);
  log(ctx, `你把门规改成「${next.name}」。${next.note}`, '', 'npc');
  advance(ctx, 1);
};

export const cmdSchoolMove: Command = (ctx) => {
  requirePlay(ctx);
  const school = rec(v(ctx).school);
  if (!schoolRuleOf(v(ctx))) throw new CoreError('COMMAND_PRECONDITION', '尚未立道统');
  if (school.site === v(ctx).place) throw new CoreError('COMMAND_PRECONDITION', '山门已在此处');
  if (!spend(ctx, 200, '迁山门')) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
  school.site = v(ctx).place;
  school.rep = Math.max(0, num(school.rep) - 2);
  set(ctx, 'school', school);
  log(ctx, '你把山门迁到了此地。旧匾卸下来时，木屑落了一地。', '', 'npc');
  advance(ctx, 1);
};
