import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { gameView } from '../state/view.ts';

/**
 * 规则层基础原语。
 *
 * 这里只放“任何域都能用、且不反向依赖具体规则”的小函数，用来打断
 * cultivate ↔ world / timed / combat / spirits 之间的运行时环。
 * 领域结算函数仍留在各自模块，不要往这里堆业务。
 */

export interface ContentRecord {
  [key: string]: unknown;
}

export function table<T>(ctx: CmdCtx, name: string): T {
  const value = ctx.c[name];
  if (value === undefined) throw new CoreError('COMMAND_PRECONDITION', `缺少内容表：${name}`);
  return value as T;
}

/**
 * 可选扩展表读取：缺表返回空值而不是抛错。
 *
 * 扩展表（SKILL_EXT / BODY_NATAL_EXT 等）是**可选增强**——旧内容包与精简测试桩
 * 没有它们，此时规则应回退到 core 常量或 legacy 基线表，而不是整局崩掉。
 */
export function optionalTable<T>(ctx: CmdCtx, name: string): T | undefined {
  const value = ctx.c[name];
  return value === undefined ? undefined : (value as T);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function sharedNum(ctx: CmdCtx, key: string, fallback = 0): number {
  return num(gameView(ctx.s)[key], fallback);
}

export function setShared(ctx: CmdCtx, key: string, value: unknown): void {
  gameView(ctx.s)[key] = value;
}

export function stat(ctx: CmdCtx, key: string, fallback = 1): number {
  const stats = gameView(ctx.s).stats;
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return fallback;
  return num((stats as Record<string, unknown>)[key], fallback) || fallback;
}

export function guessLogCategory(
  text: string,
  cls: '' | 'good' | 'danger',
): 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft' {
  if (/炉|成丹|丹成|阵盘|符箓成|一品|品相/.test(text)) return 'craft';
  if (cls === 'danger') return 'combat';
  const rules: [RegExp, 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft'][] = [
    [
      /一炉|成丹|炸炉|丹成|炼丹|制符|画符|画阵|布阵|阵盘|品相|配方|材料|采到|采集|技艺|淬体|开炉|残料/,
      'craft',
    ],
    [
      /斩|受创|击中|中招|斗法|迎战|出手|遁走|卸力|破绽|守势|蓄力|定神|气血|伤势|敌手|败走|拦住|剑气|拳|掌|暗算|杀|护住|聚气|架势|虚晃/,
      'combat',
    ],
    [/灵石|卖出|买入|坊市|价钱|市价|售出|购得|账|收支|兑换|契约|年供|抽成|香火钱|庙市/, 'trade'],
    [
      /好感|来访|相识|拜师|收徒|道侣|人情|恩义|宗门|家族|族人|弟子|前辈|论道|送礼|交情|提亲|同门|师父|传法/,
      'npc',
    ],
    [
      /修为|打坐|采气|破境|境界|突破|灵力|功法|参悟|静养|闭关|道基|术法|神通|寿元|灵气|灵根|破柱|升位|香火|信众|道心|心魔/,
      'cult',
    ],
    [/奇遇|机缘|遗迹|洞天|秘境|拾得|遇见|遇上|撞见|古怪|古卷|残卷|异象|托梦/, 'story'],
    [
      /岁月|流年|春|夏|秋|冬|听说|传言|传闻|世道|天灾|荒年|疫|朝廷|江湖|百姓|村镇|城中|庙宇|香客/,
      'story',
    ],
  ];
  for (const [pattern, category] of rules) if (pattern.test(text)) return category;
  return 'misc';
}

export function emitLog(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' = '',
  cat?: 'cult' | 'combat' | 'trade' | 'npc' | 'story' | 'misc' | 'craft',
): void {
  ctx.emit({ type: 'log', text, cls, cat: cat ?? guessLogCategory(text, cls) });
}

export function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function n(value: unknown, fallback = 0): number {
  return num(value, fallback);
}

export function v(ctx: CmdCtx): Record<string, unknown> {
  return gameView(ctx.s);
}

export function vn(ctx: CmdCtx, key: string, fallback = 0): number {
  return n(v(ctx)[key], fallback);
}

export function set(ctx: CmdCtx, key: string, value: unknown): void {
  v(ctx)[key] = value;
}

export function log(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' = '',
  cat: 'cult' | 'combat' | 'trade' | 'craft' | 'npc' | 'enc' | 'story' | 'misc' = 'misc',
): void {
  ctx.emit({ type: 'log', text, cls, cat });
}

export function notice(ctx: CmdCtx, text: string): void {
  ctx.emit({ type: 'notice', text, cls: 'danger' });
}

/** 战斗域专用的日志出口；与 combat-model.log 保持同一 cat 口径。 */
export function logCombat(
  ctx: CmdCtx,
  text: string,
  cls: '' | 'good' | 'danger' | 'combo' = '',
): void {
  ctx.emit({ type: 'log', cat: 'combat', text, cls });
}
