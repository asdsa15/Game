import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { alignedNpcFavor } from './alignment.ts';
import { clamp, num, sharedNum, stat, table } from './base.ts';
import { appendLedger } from './world-ledger.ts';

export type TimedChoice = 'go' | 'rush' | 'fate' | 'skip' | 'beast';

export interface TimedStoryBranch {
  id: string;
  kind: string;
  label: string;
  artKey: string;
  hint: string;
}

export interface TimedStoryShot {
  id: string;
  stage: string;
  desc: string;
  artKey: string;
}

export interface TimedStoryClue {
  source: string;
  text: string;
}

/** `TIMED_STORIES` 内容表行（静态文案 / 分支 / 图键 / 只读线索位，A1b 迁移自 core 常量）。 */
export interface TimedStoryRow {
  id: string;
  name: string;
  desc: string;
  secret?: string;
  insightHint?: string;
  missNote: string;
  deadline?: string;
  artKey?: string;
  branches?: TimedStoryBranch[];
  shots?: TimedStoryShot[];
  clues?: TimedStoryClue[];
}

export interface TimedEventInfo {
  id: string;
  name: string;
  description: string;
  secret?: string;
  insightHint?: string;
  missNote: string;
  cost: number;
  fateLabel?: string;
  fateNote?: string;
  fateCost?: number;
  canRush: boolean;
  canFate: boolean;
  /** D3 二批动作分支：遣随行灵兽探路（须有主战灵兽，结果落 lastStoryOutcome）。 */
  canBeast: boolean;
  beastLabel?: string;
  beastName?: string;
  /** 统一期限口径（内容表提供，缺省「本月之内」）。 */
  deadline?: string;
  artKey?: string;
  branches?: TimedStoryBranch[];
  shots?: TimedStoryShot[];
  clues?: TimedStoryClue[];
  /** 邀约对象在挂起时固化（A1b）；旧档无此键时由前端/core 按现状回落。 */
  actorId?: string;
  actorName?: string;
}

interface TimedResult {
  text: string;
  branchId?: string;
}

interface TimedDefinition {
  id: string;
  name: string;
  month: number;
  yearMod?: number;
  /** 兜底文案：内容表 `TIMED_STORIES` 缺失时使用（旧内容包 / 精简测试桩）。 */
  desc: string;
  secret?: string;
  insightHint?: string;
  missNote: string;
  cond: (view: Record<string, unknown>, content: Readonly<Record<string, unknown>>) => boolean;
  cost?: number;
  attend: (ctx: CmdCtx) => string | TimedResult;
  miss: (ctx: CmdCtx) => string;
  fate?: {
    label: string;
    cost?: number;
    effect: (ctx: CmdCtx) => string | TimedResult;
  };
  /** D3：二批动作分支（遣灵兽探路等），必须先落 lastStoryOutcome 再出图出文（M4）。 */
  beast?: {
    effect: (ctx: CmdCtx) => string | TimedResult;
  };
}

/** 最近一次图文机缘的结构化结果（M4：新动作分支必须先有结果载体）。 */
export interface StoryOutcome {
  id: string;
  branchId: string;
  actorId?: string;
  text: string;
  deltas: Record<string, number>;
  turn: number;
}

function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** 随行灵兽（barn[warBeast]）的只读身份；没有主战灵兽返回 null。 */
export function warBeastOfView(view: Record<string, unknown>): { id: string; name: string } | null {
  const barn = arr(view.barn);
  if (!barn.length) return null;
  const index = Math.max(0, Math.min(barn.length - 1, Math.trunc(num(view.warBeast))));
  const beast = rec(barn[index]);
  const id = String(beast.id ?? '');
  if (!id) return null;
  return { id, name: String(beast.name ?? id) };
}

function warBeastOf(ctx: CmdCtx): { id: string; name: string } | null {
  return warBeastOfView(gameView(ctx.s));
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function set(ctx: CmdCtx, key: string, value: unknown): void {
  gameView(ctx.s)[key] = value;
}

function get(ctx: CmdCtx, key: string): number {
  return sharedNum(ctx, key);
}

function add(ctx: CmdCtx, key: string, value: number): void {
  set(ctx, key, get(ctx, key) + value);
}

function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'story' });
}

function pay(ctx: CmdCtx, amount: number, label: string): boolean {
  if (get(ctx, 'stones') < amount) return false;
  add(ctx, 'stones', -amount);
  const ledger = rec(gameView(ctx.s).ledger);
  const expense = arr(ledger.expense);
  expense.push({ label, amount });
  ledger.expense = expense;
  set(ctx, 'ledger', ledger);
  return true;
}

function schoolRep(ctx: CmdCtx, amount: number): void {
  const school = rec(gameView(ctx.s).school);
  if (!school.id && !school.name && !school.rule) return;
  school.rep = Math.max(0, num(school.rep) + amount);
  set(ctx, 'school', school);
}

function bestSoul(ctx: CmdCtx): { id: string; name: string; rec: Record<string, unknown> } | null {
  const npcs = rec(gameView(ctx.s).npcs);
  const pool = table<Record<string, unknown>[]>(ctx, 'NPC_POOL');
  let best: { id: string; name: string; rec: Record<string, unknown> } | null = null;
  for (const [id, value] of Object.entries(npcs)) {
    const record = rec(value);
    const row = pool.find((npc) => npc.id === id);
    if (!record.met || record.alive === false || num(record.fav) < 40 || !row) continue;
    if (!best || num(record.fav) > num(best.rec.fav)) {
      best = { id, name: String(row.name ?? id), rec: record };
    }
  }
  return best;
}

type SoulLookup =
  | { ok: true; soul: { id: string; name: string; rec: Record<string, unknown> } }
  | { ok: false; reason: string };

/**
 * 取本次时限事件的邀约对象：挂起时已固化 `actorId` 就只认它（T02 防漂移），
 * 旧档没有 `actorId` 时才回落到结算时重算。
 */
function soulFor(ctx: CmdCtx, pending: Record<string, unknown>): SoulLookup {
  const fixedId = typeof pending.actorId === 'string' ? pending.actorId : '';
  if (!fixedId) {
    const soul = bestSoul(ctx);
    return soul ? { ok: true, soul } : { ok: false, reason: '你赶到时，席已经散了。' };
  }
  const npcs = rec(gameView(ctx.s).npcs);
  const record = rec(npcs[fixedId]);
  const pool = table<Record<string, unknown>[]>(ctx, 'NPC_POOL');
  const row = pool.find((npc) => rec(npc).id === fixedId);
  const name = String(row?.name ?? record.name ?? pending.actorName ?? fixedId);
  if (!record.met || !row) return { ok: false, reason: `${name}已不在原处，这趟约赴不成了。` };
  if (record.alive === false) return { ok: false, reason: `${name}已经坐化，此约无人可赴。` };
  return { ok: true, soul: { id: fixedId, name, rec: record } };
}

const DEFINITIONS: TimedDefinition[] = [
  {
    id: 'birthday',
    name: '故人生辰',
    month: 7,
    desc: '门缝里压着一张帖子：故人生辰，请你过府一叙。',
    secret: '你看出帖上的墨是今天才干的——不是忘了送，是犹豫了很久才送。',
    missNote: '不去，对方会记得。',
    cond: (view, content) => {
      const pool = Array.isArray(content.NPC_POOL) ? content.NPC_POOL : [];
      return Object.entries(rec(view.npcs)).some(([id, value]) => {
        const npc = rec(value);
        return (
          npc.met &&
          npc.alive !== false &&
          num(npc.fav) >= 40 &&
          pool.some((row) => rec(row).id === id)
        );
      });
    },
    cost: 50,
    attend: (ctx) => {
      const pending = rec(gameView(ctx.s).timed);
      const lookup = soulFor(ctx, pending);
      if (!lookup.ok) return lookup.reason;
      const { soul } = lookup;
      const npcs = rec(gameView(ctx.s).npcs);
      const npc = rec(npcs[soul.id]);
      npc.fav = clamp(num(npc.fav) + alignedNpcFavor(ctx, soul.id, 8), 0, 120);
      npcs[soul.id] = npc;
      set(ctx, 'npcs', npcs);
      return `你把礼物放下。${soul.name}看了一眼，没说什么，给你满了一杯。`;
    },
    miss: (ctx) => {
      const pending = rec(gameView(ctx.s).timed);
      const lookup = soulFor(ctx, pending);
      if (!lookup.ok) return lookup.reason;
      const { soul } = lookup;
      const npcs = rec(gameView(ctx.s).npcs);
      const npc = rec(npcs[soul.id]);
      npc.fav = clamp(num(npc.fav) + alignedNpcFavor(ctx, soul.id, -3), 0, 120);
      npcs[soul.id] = npc;
      set(ctx, 'npcs', npcs);
      return `${soul.name}的生辰过了。席上留了一个空位，后来被别人坐了。`;
    },
  },
  {
    id: 'sect_meet',
    name: '宗门大比',
    month: 6,
    desc: '宗门大比开了擂台。同门都在看，长老也在看。',
    secret: '你看出台上那几位看你的眼神，不像在看一个弟子。',
    missNote: '不去，位次会被别人顶上去。',
    cond: (view) => !!view.sect,
    attend: (ctx) => {
      add(ctx, 'fame', 8);
      const sect = rec(gameView(ctx.s).sect);
      sect.contrib = num(sect.contrib) + 10;
      set(ctx, 'sect', sect);
      return '你在擂台上站到了最后一场。声望 +8，宗门贡献 +10。';
    },
    miss: (ctx) => {
      set(ctx, 'fame', Math.max(0, get(ctx, 'fame') - 2));
      return '大比散了。你的名字没出现在榜上，声望 −2。';
    },
  },
  {
    id: 'ruin_open',
    name: '遗迹开启',
    month: 9,
    yearMod: 1,
    desc: '西边的山壁裂了一道门。有人说是上古洞府，本月内合上。',
    secret: '你看出山壁上的符纹是新的——这一处，才被人动过。',
    insightHint: '你看这开启的时辰，像是有人预先算过。里面未必只有机缘。',
    missNote: '错过就是错过，遗迹不等人。',
    cond: (view) => num(view.xRealm) >= 2,
    attend: (ctx) => {
      set(ctx, 'hp', Math.max(1, get(ctx, 'hp') - 15));
      add(ctx, 'stones', 300);
      schoolRep(ctx, 5);
      return '你从塌了一半的甬道里出来，怀里多了些东西，背上多了一道口子。灵石 +300。';
    },
    miss: () => '山壁合上了。后来有人在里面找到半截剑，不是你。',
    fate: {
      label: '循仙缘深入',
      effect: (ctx) => {
        if (ctx.rng.next() < 0.5) {
          add(ctx, 'stones', 800);
          return {
            branchId: 'fate_enter',
            text: '你没有走正路。仙缘引你穿过一道不该存在的门，里面静得像另一个人的梦。灵石 +800。',
          };
        }
        set(ctx, 'hp', Math.max(1, get(ctx, 'hp') - 40));
        add(ctx, 'stones', 100);
        return {
          branchId: 'fate_warm',
          text: '门后不是宝库。你退出来时，气血逆冲，只带出一块温热的石头。',
        };
      },
    },
    beast: {
      effect: (ctx) => {
        const beast = warBeastOf(ctx);
        const name = beast?.name ?? '随行灵兽';
        add(ctx, 'stones', 150);
        schoolRep(ctx, 3);
        return {
          branchId: 'beast_scout',
          text: `${name}先钻进裂隙，绕着碎石转了一圈，把你引到一条没塌的侧道。你从里面取了些东西，衣襟未破。灵石 +150，道统声望 +3。`,
        };
      },
    },
  },
  {
    id: 'old_feud',
    name: '旧仇约期',
    month: 11,
    desc: '旧仇把约期写在闹市：十一月，城西，只你一人来。',
    secret: '你看出约期故意写在人多的地方——他要的是让人看见。',
    missNote: '不去，这笔账会跟着你过冬。',
    cond: (view) => !!view.enemy || num(view.karma) >= 30,
    attend: (ctx) => {
      set(ctx, 'hp', Math.max(1, get(ctx, 'hp') - 20));
      set(ctx, 'karma', Math.max(0, get(ctx, 'karma') - 10));
      set(ctx, 'enemy', false);
      add(ctx, 'fame', 6);
      return '城西没有旁人。你们把话说完了，也把账算了。声望 +6，业力 −10。';
    },
    miss: () => '你没有去。城西那盏灯亮了一夜，第二天灭了。',
    fate: {
      label: '以仙缘化敌',
      cost: 200,
      effect: (ctx) => {
        set(ctx, 'enemy', false);
        set(ctx, 'karma', Math.max(0, get(ctx, 'karma') - 15));
        add(ctx, 'fame', 3);
        return '你没有拔剑。你说了一个只有你们两人听得懂的名字。他走了，账也走了。';
      },
    },
  },
  {
    id: 'plague_aid',
    name: '疫病济世',
    month: 8,
    desc: '山下起了疫病。有人跪在山门外，求你出手。',
    secret: '你看出病气里有术法的手笔，不是天灾。',
    missNote: '不去，道统的名声也会跟着病。',
    cond: (view) => !!view.school,
    cost: 60,
    attend: (ctx) => {
      add(ctx, 'merit', 8);
      add(ctx, 'fame', 4);
      schoolRep(ctx, 5);
      return '你熬了七夜的药。疫病退了，山门外多了几双肯抬头看匾的眼睛。功德 +8，声望 +4/道统 +5。';
    },
    miss: (ctx) => {
      schoolRep(ctx, -2);
      return '你没有出手。疫病过去了，山门外的议论也过去了——只是没人再提你的名字。道统声望 −2。';
    },
  },
];

function definitionOf(id: string): TimedDefinition | undefined {
  return DEFINITIONS.find((event) => event.id === id);
}

/** 内容表优先、core 常量兜底：旧内容包没有 TIMED_STORIES 时照常可跑。 */
function storyRow(
  content: Readonly<Record<string, unknown>>,
  id: string,
): TimedStoryRow | undefined {
  const rows = content.TIMED_STORIES;
  if (!Array.isArray(rows)) return undefined;
  const row = rows.find((item) => rec(item).id === id);
  return row ? (rec(row) as unknown as TimedStoryRow) : undefined;
}

function textOr(fallback: string | undefined, preferred: string | undefined): string | undefined {
  return typeof preferred === 'string' && preferred.trim() ? preferred : fallback;
}

export function timedEventInfo(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): TimedEventInfo | null {
  const pending = rec(view.timed);
  const def = definitionOf(String(pending.id ?? ''));
  if (!def) return null;
  const story = storyRow(content, def.id);
  const secret = textOr(def.secret, story?.secret);
  const insightHint = textOr(def.insightHint, story?.insightHint);
  const actorId = typeof pending.actorId === 'string' ? pending.actorId : undefined;
  const actorName = typeof pending.actorName === 'string' ? pending.actorName : undefined;
  const beast = warBeastOfView(view);
  return {
    id: def.id,
    name: textOr(def.name, story?.name) ?? def.name,
    description: textOr(def.desc, story?.desc) ?? def.desc,
    ...(secret ? { secret } : {}),
    ...(insightHint ? { insightHint } : {}),
    missNote: textOr(def.missNote, story?.missNote) ?? def.missNote,
    cost: def.cost ?? 0,
    ...(def.fate
      ? {
          fateLabel: story?.branches?.find((b) => b.kind === 'fate')?.label ?? def.fate.label,
          fateNote: '仙缘 ≥ 13',
          fateCost: def.fate.cost ?? 0,
        }
      : {}),
    canRush: num(rec(view.stats).speed) >= 13,
    canFate: !!def.fate && num(rec(view.stats).fate) >= 13,
    canBeast: !!def.beast && !!beast,
    ...(def.beast
      ? { beastLabel: story?.branches?.find((b) => b.kind === 'beast')?.label ?? '遣灵兽探路' }
      : {}),
    ...(beast ? { beastName: beast.name } : {}),
    deadline: textOr('本月之内', story?.deadline),
    ...(story?.artKey ? { artKey: story.artKey } : {}),
    ...(story?.branches ? { branches: story.branches } : {}),
    ...(story?.shots ? { shots: story.shots } : {}),
    ...(story?.clues ? { clues: story.clues } : {}),
    ...(actorId ? { actorId } : {}),
    ...(actorName ? { actorName } : {}),
  };
}

/** 只读线索位：按玩家当前随行灵兽 / 体质 / 道伤 / 道统过滤，纯展示、零 RNG。 */
export function timedStoryClues(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): { source: string; text: string }[] {
  const pending = rec(view.timed);
  const story = storyRow(content, String(pending.id ?? ''));
  const rows = story?.clues ?? [];
  if (!rows.length) return [];
  const beast = rec(view.warBeast);
  const beastId = typeof beast.id === 'string' ? beast.id : '';
  const beastName = String(beast.name ?? beastId ?? '');
  const body = rec(rec(view.flags).bodyRoot);
  const hasBody = typeof body.activeBodyId === 'string' && body.activeBodyId.length > 0;
  const scar = rec(view.daoScar);
  const hasScar = num(scar.severity ?? scar.level ?? scar.count ?? view.daoScarSeverity) > 0;
  const hasOrthodoxy = !!view.school && Object.keys(rec(view.school)).length > 0;
  const available: Record<string, boolean> = {
    beast: !!beastId,
    body: hasBody,
    scar: hasScar,
    orthodoxy: hasOrthodoxy,
  };
  return rows
    .filter((clue) => available[clue.source])
    .map((clue) => ({
      source: clue.source,
      text: clue.text
        .replaceAll('{beast}', beastName || '随行灵兽')
        .replaceAll('{name}', String(pending.actorName ?? '故人')),
    }));
}

function normalizeResult(result: string | TimedResult): TimedResult {
  return typeof result === 'string' ? { text: result } : result;
}

function snapshot(ctx: CmdCtx, actorId?: string): Record<string, number> {
  const view = gameView(ctx.s);
  const sect = rec(view.sect);
  const npc = actorId ? rec(rec(view.npcs)[actorId]) : {};
  return {
    stones: get(ctx, 'stones'),
    hp: get(ctx, 'hp'),
    fame: get(ctx, 'fame'),
    karma: get(ctx, 'karma'),
    merit: get(ctx, 'merit'),
    contrib: num(sect.contrib),
    fav: num(npc.fav),
  };
}

function actorIdOf(ctx: CmdCtx, pending: Record<string, unknown>): string | undefined {
  if (typeof pending.actorId === 'string' && pending.actorId) return pending.actorId;
  const lookup = soulFor(ctx, pending);
  return lookup.ok ? lookup.soul.id : undefined;
}

function diffOf(
  before: Record<string, number>,
  after: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of Object.keys(before)) {
    const delta = (after[key] ?? 0) - (before[key] ?? 0);
    if (delta !== 0) out[key] = delta;
  }
  return out;
}

export interface StoryOutcomeInput {
  id: string;
  branchId: string;
  actorId?: string;
  text: string;
  deltas: Record<string, number>;
}

/** 写入结构化结果载体并同步因果簿（B3/D2 共同入口）。 */
export function writeStoryOutcome(ctx: CmdCtx, outcome: StoryOutcomeInput): void {
  // 黄金对照走 contentDraw:false，不写新键（M3 声明：预期差异 0）。
  if (ctx.contentDraw === false) return;
  const row: StoryOutcome = { ...outcome, turn: ctx.s.meta.turn };
  set(ctx, 'lastStoryOutcome', row);
  // 同时记入世界因果簿，供恩怨簿 / 年谱 / 舆图回看（幂等，按事件+分支+回合定 ID）。
  const storyName = storyRow(ctx.c, outcome.id)?.name ?? outcome.id;
  appendLedger(ctx, {
    id: `ledger:story:${outcome.id}:${outcome.branchId}:${ctx.s.meta.year}:${ctx.s.meta.month}`,
    kind: 'story',
    ...(outcome.actorId ? { actorIds: [outcome.actorId] } : {}),
    summary: `${storyName}：${outcome.text}`,
    data: { storyId: outcome.id, branchId: outcome.branchId, deltas: outcome.deltas },
  });
}

function recordOutcome(ctx: CmdCtx, outcome: StoryOutcomeInput): void {
  writeStoryOutcome(ctx, outcome);
}

function miss(ctx: CmdCtx, pending: Record<string, unknown>, branchId = 'miss'): void {
  const def = definitionOf(String(pending.id ?? ''));
  if (!def) return;
  const actorId = actorIdOf(ctx, pending);
  const before = snapshot(ctx, actorId);
  const text = def.miss(ctx);
  const after = snapshot(ctx, actorId);
  log(ctx, text, 'danger');
  recordOutcome(ctx, {
    id: def.id,
    branchId,
    ...(actorId ? { actorId } : {}),
    text,
    deltas: diffOf(before, after),
  });
}

export function resolveTimed(ctx: CmdCtx, choice: TimedChoice): boolean {
  const pending = rec(gameView(ctx.s).timed);
  const def = definitionOf(String(pending.id ?? ''));
  if (!def) return false;
  if (choice === 'skip') {
    set(ctx, 'timed', null);
    miss(ctx, pending, 'skip');
    return true;
  }
  if (choice === 'rush' && stat(ctx, 'speed') < 13) return false;
  if (choice === 'fate' && (!def.fate || stat(ctx, 'fate') < 13)) return false;
  if (choice === 'beast' && (!def.beast || !warBeastOf(ctx))) return false;
  // T02：邀约对象已失联/坐化时明确终止，不扣费、不漂移。
  if (def.id === 'birthday') {
    const lookup = soulFor(ctx, pending);
    if (!lookup.ok) {
      set(ctx, 'timed', null);
      log(ctx, lookup.reason, 'danger');
      recordOutcome(ctx, {
        id: def.id,
        branchId: 'aborted',
        ...(typeof pending.actorId === 'string' ? { actorId: pending.actorId } : {}),
        text: lookup.reason,
        deltas: {},
      });
      return true;
    }
  }
  const cost = choice === 'fate' ? (def.fate?.cost ?? 0) : (def.cost ?? 0);
  const label = choice === 'fate' ? def.fate?.label : undefined;
  const actorId = actorIdOf(ctx, pending);
  const before = snapshot(ctx, actorId);
  if (!pay(ctx, cost, `${label ?? def.name}（赴约）`)) return false;
  const result = normalizeResult(
    choice === 'beast' && def.beast
      ? def.beast.effect(ctx)
      : choice === 'fate' && def.fate
        ? def.fate.effect(ctx)
        : def.attend(ctx),
  );
  const after = snapshot(ctx, actorId);
  set(ctx, 'timed', null);
  if (choice === 'rush') {
    set(ctx, 'hp', Math.max(1, get(ctx, 'hp') - 8));
    log(ctx, '你连夜赶路，鞋底磨穿了。事情办完，人还在喘。', 'good');
  }
  log(ctx, result.text, 'good');
  recordOutcome(ctx, {
    id: def.id,
    branchId: result.branchId ?? choice,
    ...(actorId ? { actorId } : {}),
    text: result.text,
    deltas: diffOf(before, after),
  });
  return true;
}

export function settleTimedMonth(ctx: CmdCtx): void {
  const view = gameView(ctx.s);
  const pending = rec(view.timed);
  if (pending.id && ctx.s.meta.turn > num(pending.exp)) {
    miss(ctx, pending, 'expired');
    view.timed = null;
  }
  if (view.timed) return;
  const done = rec(view.timedDone);
  for (const def of DEFINITIONS) {
    if (ctx.s.meta.month !== def.month) continue;
    if (def.yearMod !== undefined && ((ctx.s.meta.year % 3) + 3) % 3 !== def.yearMod) continue;
    const key = `${def.id}:${ctx.s.meta.year}`;
    if (done[key]) continue;
    if (!def.cond(view, ctx.c)) continue;
    const story = storyRow(ctx.c, def.id);
    const name = textOr(def.name, story?.name) ?? def.name;
    const next: Record<string, unknown> = { id: def.id, name, exp: ctx.s.meta.turn };
    // A1b：挂起时固化邀约对象，后续 attend/miss 不再重算 bestSoul。
    // 黄金对照（contentDraw:false）不写该键，保证基线零漂移（M3 声明）。
    if (ctx.contentDraw !== false) {
      const actor = bestSoul(ctx);
      if (actor) {
        next.actorId = actor.id;
        next.actorName = actor.name;
      }
    }
    view.timed = next;
    done[key] = 1;
    const keys = Object.keys(done);
    if (keys.length > 80) {
      const floor = ctx.s.meta.year - 3;
      for (const old of keys) {
        const year = Number(old.split(':').pop());
        if (Number.isFinite(year) && year < floor) delete done[old];
      }
    }
    view.timedDone = done;
    log(ctx, `有约在即：${name}。本月之内可赴。`);
    break;
  }
}

/** 内容表里是否登记了该表（测试/巡检用）。 */
export function hasTimedStories(content: Readonly<Record<string, unknown>>): boolean {
  return Array.isArray(content.TIMED_STORIES) && content.TIMED_STORIES.length > 0;
}
