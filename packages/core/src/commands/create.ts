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
import { elementsForRoot, rollCreationPool, type CreationCandidate } from '../rules/creation.ts';
import type { MetaGrantState } from './grant.ts';

function isGrantState(value: unknown): value is MetaGrantState {
  if (!isDomainRecord(value)) return false;
  return (
    value.v === 1 &&
    typeof value.nonce === 'string' &&
    (value.origin === 'codec' || value.origin === 'admin') &&
    isDomainRecord(value.grants)
  );
}

export interface CreateGameArgs {
  name?: string;
  age?: number;
  cultivation?: 'xian' | 'shen' | 'both';
  gender?: '男' | '女';
  /** R2：默认随机投胎；只有旧档重放才走字面参数（mode:'legacy'）。 */
  mode?: 'random' | 'legacy';
  choiceIndex?: number;
  reroll?: boolean;
  preview?: boolean;
  root?: string | null;
  rootEls?: string[];
  body?: string;
  gongfa?: string;
}

const STAT_KEYS = ['qualify', 'insight', 'sense', 'speed', 'heart', 'fate'] as const;

function contentRows(ctx: CmdCtx, key: string): Record<string, unknown>[] {
  const value = ctx.c[key];
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

/**
 * 创角参数里的 id 必须来自内容表：
 * 旧实现把未知 root/body 静默按 1.0 倍率或 BODIES 末行结算，玩家看到的是
 * "选了 A、实际是 B"。这里改成显式拒绝，避免静默失效。
 */
function assertCreateIds(
  ctx: CmdCtx,
  root: string | null,
  rootEls: string[],
  body: string,
  gongfa: string,
): void {
  const roots = ctx.c.ROOTS;
  const rootMap =
    roots && typeof roots === 'object' && !Array.isArray(roots)
      ? (roots as Record<string, { els?: unknown }>)
      : {};
  if (root !== null && !Object.prototype.hasOwnProperty.call(rootMap, root)) {
    throw new CoreError('COMMAND_PRECONDITION', `未知灵根：${root}`);
  }
  const elements = ctx.c.ELEMENTS;
  const elementIds =
    elements && typeof elements === 'object' && !Array.isArray(elements)
      ? new Set(Object.keys(elements))
      : new Set<string>();
  for (const element of rootEls) {
    if (!elementIds.has(element)) {
      throw new CoreError('COMMAND_PRECONDITION', `未知五行灵根：${element}`);
    }
  }
  if (new Set(rootEls).size !== rootEls.length) {
    throw new CoreError('COMMAND_PRECONDITION', '五行灵根不可重复');
  }
  if (root !== null) {
    const cap = Math.max(0, Math.trunc(Number(rootMap[root]?.els ?? 5)));
    if (rootEls.length > cap) {
      throw new CoreError(
        'COMMAND_PRECONDITION',
        `灵根上限为 ${cap} 系，当前选了 ${rootEls.length} 系`,
      );
    }
  }
  if (!contentRows(ctx, 'BODIES').some((row) => row.id === body)) {
    throw new CoreError('COMMAND_PRECONDITION', `未知体质：${body}`);
  }
  const gongfaRow = contentRows(ctx, 'GONGFA').find((row) => row.id === gongfa);
  if (!gongfaRow) throw new CoreError('COMMAND_PRECONDITION', `未知功法：${gongfa}`);
  if (gongfaRow.role !== 'dao') {
    throw new CoreError('COMMAND_PRECONDITION', `初始主修功法必须是道基功法：${gongfa}`);
  }
}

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
  const randomMode =
    args?.mode === 'random' ||
    args?.choiceIndex !== undefined ||
    args?.preview === true ||
    args?.reroll === true;
  // M-2：字面参数只在旧档重放（mode:'legacy' 或迁移链打过 legacyCreate 标）时放行。
  // 新局只能随机投胎——防“开局指定天灵根+先天道体+天阶功法”绕过随机池。
  // rootEls 豁免：要素组合的强制随机随 UI 全随机化收口，且它不改变灵根/体质种类。
  const hasLiterals =
    args?.root !== undefined || args?.body !== undefined || args?.gongfa !== undefined;
  if (hasLiterals && !randomMode && args?.mode !== 'legacy') {
    const metaRecord = isDomainRecord(ctx.s.domains.meta) ? ctx.s.domains.meta : {};
    if (metaRecord.legacyCreate !== true) {
      throw new CoreError(
        'COMMAND_PRECONDITION',
        '创角字面参数仅限旧档重放：新局请走随机投胎（mode: random）',
      );
    }
  }
  let candidate: CreationCandidate | null = null;
  const meta = isDomainRecord(ctx.s.domains.meta) ? ctx.s.domains.meta : (ctx.s.domains.meta = {});
  if (randomMode) {
    const used = Math.max(0, Math.trunc(num(meta.createRerolls)));
    if (args?.reroll) {
      if (used < 3) {
        meta.createRerolls = used + 1;
      } else {
        const life = isDomainRecord(ctx.s.domains.life) ? ctx.s.domains.life : {};
        const legacyMemory = isDomainRecord(life.legacyMemory) ? life.legacyMemory : null;
        const carryCharms = legacyMemory
          ? Math.max(0, Math.trunc(num(legacyMemory.nimingCharms)))
          : 0;
        const econ = isDomainRecord(ctx.s.domains.economy) ? ctx.s.domains.economy : {};
        const bagMat = isDomainRecord(econ.bagMat) ? econ.bagMat : null;
        const bagCharms = bagMat ? Math.max(0, Math.trunc(num(bagMat.nimingFu))) : 0;
        if (used >= 5 || (carryCharms <= 0 && bagCharms <= 0)) {
          throw new CoreError('COMMAND_PRECONDITION', '本局重掷已达 3 次上限');
        }
        if (carryCharms > 0 && legacyMemory) {
          legacyMemory.nimingCharms = carryCharms - 1;
        } else if (bagCharms > 0 && bagMat) {
          bagMat.nimingFu = bagCharms - 1;
        }
        meta.createRerolls = used + 1;
        ctx.emit({ type: 'notice', text: '焚去一枚逆命符，天机再转' });
      }
      // 推进一次真实游标：预览与结算都从新游标重建同一池。
      ctx.rng.next();
      ctx.s.meta.rngState = ctx.rng.state();
    }
    if (args?.preview) {
      // 预览只落到状态与游标；池子由 `creationPool(state, content)` 纯推导，
      // 不经 prompt，避免创角页被全局弹窗遮住。
      return;
    }
    // 线上（含预览）走全池；黄金对照 `contentDraw:false` 保持旧池，避免既有基线漂移。
    const pool = rollCreationPool(ctx.rng, ctx.c, ctx.contentDraw !== false);
    const index = Math.trunc(args?.choiceIndex ?? 0);
    candidate = pool.candidates[index] ?? null;
    if (!candidate) throw new CoreError('COMMAND_PRECONDITION', '创角候选不存在');
  }
  const grantState = isGrantState(meta.grants) ? meta.grants : null;
  let root = candidate ? candidate.root : (args?.root ?? null);
  let rootEls = candidate
    ? [...candidate.rootEls]
    : (args?.rootEls ?? []).filter((v): v is string => typeof v === 'string');
  let gongfa = candidate ? candidate.gongfa : (args?.gongfa ?? 'juqi').trim() || 'juqi';
  let body = candidate ? candidate.body : (args?.body ?? 'plain').trim() || 'plain';
  if (!candidate && !grantState) assertCreateIds(ctx, root, rootEls, body, gongfa);
  let creationOrigin: 'random' | 'legacy' | 'codec' | 'admin' | 'codec-unverified' = candidate
    ? 'random'
    : 'legacy';
  if (grantState) {
    const grantedRoot = typeof grantState.grants.root === 'string' ? grantState.grants.root : null;
    if (grantedRoot !== null) {
      if (grantedRoot !== root) {
        root = grantedRoot;
        rootEls = elementsForRoot(ctx.rng, ctx.c, root);
      } else if (rootEls.length === 0) {
        rootEls = elementsForRoot(ctx.rng, ctx.c, root);
      }
    }
    if (typeof grantState.grants.body === 'string' && grantState.grants.body) {
      body = grantState.grants.body;
    }
    if (typeof grantState.grants.gongfa === 'string' && grantState.grants.gongfa) {
      gongfa = grantState.grants.gongfa;
    }
    creationOrigin = grantState.verified
      ? grantState.origin === 'admin'
        ? 'admin'
        : 'codec'
      : 'codec-unverified';
  }
  const lifeMax = lifeFor(ctx, cultivation);

  const cultivate: CultivateState = {
    ...structuredClone(CULTIVATE_DEFAULTS),
    age,
    cultivation,
    root,
    rootEls,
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
    origin: candidate?.origin ?? null,
    path: null,
    faxiang: candidate?.faxiang ?? null,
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
    chronicle: grantState
      ? [
          {
            year: ctx.s.meta.year,
            month: ctx.s.meta.month,
            kind: 'grant',
            text: `创角授权兑现（${creationOrigin} · ${grantState.tokenHash ?? grantState.nonce}）`,
          },
        ]
      : [],
    log: [],
    logSeq: 0,
    tutStep: 0,
    draft: null,
    createStep: 0,
    // W1-4：创角来源与授权。旧档缺字段时按 legacy 处理（迁移链再打标）。
    grants: null,
    creationOrigin,
    createRerolls: 0,
    legacyCreate: false,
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
    // W1-4：神性档位 / 愿债 / 怨念（消费点分别在 W5、W5-3、W7-2）。
    shenxing: 0,
    vowDebt: null,
    resentment: 0,
    vowPending: null,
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
  if (grantState) {
    ctx.emit({
      type: 'log',
      cat: 'story',
      cls: creationOrigin === 'codec-unverified' ? 'danger' : 'good',
      text: `创角授权已落盘（${creationOrigin} · ${grantState.tokenHash ?? grantState.nonce}）。`,
    });
  }
  ctx.emit({ type: 'notice', text: `道号已定：${name || '无名'}` });
};
