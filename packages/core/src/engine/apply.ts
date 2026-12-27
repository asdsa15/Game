import { systemNow } from './clock.ts';
import type { CmdCtx, Command } from './ctx.ts';
import type { GameEvent } from './events.ts';
import { makeRng } from './rng.ts';
import { parseGameState, type GameState } from '../state/types.ts';
import { hasTitleContent, refreshTitles, titleInputsFingerprint } from '../rules/titles.ts';
import { achievementFingerprint, refreshAchievements } from '../rules/achievements.ts';

/**
 * 唯一入口：进一个快照，出一个新快照 + 一串事件。
 *
 * 三条性质，都是测试直接断言的：
 *   1. **不原地改**：入参 state 在整个过程中一个字节都不变（命令拿到的是克隆）。
 *   2. **同 seed 同结果**：同状态 + 同命令 + 同参数 → `hashState()` 相同。
 *      P4b 的服务端重放校验就靠这条。
 *   3. **出错不留脏**：命令抛错时，旧快照仍然完好——没有"改了一半"的状态。
 *
 * 为什么不用纯 reducer：旧版 195 个 ACT 全是"直接改 S + 顺手渲染"，
 * 硬改成不可变要动两千多处引用。可变草稿（拿克隆当 draft）既能保留旧写法，
 * 又能在边界上给出不可变语义——这是这次重构唯一省下来的力气。
 * （方案里写的是 immer；实测 GameState 是纯 JSON，`structuredClone` 足够，
 *  少一个依赖、少一层 Proxy 开销。P2 若出现巨型状态再换 immer，接口不变。）
 */

export interface ApplyOptions {
  /** 内容表（116 张）。不传就是空表——P1b 的骨架命令不需要内容 */
  content?: Readonly<Record<string, unknown>>;
  /** 时间注入，测试可冻结 */
  now?: () => number;
  /** 是否在出口再做一次 schema 校验。默认开：宁可慢一点，也别让坏状态流出去 */
  validate?: boolean;
  /** 测试/样本隔离开关；正常游戏与生产重放必须保持默认 false。 */
  isolateWorld?: boolean;
  /**
   * 内容抽取开关（方案 B §3.6"内容开关"）：控制奇遇/事件/因果钩三个抽取器是否启用。
   * 默认开（正常游戏与生产重放都抽取）；仅在"新引擎 vs 冻结旧引擎"的黄金对照重放里
   * 关闭，避免有意的抽取行为改变旧引擎基线。与 `isolateWorld` 解耦——后者还兼管
   * 旧引擎世界域月结，不能借用。
   */
  contentDraw?: boolean;
}

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

interface LogStamp {
  t: string;
  realm: string;
  age: unknown;
  turn: number;
  year: number;
  month: number;
}

function stampOf(state: GameState, content: Readonly<Record<string, unknown>>): LogStamp {
  const cultivate =
    state.domains.cultivate &&
    typeof state.domains.cultivate === 'object' &&
    !Array.isArray(state.domains.cultivate)
      ? (state.domains.cultivate as Record<string, unknown>)
      : {};
  const realms = Array.isArray(content.XIAN_REALMS)
    ? (content.XIAN_REALMS as Record<string, unknown>[])
    : [];
  const pillars = Array.isArray(content.PILLARS)
    ? (content.PILLARS as Record<string, unknown>[])
    : [];
  const positions = Array.isArray(content.POSITIONS) ? (content.POSITIONS as string[]) : [];
  const xian = cultivate.cultivation !== 'shen';
  const realm = xian
    ? `${realms[Number(cultivate.xRealm)]?.name ?? ''}${Array.isArray(realms[Number(cultivate.xRealm)]?.stages) ? `·${(realms[Number(cultivate.xRealm)]?.stages as string[])[Number(cultivate.xStage)] ?? ''}` : ''}`
    : `${pillars[Number(cultivate.pillar)]?.name ?? ''}·${positions[Number(cultivate.pos)] ?? ''}`;
  const months = [
    '正月',
    '二月',
    '三月',
    '四月',
    '五月',
    '六月',
    '七月',
    '八月',
    '九月',
    '十月',
    '冬月',
    '腊月',
  ];
  const xuns = ['上旬', '中旬', '下旬'];
  const calendar =
    state.meta.year > 388 ? `入道第 ${state.meta.year - 388} 年` : `天玄历 ${state.meta.year} 年`;
  return {
    t: `${calendar} · ${months[state.meta.month - 1] ?? state.meta.month} ${xuns[state.meta.xun] ?? ''}`,
    realm,
    age: cultivate.age,
    turn: state.meta.turn,
    year: state.meta.year,
    month: state.meta.month,
  };
}

function recordLogs(state: GameState, events: GameEvent[], stamps: LogStamp[]): void {
  const logs = events.filter(
    (event): event is Extract<GameEvent, { type: 'log' }> => event.type === 'log',
  );
  if (!logs.length) return;
  const domain =
    state.domains.meta &&
    typeof state.domains.meta === 'object' &&
    !Array.isArray(state.domains.meta)
      ? (state.domains.meta as Record<string, unknown>)
      : (state.domains.meta = {});
  const rows = Array.isArray(domain.log) ? (domain.log as unknown[]) : (domain.log = []);
  const chronicle = Array.isArray(domain.chronicle)
    ? (domain.chronicle as unknown[])
    : (domain.chronicle = []);
  for (let index = 0; index < logs.length; index++) {
    const event = logs[index];
    if (!event) continue;
    const stamp = stamps[index] ?? stampOf(state, {});
    const seq = Number(domain.logSeq ?? 0) + 1;
    domain.logSeq = seq;
    rows.unshift({ cat: event.cat, cls: event.cls ?? '', seq, t: stamp.t, txt: event.text });
    chronicle.push({
      age: stamp.age,
      cat: event.cat,
      cls: event.cls ?? '',
      month: stamp.month,
      realm: stamp.realm,
      turn: stamp.turn,
      txt: event.text,
      year: stamp.year,
    });
  }
  if (rows.length > 200) rows.length = 200;
  if (chronicle.length > 4000) chronicle.splice(0, chronicle.length - 4000);
}

const EMPTY_CONTENT: Readonly<Record<string, unknown>> = Object.freeze({});

export function apply<A = undefined>(
  state: GameState,
  cmd: Command<A>,
  args?: A,
  opts: ApplyOptions = {},
): ApplyResult {
  const draft = structuredClone(state);
  const events: GameEvent[] = [];
  const stamps: LogStamp[] = [];
  const rng = makeRng(draft.meta.rngState);

  const ctx: CmdCtx = {
    s: draft,
    c: opts.content ?? EMPTY_CONTENT,
    rng,
    emit: (event) => {
      events.push(event);
      if (event.type === 'log') stamps.push(stampOf(draft, ctx.c));
    },
    now: opts.now ?? systemNow,
    isolateWorld: opts.isolateWorld,
    contentDraw: opts.contentDraw !== false,
  };

  // 命令在这里跑。抛错就让它抛——调用方拿到的旧快照仍然完好
  (cmd as (c: CmdCtx, a?: A) => void)(ctx, args);

  // 功过格：命令成功落账后统一评估一次，把首次达成写入 domains.meta.ach（旧视图 view.ach）。
  // 已有记录不覆盖；创建阶段 / 未开局 / isolateWorld（golden 对照）不评估。
  // 只发提示/被拒绝的命令世界状态未变，不评估（“受阻不触发、不写档”）；有真实变化才评估。
  if (!ctx.isolateWorld && achievementFingerprint(state) !== achievementFingerprint(draft))
    refreshAchievements(draft, ctx.c);

  // 自动授予是命令出口结算，不再调用 apply，避免递归与重复事务。
  // 只比较称号条件读取的小型投影，避免每条命令做两次全量状态 hash；
  // 业务前置条件拒绝（只发 notice、未改状态）仍不会触发称号。
  if (
    !ctx.isolateWorld &&
    hasTitleContent(ctx) &&
    titleInputsFingerprint(state) !== titleInputsFingerprint(draft)
  )
    refreshTitles(ctx);
  draft.meta.rngState = rng.state();
  draft.meta.rngDraws += rng.draws();
  recordLogs(draft, events, stamps);

  const next = opts.validate === false ? draft : parseGameState(draft);
  return { state: next, events };
}
