import { beforeAll, describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
  achievementRealm,
  apply,
  cmdAdvanceXun,
  cmdCreate,
  cmdStart,
  cmdWorldAction,
  createGame,
  gameView,
  hashState,
  parseGameState,
  refreshAchievements,
  requireCultivate,
  type ApplyResult,
  type GameState,
} from '../src/index.ts';

const NOW = 1_700_000_000_000;
const OPTS = { content: CONTENT, now: () => NOW };
const SEED = '20261227';

type AchEntry = { y: number; m: number; age: number; realm: string; turn: number };
type Patch = Record<string, unknown>;

/** 自然新局：createGame → cmdCreate（尚未 cmdStart），ach 由引擎初始化。 */
function createdNatural(seed = SEED): GameState {
  const fresh = createGame({ seed, contentVersion: '0.1.0', now: NOW });
  return apply(fresh, cmdCreate, { mode: 'random', name: '青云子', gender: '女' }, OPTS).state;
}

function startedNatural(seed = SEED): GameState {
  return apply(createdNatural(seed), cmdStart, undefined, OPTS).state;
}

function metaOf(state: GameState): Record<string, unknown> {
  return (state.domains.meta as Record<string, unknown> | undefined) ?? {};
}

function achOf(state: GameState): Record<string, AchEntry | unknown> {
  return (metaOf(state).ach as Record<string, AchEntry | unknown> | undefined) ?? {};
}

function viewOf(state: GameState): Record<string, unknown> {
  return gameView(state) as Record<string, unknown>;
}

function giveCraftMats(state: GameState, count = 2): GameState {
  const view = viewOf(state);
  view.bagMat = { ...((view.bagMat as Record<string, unknown> | undefined) ?? {}), buqiCao: count };
  return state;
}

function craftOnce(state: GameState): ApplyResult {
  return apply(state, cmdWorldAction, { name: 'do_craftgo', args: ['dan_juhui'] }, OPTS);
}

function craftTally(state: GameState): number {
  const tally = (viewOf(state).tally as Record<string, unknown> | undefined) ?? {};
  return Number(tally.craft ?? 0);
}

/**
 * 用 rng 游标挑一次确定的炼制结果：
 * - success=true：成功制成（tally.craft +1）；
 * - success=false：火候失常（扣料、推进时间、但 tally.craft 不增）。
 */
function tuneCraft(base: GameState, success: boolean): { rngState: number; result: ApplyResult } {
  for (let rngState = 0; rngState < 4096; rngState += 1) {
    const state = structuredClone(base);
    state.meta.rngState = rngState;
    giveCraftMats(state, 2);
    const before = (viewOf(state).bagMat as Record<string, unknown>).buqiCao;
    const result = craftOnce(state);
    const bag = viewOf(result.state).bagMat as Record<string, unknown>;
    const consumed = Number(bag.buqiCao ?? 0) < Number(before ?? 0);
    const crafted = craftTally(result.state) >= 1;
    if (success && crafted) return { rngState, result };
    if (!success && consumed && !crafted) return { rngState, result };
  }
  throw new Error(`找不到 ${success ? '成功' : '火候失常'} 的确定性 rng 游标`);
}

let STARTED: GameState;
let SUCCESS: { rngState: number; result: ApplyResult };
let FAILURE: { rngState: number; result: ApplyResult };

beforeAll(() => {
  STARTED = startedNatural();
  SUCCESS = tuneCraft(STARTED, true);
  FAILURE = tuneCraft(STARTED, false);
});

describe('功过格：初次开炉（自然新局 → 首次成功制作）', () => {
  it('新档与开局后都没有 art_first；开局只记 dao_start', () => {
    const created = createdNatural();
    expect(achOf(created).art_first).toBeUndefined();
    expect('art_first' in achOf(created)).toBe(false);
    // 创建阶段（create / 未 started）不评估
    expect(Object.keys(achOf(created))).toEqual([]);
    expect(refreshAchievements(created, CONTENT)).toEqual([]);
    expect(achOf(created).art_first).toBeUndefined();

    expect(achOf(STARTED).art_first).toBeUndefined();
    expect('art_first' in achOf(STARTED)).toBe(false);
    expect(achOf(STARTED).dao_start).toEqual({
      y: STARTED.meta.year,
      m: STARTED.meta.month,
      age: requireCultivate(STARTED).age,
      realm: achievementRealm(STARTED, CONTENT),
      turn: STARTED.meta.turn,
    });
  });

  it('首次成功制成聚气丹后写入 art_first，字段取 state 当前真值', () => {
    const before = structuredClone(STARTED);
    const state = structuredClone(STARTED);
    giveCraftMats(state, 2);
    state.meta.rngState = SUCCESS.rngState;
    const result = craftOnce(state);
    // 入参快照不被修改（apply 的不可变语义）
    expect(hashState(before)).toBe(hashState(STARTED));

    const after = result.state;
    const entry = achOf(after).art_first as AchEntry;
    expect(entry).toBeDefined();
    expect(entry).toEqual({
      y: after.meta.year,
      m: after.meta.month,
      age: requireCultivate(after).age,
      realm: achievementRealm(after, CONTENT),
      turn: after.meta.turn,
    });
    expect(Object.keys(entry).sort()).toEqual(['age', 'm', 'realm', 'turn', 'y']);

    // 境界文字来自内容真源（初境首阶），不是硬编码假文案
    const realms = CONTENT.XIAN_REALMS as Array<{ name: string; stages: string[] }>;
    expect(entry.realm).toBe(`${realms[0]!.name}·${realms[0]!.stages[0]}`);
    expect(entry.age).toBe(requireCultivate(after).age);
    expect(entry.turn).toBe(after.meta.turn);

    // 同一命令的可观察事实：丹数 +1（聚气丹 ×1）、材料 -2、成功计数 +1
    const bag = viewOf(after).bag as Record<string, unknown>;
    const pillBefore = Number(
      (viewOf(STARTED).bag as Record<string, unknown> | undefined)?.pillMp ?? 0,
    );
    expect(Number(bag.pillMp ?? 0)).toBe(pillBefore + 1);
    expect(Number((viewOf(after).bagMat as Record<string, unknown>).buqiCao ?? 0)).toBe(0);
    expect(craftTally(after)).toBe(1);
  });

  it('再次制作 / 月份结算不覆盖、不重复写首次记录', () => {
    const first = SUCCESS.result.state;
    const firstEntry = { ...(achOf(first).art_first as AchEntry) };

    // 推进 12 旬（4 个月）：时间真的变了，记录不变
    let advanced = first;
    for (let i = 0; i < 12; i += 1)
      advanced = apply(advanced, cmdAdvanceXun, undefined, OPTS).state;
    const timeKey = (s: GameState) => `${s.meta.year}-${s.meta.month}-${s.meta.xun}-${s.meta.turn}`;
    expect(timeKey(advanced)).not.toBe(timeKey(first));
    expect(achOf(advanced).art_first).toEqual(firstEntry);

    // 再成功制作一次：tally.craft 变成 2，art_first 仍是首次记录
    giveCraftMats(advanced, 2);
    advanced.meta.rngState = SUCCESS.rngState;
    const second = craftOnce(advanced).state;
    expect(craftTally(second)).toBe(2);
    expect(timeKey(second)).not.toBe(timeKey(first));
    expect(achOf(second).art_first).toEqual(firstEntry);

    // 直接重复评估也幂等：不返回新 id、不改变状态指纹
    const before = hashState(second);
    expect(refreshAchievements(second, CONTENT)).toEqual([]);
    expect(hashState(second)).toBe(before);
  });

  it('存档 JSON 往返后记录保留，读档继续操作不重写首次时间', () => {
    const first = SUCCESS.result.state;
    const firstEntry = { ...(achOf(first).art_first as AchEntry) };
    const round = parseGameState(JSON.parse(JSON.stringify(first)) as unknown);
    expect(achOf(round).art_first).toEqual(firstEntry);

    // 读档后的快照是活的：推进时间仍不覆盖
    const later = apply(round, cmdAdvanceXun, undefined, OPTS).state;
    expect(achOf(later).art_first).toEqual(firstEntry);

    // 已有记录 + 事实仍成立时，刷新不产生新条目
    const before = hashState(later);
    expect(refreshAchievements(later, CONTENT)).toEqual([]);
    expect(hashState(later)).toBe(before);
  });

  it('火候失常（失败制作）不触发 art_first，但确实扣料并推进时间', () => {
    const started = structuredClone(STARTED);
    giveCraftMats(started, 2);
    started.meta.rngState = FAILURE.rngState;
    const result = craftOnce(started);
    const after = result.state;

    expect(craftTally(after)).toBe(0);
    expect(achOf(after).art_first).toBeUndefined();
    expect('art_first' in achOf(after)).toBe(false);
    // 失败尝试仍扣料、耗一旬；但没有成功计数 / 品质计数
    expect((viewOf(after).bagMat as Record<string, unknown>).buqiCao).toBe(0);
    expect(after.meta.xun).not.toBe(started.meta.xun);
    const tally = viewOf(after).tally as Record<string, unknown>;
    expect(tally.qZhong).toBeUndefined();
    expect(tally.qShang).toBeUndefined();
  });

  it('缺料受阻：不记录、不写档、不推进、不消耗任何状态', () => {
    const state = structuredClone(STARTED);
    // 聚气丹需 buqiCao ×2；这里一份材料都不给（缺料，命令应只发提示）
    const view = viewOf(state);
    const bagMat = { ...((view.bagMat as Record<string, unknown> | undefined) ?? {}) };
    delete bagMat.buqiCao;
    view.bagMat = bagMat;
    const before = hashState(state);
    const result = craftOnce(state);

    expect(craftTally(result.state)).toBe(0);
    expect(achOf(result.state).art_first).toBeUndefined();
    expect(hashState(result.state)).toBe(before);
    expect(result.state.meta.xun).toBe(state.meta.xun);
    expect(result.events.some((event) => event.type === 'notice')).toBe(true);
  });

  it('旧记录 / 旧布尔标记幂等：不覆盖首次时间，也不把旧值改写成对象', () => {
    const state = structuredClone(STARTED);
    const legacyEntry = { y: 100, m: 7, age: 21, realm: '胎藏·旧记录', turn: 9, kept: true };
    const meta = state.domains.meta as Record<string, unknown>;
    meta.ach = { ...(meta.ach as Record<string, unknown>), art_first: legacyEntry, dao_start: 1 };
    giveCraftMats(state, 2);
    state.meta.rngState = SUCCESS.rngState;
    const after = craftOnce(state).state;

    expect(achOf(after).art_first).toEqual(legacyEntry);
    expect(achOf(after).dao_start).toBe(1);
    expect(craftTally(after)).toBe(1);
  });
});

const npcsWith = (...favs: number[]) =>
  Object.fromEntries(favs.map((fav, index) => [`npc_${index}`, { fav }]));

const fiveLoyal = npcsWith(60, 60, 60, 60, 60);

/** 每条已接入成就的正例 / 反例夹具（键集合必须与 ACHIEVEMENTS 完全一致）。 */
const CASES: Record<string, { pos: Patch; neg: Patch[] }> = {
  // 道
  dao_start: { pos: {}, neg: [{ started: false }] },
  dao_taixi: { pos: { xRealm: 1 }, neg: [{ xRealm: 0 }] },
  dao_lianqi: { pos: { xRealm: 2 }, neg: [{ xRealm: 1 }] },
  dao_zhuji: {
    pos: { xRealm: 2, xianji: '天基' },
    neg: [
      { xRealm: 2, xianji: null },
      { xRealm: 1, xianji: '天基' },
    ],
  },
  dao_zifu: { pos: { xRealm: 4 }, neg: [{ xRealm: 3 }] },
  dao_jindan: { pos: { guowei: { n: '海中金', rank: '余位' } }, neg: [{ guowei: null }] },
  dao_daotai: { pos: { xRealm: 5 }, neg: [{ xRealm: 4 }] },
  dao_ascend: { pos: { xRealm: 6 }, neg: [{ xRealm: 5 }] },
  dao_lu: { pos: { lu: { tier: 1 } }, neg: [{ lu: null }] },
  dao_lu2: { pos: { luHistory: [{ n: 1 }, { n: 2 }] }, neg: [{ luHistory: [{ n: 1 }] }] },
  dao_shentong: { pos: { shenTong: ['a', 'b', 'c', 'd'] }, neg: [{ shenTong: ['a', 'b', 'c'] }] },
  dao_guowei: { pos: { guowei: { n: '海中金', rank: '余位' } }, neg: [{ guowei: null }] },
  dao_zheng: { pos: { guowei: { rank: '正统' } }, neg: [{ guowei: { rank: '闰位' } }] },
  dao_zhi: { pos: { guowei: { rank: '至尊' } }, neg: [{ guowei: { rank: '正统' } }] },
  shen_1: { pos: { cultivation: 'shen' }, neg: [{}] },
  shen_5: { pos: { pillar: 4 }, neg: [{ pillar: 3 }] },
  shen_8: { pos: { pillar: 7 }, neg: [{ pillar: 6 }] },
  shen_folks: { pos: { followers: 300_000 }, neg: [{ followers: 299_999 }] },
  shen_qian: { pos: { xianghuoQian: 1_000_000 }, neg: [{ xianghuoQian: 999_999 }] },
  // 艺
  art_first: { pos: { tally: { craft: 1 } }, neg: [{ tally: { craft: 0 } }] },
  art_zhong: { pos: { tally: { qZhong: 1 } }, neg: [{ tally: { qZhong: 0 } }] },
  art_shang: { pos: { tally: { qShang: 1 } }, neg: [{ tally: { qShang: 0 } }] },
  art_100: { pos: { tally: { craft: 100 } }, neg: [{ tally: { craft: 99 } }] },
  art_fu10: {
    pos: { talismans: { fuA: 4, fuB: 6 } },
    neg: [{ talismans: { fuA: 4, fuB: 5 } }],
  },
  art_zhen: { pos: { disks: [{ id: 'zhen_a' }] }, neg: [{ disks: [] }] },
  art_sell1: { pos: { tally: { sell: 1 } }, neg: [{ tally: { sell: 0 } }] },
  art_1000: { pos: { tally: { bestMonthNet: 1000 } }, neg: [{ tally: { bestMonthNet: 999 } }] },
  art_3000: { pos: { tally: { sellMax: 3000 } }, neg: [{ tally: { sellMax: 2999 } }] },
  art_auct: { pos: { tally: { auctionWin: 1 } }, neg: [{ tally: { auctionWin: 0 } }] },
  // 争
  war_first: { pos: { tally: { warWin: 1 } }, neg: [{ tally: { warWin: 0 } }] },
  war_20: { pos: { tally: { warWin: 20 } }, neg: [{ tally: { warWin: 19 } }] },
  war_miao: { pos: { tally: { seizeWin: 1 } }, neg: [{ tally: { seizeWin: 0 } }] },
  // 缘
  ren_first: { pos: { npcs: { n1: { met: true } } }, neg: [{ npcs: { n1: {} } }] },
  ren_zhi: { pos: { npcs: { n1: { fav: 80 } } }, neg: [{ npcs: { n1: { fav: 79 } } }] },
  ren_daolv: { pos: { npcs: { n1: { fav: 100 } } }, neg: [{ npcs: { n1: { fav: 99 } } }] },
  ren_tu: {
    pos: { npcs: { n1: { disciple: true } } },
    neg: [{ npcs: { n1: { disciple: false } } }],
  },
  ren_song: { pos: { tally: { npcFuneral: 1 } }, neg: [{ tally: { npcFuneral: 0 } }] },
  ren_enemy: { pos: { npcs: { n1: { fav: -60 } } }, neg: [{ npcs: { n1: { fav: -59 } } }] },
  ren_all: { pos: { npcs: fiveLoyal }, neg: [{ npcs: npcsWith(60, 60, 60, 60, 59) }] },
  // 势
  shi_join: { pos: { sect: { rank: 0 } }, neg: [{ sect: null }] },
  shi_zhen: { pos: { sect: { rank: 3 } }, neg: [{ sect: { rank: 2 } }] },
  shi_feng: { pos: { sect: { rank: 4 } }, neg: [{ sect: { rank: 3 } }] },
  shi_found: { pos: { tally: { foundedSect: 1 } }, neg: [{ tally: { foundedSect: 0 } }] },
  shi_clan: { pos: { clan: { name: '青云族', lv: 0 } }, neg: [{ clan: null }] },
  shi_bigclan: { pos: { clan: { lv: 4 } }, neg: [{ clan: { lv: 3 } }] },
  shi_fame300: { pos: { fame: 300 }, neg: [{ fame: 299 }] },
  shi_fame800: { pos: { fame: 800 }, neg: [{ fame: 799 }] },
  shi_leave: { pos: { tally: { leftSect: 1 } }, neg: [{ tally: { leftSect: 0 } }] },
  // 秘
  mi_book2: { pos: { bookRead: { b1: 2 } }, neg: [{ bookRead: { b1: 1 } }] },
  mi_book4: { pos: { bookRead: { b1: 4 } }, neg: [{ bookRead: { b1: 3 } }] },
  mi_gate: { pos: { tally: { gate: 1 } }, neg: [{ tally: { gate: 0 } }] },
  mi_relic: { pos: { tally: { relic: 1 } }, neg: [{ tally: { relic: 0 } }] },
  // 过
  guo_hunger: { pos: { tally: { stones0: 3 } }, neg: [{ tally: { stones0: 2 } }] },
  guo_miao: { pos: { templeBroken: true }, neg: [{ templeBroken: false }] },
  guo_karma300: { pos: { karma: 300 }, neg: [{ karma: 299 }] },
  guo_yi: { pos: { tally: { heartBreak: 2 } }, neg: [{ tally: { heartBreak: 1 } }] },
  guo_pill3: { pos: { tally: { pillStreak: 3 } }, neg: [{ tally: { pillStreak: 2 } }] },
  guo_lu: { pos: { luHistory: [{ n: 1 }, { n: 2 }] }, neg: [{ luHistory: [{ n: 1 }] }] },
  guo_never: {
    pos: { turn: 300 },
    neg: [{ turn: 299 }, { turn: 300, tally: { warFight: 1 } }],
  },
  // 隐
  ach_edge: { pos: { tally: { edgeBreak: 1 } }, neg: [{ tally: { edgeBreak: 0 } }] },
  ach_tu: { pos: { tally: { badDisciple: 1 } }, neg: [{ tally: { badDisciple: 0 } }] },
  ach_dt: { pos: { tally: { dongtianMonth: 1 } }, neg: [{ tally: { dongtianMonth: 0 } }] },
  ach_nopill: {
    pos: { turn: 100 },
    neg: [{ turn: 99 }, { turn: 100, tally: { pillUsed: 1 } }],
  },
  ach_survive: { pos: { tally: { collapseSurvive: 1 } }, neg: [{ tally: { collapseSurvive: 0 } }] },
  ach_1gf: {
    pos: { xRealm: 4, gongfa: ['juqi'] },
    neg: [
      { xRealm: 4, gongfa: ['juqi'], tally: { gfChanged: 1 } },
      { xRealm: 3, gongfa: ['juqi'] },
      { xRealm: 4, gongfa: ['other'] },
    ],
  },
};

describe('功过格：注册表与逐条正 / 反例', () => {
  it('id 唯一、全部来自内容真源；夹具表与注册表完全对齐', () => {
    const contentIds = new Set(
      (CONTENT.ACHIEVEMENTS as Array<{ id: string }>).map((row) => String(row.id)),
    );
    expect(contentIds.size).toBe(108);
    expect(new Set(ACHIEVEMENT_IDS).size).toBe(ACHIEVEMENT_IDS.length);
    for (const id of ACHIEVEMENT_IDS) expect(contentIds.has(id)).toBe(true);
    expect(ACHIEVEMENTS.map((def) => def.id)).toEqual(ACHIEVEMENT_IDS);
    expect(Object.keys(CASES).sort()).toEqual([...ACHIEVEMENT_IDS].sort());
  });

  it('每条已接入条件都满足：正例写入首次记录（形状 / 真值），反例不写入', () => {
    for (const def of ACHIEVEMENTS) {
      const fixture = CASES[def.id]!;

      // 正例
      const positive = structuredClone(STARTED);
      viewOf(positive).ach = {};
      for (const [key, value] of Object.entries(fixture.pos)) viewOf(positive)[key] = value;
      const unlocked = refreshAchievements(positive, CONTENT);
      // 注意：反例中的 started:false 会提前返回；正例必须实际写入目标
      expect(unlocked, `${def.id} 正例应被写入`).toContain(def.id);
      const entry = achOf(positive)[def.id] as AchEntry;
      expect(entry, `${def.id} 正例记录`).toBeDefined();
      expect(entry, def.id).toEqual({
        y: positive.meta.year,
        m: positive.meta.month,
        age: requireCultivate(positive).age,
        realm: achievementRealm(positive, CONTENT),
        turn: positive.meta.turn,
      });
      expect(Object.keys(entry).sort(), `${def.id} 字段集合`).toEqual([
        'age',
        'm',
        'realm',
        'turn',
        'y',
      ]);

      // 反例：逐条都不应写入
      fixture.neg.forEach((neg, index) => {
        const negative = structuredClone(STARTED);
        viewOf(negative).ach = {};
        for (const [key, value] of Object.entries(neg)) viewOf(negative)[key] = value;
        const got = refreshAchievements(negative, CONTENT);
        expect(got, `${def.id} 反例 #${index + 1} 不应解锁`).not.toContain(def.id);
        expect(achOf(negative)[def.id], `${def.id} 反例 #${index + 1} 不应有记录`).toBeUndefined();
      });
    }
  });
});
