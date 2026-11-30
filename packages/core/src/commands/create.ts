import type { CmdCtx, Command } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { CULTIVATE_DEFAULTS, type CultivateState } from '../state/cultivate.ts';
import { CAVE_DEFAULTS } from '../state/cave.ts';
import { CODEX_DEFAULTS } from '../state/codex.ts';
import { DAOTRACE_DEFAULTS } from '../state/daotrace.ts';
import { SPIRITS_DEFAULTS } from '../state/spirits.ts';
import { TITLES_DEFAULTS } from '../state/titles.ts';
import { DUNGEON_DEFAULTS } from '../state/dungeon.ts';
import { domainOf, isDomainRecord } from '../state/domains.ts';
import { gameView } from '../state/view.ts';
import { clamp, num } from '../rules/cultivate.ts';
import { applyFruit } from '../rules/fruit.ts';

export interface CreateGameArgs {
  name?: string;
  age?: number;
  cultivation?: 'xian' | 'shen' | 'both';
  gender?: '男' | '女';
  root?: string | null;
  rootEls?: string[];
  body?: string;
  gongfa?: string;
}

const STAT_KEYS = ['qualify', 'insight', 'sense', 'speed', 'heart', 'fate'] as const;

function lifeFor(ctx: CmdCtx, cultivation: NonNullable<CreateGameArgs['cultivation']>): number {
  const realms = ctx.c.XIAN_REALMS;
  const pillars = ctx.c.PILLARS;
  if (cultivation === 'shen' && Array.isArray(pillars)) {
    const life = Number((pillars[0] as { life?: unknown } | undefined)?.life);
    if (Number.isFinite(life) && life > 0) return life;
  }
  if (Array.isArray(realms)) {
    const life = Number((realms[0] as { life?: unknown } | undefined)?.life);
    if (Number.isFinite(life) && life > 0) return life;
  }
  return CULTIVATE_DEFAULTS.lifeMax;
}

export const cmdCreate: Command<CreateGameArgs> = (ctx, args) => {
  if (ctx.s.meta.phase !== 'create' || ctx.s.meta.started) {
    throw new CoreError('COMMAND_PRECONDITION', '创角只能在未开始的新局进行');
  }
  const age = Math.trunc(args?.age ?? 16);
  if (age < 16 || age > 60) {
    throw new CoreError('COMMAND_PRECONDITION', '开局年龄必须是 16~60 的整数');
  }
  const cultivation = args?.cultivation ?? 'xian';
  if (!['xian', 'shen', 'both'].includes(cultivation)) {
    throw new CoreError('COMMAND_PRECONDITION', '未知道途');
  }
  const gender = args?.gender ?? '男';
  if (gender !== '男' && gender !== '女') {
    throw new CoreError('COMMAND_PRECONDITION', '性别必须是男或女');
  }
  const name = (args?.name ?? '').trim();
  if (name.length > 20) throw new CoreError('COMMAND_PRECONDITION', '道号不能超过 20 字');
  const rootEls = (args?.rootEls ?? []).filter((v): v is string => typeof v === 'string');
  const gongfa = (args?.gongfa ?? 'juqi').trim() || 'juqi';
  const body = (args?.body ?? 'plain').trim() || 'plain';
  const lifeMax = lifeFor(ctx, cultivation);

  const cultivate: CultivateState = {
    ...structuredClone(CULTIVATE_DEFAULTS),
    age,
    cultivation,
    root: args?.root ?? null,
    rootEls: [...rootEls],
    body,
    gongfa: [gongfa],
    daogong: gongfa,
    ownedGongfa: [gongfa],
    lifeMax,
  };

  const inherited = gameView(ctx.s);
  const inheritedFruit = inherited.daoFruit ?? null;
  const shared: Record<string, unknown> = {
    name: name || '无名',
    dao: '',
    gender,
    look: '眉目清朗',
    origin: null,
    path: null,
    faxiang: null,
    talents: [],
    stats: Object.fromEntries(STAT_KEYS.map((key) => [key, 8])),
    hp: 100,
    hpMax: 100,
    mp: 100,
    mpMax: 100,
    hpFlatBonus: 0,
    mpFlatBonus: 0,
    hpLuMul: 1,
    mpLuMul: 1,
    hpPermMul: 1,
    mpPermMul: 1,
    hpGfMul: 1,
    mpGfMul: 1,
    capVer: 1,
    flags: {},
    tally: {},
    ach: {},
    achTab: 'gong',
    goals: [],
    chronicle: [],
    log: [],
    logSeq: 0,
    tutStep: 0,
    draft: null,
    createStep: 0,
    mainline: '',
    insightXp: 0,
    bookRead: {},
    bookReread: {},
    gfProf: {},
    books: [],
    lu: null,
    luHistory: [],
    fate: null,
    fateReroll: 0,
    benming: null,
    lastLiturgy: '',
    lastVerse: '',
    dockOpen: {},
    stones: 200,
    stoneAcc: 0,
    bag: { pillHp: 1, pillMp: 1, heal: 1 },
    bagMat: {},
    arts: [],
    disks: [],
    equipped: {},
    market: {
      mul: { dan: 1, qi: 1, fu: 1, zhen: 1, mat: 1 },
      buy: { dan: 1, qi: 1, fu: 1, zhen: 1, mat: 1 },
      month: 0,
    },
    aucFloor: 'mid',
    aucLot: null,
    aucLotWon: null,
    aucSell: [],
    aucYear: 0,
    sellCh: 'market',
    sellMonth: { market: 0 },
    ledger: { income: [], expense: [] },
    debt: 0,
    bloodDebt: clamp(num(inherited.bloodDebt), 0, 1),
    xiangExchangeMonth: 0,
    votive: {},
    votMade: 0,
    votSold: 0,
    lingqi: 1,
    lingqiUp: 1,
    place: 'qingyue',
    dishes: { dan: 0, qi: 0, fu: 0, zhen: 0 },
    gainQueue: [],
    txScroll: null,
    cave: {
      ...structuredClone(CAVE_DEFAULTS),
      disaster: { dueYear: ctx.s.meta.year + 10, warned: false, activeId: null },
    },
    daotrace: structuredClone(DAOTRACE_DEFAULTS),
    codex: structuredClone(CODEX_DEFAULTS),
    spirits: structuredClone(SPIRITS_DEFAULTS),
    titles: structuredClone(TITLES_DEFAULTS),
    npcs: {},
    favorPending: null,
    hookPending: null,
    hookSeen: 0,
    hooks: [],
    hooksGiven: [],
    npcCall: null,
    pendingTx: null,
    txHistory: [],
    pendingVengeance: false,
    enemyName: null,
    followers: 100,
    piety: 1,
    arrears: 0,
    templeBroken: false,
    karma: 0,
    merit: 0,
    fame: 0,
    shenwei: null,
    shenweiIdx: 0,
    miaoSites: 0,
    trustee: null,
    daoyinOk: false,
    anchorDone: { wu: false, ren: false, shi: false, yi: false },
    anchorMiss: { wu: 0, ren: 0, shi: 0, yi: 0 },
    anchorTick: { wu: 0, ren: 0, shi: 0, yi: 0 },
    renGong: 0,
    miaoUp: {},
    legacy: null,
    legacyMemory: null,
    legacyPact: null,
    dying: null,
    dyingUsed: false,
    pages: num(inherited.pages, 3),
    collapse: 0,
    craft: { dan: 0, qi: 0, fu: 0, zhen: 0 },
    craftLv: { dan: 1, qi: 1, fu: 1, zhen: 1 },
    craftedQ: {},
    learnedRecipes: [],
    dArt: { staff: 0, mirror: 0, seal: 0 },
    dArtIdle: 0,
    sect: null,
    school: null,
    sectArrears: 0,
    masterId: null,
    peak: null,
    clan: null,
    disciples: [],
    pendingEnc: null,
    encSeen: [],
    ruin: null,
    ruinsCleared: {},
    ruinsKnown: {},
    relics: [],
    daoFruit: inheritedFruit,
    inDongtian: false,
    barn: [],
    warBeast: 0,
    beastBond: 0,
    beastFedMonth: 0,
    beastOfficer: false,
    beastPower: 1,
    yaoshou: false,
    ...structuredClone(DUNGEON_DEFAULTS),
    lastEventId: null,
    lastEventText: null,
    lastEventAfter: null,
    eventStreak: 0,
    famine: 0,
    neighborBetter: false,
    suiFlag: false,
    timed: null,
    timedDone: {},
    combat: null,
    enemy: null,
    enemySect: null,
    skillsEquip: ['zhiquan'],
    skillsKnown: [],
    ownedArts: [],
    learnedArts: [],
    talismans: {},
    preBuff: null,
    wuXinBuff: 0,
    benmingQuanbing: [],
    vengeanceSrc: null,
    pillThisMonth: 0,
  };

  ctx.s.domains.cultivate = cultivate;
  cultivate.anchors = { wu: 1, ren: 1, shi: 1, yi: 1 };
  for (const [key, value] of Object.entries(shared)) {
    const domain = domainOf(key) ?? 'legacy';
    if (domain === key) {
      ctx.s.domains[domain] = value;
      continue;
    }
    const current = ctx.s.domains[domain];
    const target = isDomainRecord(current) ? current : (ctx.s.domains[domain] = {});
    target[key] = value;
  }
  applyFruit(ctx);
  ctx.emit({ type: 'notice', text: `道号已定：${name || '无名'}` });
};
