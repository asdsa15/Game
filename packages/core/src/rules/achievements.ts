/**
 * 功过格（成就）记录：确定性、条件注册式解锁。
 *
 * 设计边界：
 * - 只读写现有存档字段 `domains.meta.ach`（旧视图 `view.ach`），不改 GameEvent / SaveEnvelope schema。
 * - 记录格式沿用旧版 `unlockAch`：`{ y, m, age, realm, turn }`，年龄 / 年 / 月 / 回合 / 境界一律取 state 当前真值，
 *   不读 Date.now / Math.random（core 纯净约束）。
 * - 每条成就“首次达成”只写一次：已有真值（含旧档写下的条目）一律跳过，绝不覆盖首次记录。
 * - 条件只读旧 S 视图（gameView），不调命令、不产生副作用；新增条件 = 往 ACHIEVEMENTS 加一行 + 在
 *   packages/core/test/achievements.test.ts 的 fixture 表里补正 / 反例。
 * - 触发点在 `apply()` 出口（与称号刷新同层）：命令成功后统一评估一次；创建阶段（phase === 'create' /
 *   未 started）不评估，与旧版 `checkAch` 的守卫一致。
 * - 内容侧名称 / 说明的真源是 `packages/content/tables/meta.json` 的 ACHIEVEMENTS；本模块只登记稳定 id 与判定。
 */
import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';

export type AchievementFacts = Record<string, unknown>;

export interface AchievementDefinition {
  /** 与内容表 ACHIEVEMENTS / 旧版功过格一致的 id */
  readonly id: string;
  /** 只读状态事实；必须确定性、无副作用 */
  readonly test: (s: AchievementFacts) => boolean;
}

/** 与旧版 unlockAch 写入 `S.ach[id]` 的形状一致；UI 读 age / realm，其余用于对账。 */
export interface AchievementEntry {
  y: number;
  m: number;
  age: number;
  realm: string;
  turn: number;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const number = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** tally 计数阈值（缺省按 0，与旧版 `(s.tally || {}).x || 0` 一致）。 */
const tallyAtLeast = (s: AchievementFacts, key: string, threshold: number): boolean =>
  number(record(s.tally)[key]) >= threshold;

/** 任一 NPC 满足条件（npcs 以 id 为键；非对象条目跳过）。 */
const anyNpc = (s: AchievementFacts, test: (npc: Record<string, unknown>) => boolean): boolean =>
  Object.values(record(s.npcs)).some((npc) => test(record(npc)));

/** 任一 map 值为数字并达到阈值（bookRead 等）。 */
const anyValueAtLeast = (s: AchievementFacts, key: string, threshold: number): boolean =>
  Object.values(record(s[key])).some((value) => number(value) >= threshold);

/** 境界文字与 `apply.ts` 的日志戳同口径，供成就记录与日志一致展示。 */
export function achievementRealm(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
): string {
  const cultivate = record(state.domains.cultivate);
  const realms = list(content.XIAN_REALMS).map(record);
  const pillars = list(content.PILLARS).map(record);
  const positions = list(content.POSITIONS);
  if (cultivate.cultivation !== 'shen') {
    const realm = realms[number(cultivate.xRealm)];
    const stages = list(realm?.stages);
    const name = String(realm?.name ?? '');
    const stage = String(stages[number(cultivate.xStage)] ?? '');
    return stage ? `${name}·${stage}` : name;
  }
  const pillar = pillars[number(cultivate.pillar)];
  return `${String(pillar?.name ?? '')}·${String(positions[number(cultivate.pos)] ?? '')}`;
}

/**
 * 已接入的条件清单（顺序即评估顺序）。
 * 每条都能由当前 core 真实写入的 state / tally 事实直接判定；未接入的见证据文档“未覆盖清单”。
 */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  // ── 道 · 境界 / 神位 ─────────────────────────────────────────────
  { id: 'dao_start', test: (s) => !!s.started },
  { id: 'dao_taixi', test: (s) => number(s.xRealm) >= 1 },
  { id: 'dao_lianqi', test: (s) => number(s.xRealm) >= 2 },
  { id: 'dao_zhuji', test: (s) => number(s.xRealm) >= 2 && !!s.xianji },
  { id: 'dao_zifu', test: (s) => number(s.xRealm) >= 4 },
  { id: 'dao_jindan', test: (s) => !!s.guowei },
  { id: 'dao_daotai', test: (s) => number(s.xRealm) >= 5 },
  { id: 'dao_ascend', test: (s) => number(s.xRealm) >= 6 },
  { id: 'dao_lu', test: (s) => !!s.lu },
  { id: 'dao_lu2', test: (s) => list(s.luHistory).length >= 2 },
  { id: 'dao_shentong', test: (s) => list(s.shenTong).length >= 4 },
  { id: 'dao_guowei', test: (s) => !!s.guowei },
  { id: 'dao_zheng', test: (s) => record(s.guowei).rank === '正统' },
  { id: 'dao_zhi', test: (s) => record(s.guowei).rank === '至尊' },
  { id: 'shen_1', test: (s) => !!s.started && s.cultivation !== 'xian' },
  { id: 'shen_5', test: (s) => number(s.pillar) >= 4 },
  { id: 'shen_8', test: (s) => number(s.pillar) >= 7 },
  { id: 'shen_folks', test: (s) => number(s.followers) >= 300_000 },
  { id: 'shen_qian', test: (s) => number(s.xianghuoQian) >= 1_000_000 },

  // ── 艺 · 制作 / 经营 ─────────────────────────────────────────────
  { id: 'art_first', test: (s) => tallyAtLeast(s, 'craft', 1) },
  { id: 'art_zhong', test: (s) => tallyAtLeast(s, 'qZhong', 1) },
  { id: 'art_shang', test: (s) => tallyAtLeast(s, 'qShang', 1) },
  { id: 'art_100', test: (s) => tallyAtLeast(s, 'craft', 100) },
  {
    id: 'art_fu10',
    test: (s) =>
      Object.values(record(s.talismans)).reduce<number>((sum, value) => sum + number(value), 0) >=
      10,
  },
  { id: 'art_zhen', test: (s) => list(s.disks).length >= 1 },
  { id: 'art_sell1', test: (s) => tallyAtLeast(s, 'sell', 1) },
  { id: 'art_1000', test: (s) => tallyAtLeast(s, 'bestMonthNet', 1000) },
  { id: 'art_3000', test: (s) => tallyAtLeast(s, 'sellMax', 3000) },
  { id: 'art_auct', test: (s) => tallyAtLeast(s, 'auctionWin', 1) },

  // ── 争 · 斗法 ──────────────────────────────────────────────────
  { id: 'war_first', test: (s) => tallyAtLeast(s, 'warWin', 1) },
  { id: 'war_20', test: (s) => tallyAtLeast(s, 'warWin', 20) },
  { id: 'war_miao', test: (s) => tallyAtLeast(s, 'seizeWin', 1) },

  // ── 缘 · 人情 ──────────────────────────────────────────────────
  { id: 'ren_first', test: (s) => anyNpc(s, (npc) => !!npc.met) },
  { id: 'ren_zhi', test: (s) => anyNpc(s, (npc) => number(npc.fav) >= 80) },
  { id: 'ren_daolv', test: (s) => anyNpc(s, (npc) => number(npc.fav) >= 100) },
  { id: 'ren_tu', test: (s) => anyNpc(s, (npc) => !!npc.disciple) },
  { id: 'ren_song', test: (s) => tallyAtLeast(s, 'npcFuneral', 1) },
  { id: 'ren_enemy', test: (s) => anyNpc(s, (npc) => number(npc.fav) <= -60) },
  {
    id: 'ren_all',
    test: (s) =>
      Object.values(record(s.npcs)).filter((npc) => number(record(npc).fav) >= 60).length >= 5,
  },

  // ── 势 · 宗门 / 家族 / 名望 ─────────────────────────────────────
  { id: 'shi_join', test: (s) => !!s.sect },
  { id: 'shi_zhen', test: (s) => number(record(s.sect).rank) >= 3 },
  { id: 'shi_feng', test: (s) => number(record(s.sect).rank) >= 4 },
  { id: 'shi_found', test: (s) => tallyAtLeast(s, 'foundedSect', 1) },
  { id: 'shi_clan', test: (s) => !!s.clan },
  { id: 'shi_bigclan', test: (s) => number(record(s.clan).lv) >= 4 },
  { id: 'shi_fame300', test: (s) => number(s.fame) >= 300 },
  { id: 'shi_fame800', test: (s) => number(s.fame) >= 800 },
  { id: 'shi_leave', test: (s) => tallyAtLeast(s, 'leftSect', 1) },

  // ── 秘 · 奇遇 / 读书 ────────────────────────────────────────────
  { id: 'mi_book2', test: (s) => anyValueAtLeast(s, 'bookRead', 2) },
  { id: 'mi_book4', test: (s) => anyValueAtLeast(s, 'bookRead', 4) },
  { id: 'mi_gate', test: (s) => tallyAtLeast(s, 'gate', 1) },
  { id: 'mi_relic', test: (s) => tallyAtLeast(s, 'relic', 1) },

  // ── 过 · 困顿与转折 ─────────────────────────────────────────────
  { id: 'guo_hunger', test: (s) => tallyAtLeast(s, 'stones0', 3) },
  { id: 'guo_miao', test: (s) => !!s.templeBroken || tallyAtLeast(s, 'templeBroken', 1) },
  { id: 'guo_karma300', test: (s) => number(s.karma) >= 300 },
  { id: 'guo_yi', test: (s) => tallyAtLeast(s, 'heartBreak', 2) },
  { id: 'guo_pill3', test: (s) => tallyAtLeast(s, 'pillStreak', 3) },
  { id: 'guo_lu', test: (s) => list(s.luHistory).length >= 2 },
  { id: 'guo_never', test: (s) => number(s.turn) >= 300 && number(record(s.tally).warFight) === 0 },

  // ── 隐 · 长期主义 ───────────────────────────────────────────────
  { id: 'ach_edge', test: (s) => tallyAtLeast(s, 'edgeBreak', 1) },
  { id: 'ach_tu', test: (s) => tallyAtLeast(s, 'badDisciple', 1) },
  { id: 'ach_dt', test: (s) => tallyAtLeast(s, 'dongtianMonth', 1) },
  {
    id: 'ach_nopill',
    test: (s) => number(s.turn) >= 100 && number(record(s.tally).pillUsed) === 0,
  },
  { id: 'ach_survive', test: (s) => tallyAtLeast(s, 'collapseSurvive', 1) },
  {
    id: 'ach_1gf',
    test: (s) =>
      number(s.xRealm) >= 4 &&
      list(s.gongfa)[0] === 'juqi' &&
      number(record(s.tally).gfChanged) === 0,
  },
];

/** 已接入 / 未接入对账用的稳定 id 清单。 */
export const ACHIEVEMENT_IDS: readonly string[] = ACHIEVEMENTS.map((def) => def.id);

/**
 * 世界指纹（不含功过格本身）：命令被拒绝 / 只发提示时，apply 出口据此跳过评估，
 * 保证“受阻不改状态”。被扣料、推进时间等真实变化都会改变指纹。
 */
export function achievementFingerprint(state: GameState): string {
  const domains: Record<string, unknown> = { ...state.domains };
  const meta = domains.meta;
  if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
    const rest: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(meta as Record<string, unknown>)) {
      if (key !== 'ach') rest[key] = value;
    }
    domains.meta = rest;
  }
  return JSON.stringify({ ...state, domains });
}

/**
 * 评估并落账（由 `apply()` 出口调用；也可在脚本 / 测试里直接调）。
 * 返回本次新写入的成就 id（已有记录、未达成均不会出现在返回值里）。
 */
export function refreshAchievements(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
): string[] {
  if (!state.meta.started || state.meta.phase === 'create' || !state.domains.cultivate) return [];
  const view = gameView(state);
  const store =
    state.domains.meta &&
    typeof state.domains.meta === 'object' &&
    !Array.isArray(state.domains.meta)
      ? (state.domains.meta as Record<string, unknown>)
      : (state.domains.meta = {});
  const existing = view.ach;
  // 旧视图的 ach 固定路由到 domains.meta.ach；缺失或形状不对时就地规范为对象。
  const ach =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : ((store.ach = {}) as Record<string, unknown>);
  let realm: string | undefined;
  const unlocked: string[] = [];
  for (const def of ACHIEVEMENTS) {
    // 幂等：已有真值（哪怕只是旧档的 {} 或布尔）一律视为已达成，不覆盖首次时间。
    if (ach[def.id]) continue;
    if (!def.test(view)) continue;
    realm ??= achievementRealm(state, content);
    ach[def.id] = {
      y: state.meta.year,
      m: state.meta.month,
      age: number(record(state.domains.cultivate).age),
      realm,
      turn: state.meta.turn,
    } satisfies AchievementEntry;
    unlocked.push(def.id);
  }
  return unlocked;
}
