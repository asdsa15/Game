/**
 * 文案接线层（A 线）：只读 C 线 `copy_pack.json` 的结构，不新增文案、不改键名。
 *
 * 规则（契约 §3.5 + Kimi 终审 §三/§五）：
 * - `next` 是玩家看到的按钮文字，`target` 是机器页签键，二者不混用。
 * - `target` 只准落在契约 §3.5 的真实枚举上；不在枚举内的一律视为不合法，回退旧文案。
 * - 占位符 `{name}` / `{price}` 必须由调用方格式化后传入；仍有未填充占位符的条目不上屏。
 * - 未知状态、加载失败、无真实 CTA 的位置继续用旧文案 fallback，不硬套新文案。
 */
import { COPY_ENTRIES, COPY_SOURCE, COPY_VERSION, type CopyEntry } from './copy-data';
import { obsCount } from './observability';
import { PLAY_TARGETS, isPlayTab, mainTabOf, type PlayTarget } from './play-tabs';

export { COPY_ENTRIES, COPY_SOURCE, COPY_VERSION, PLAY_TARGETS };
export type { CopyEntry, PlayTarget };

/**
 * 契约 §3.5 允许的目的地：**由页签模型派生**，不再手抄。
 * 真源是 `play-tabs.ts` 的 PLAY_TABS；加页签只改那一处，本文件自动跟上。
 */
const TARGET_SET: ReadonlySet<string> = new Set<string>(PLAY_TARGETS);

export function isPlayTarget(value: unknown): value is PlayTarget {
  return typeof value === 'string' && TARGET_SET.has(value);
}

/** `play/<mainTab>/<playTab>` → 两段页签键；不合法返回 null（调用方不得自行造路由）。 */
export function parseTarget(value: unknown): { main: string; tab: string } | null {
  if (!isPlayTarget(value)) return null;
  const [, main, tab] = value.split('/');
  if (!main || !tab || !isPlayTab(tab) || mainTabOf(tab) !== main) return null;
  return { main, tab };
}

const PLACEHOLDER = /\{(\w+)\}/g;
const UNFILLED = /\{\w+\}/;

/** 填充 `{name}` 占位符；缺变量或残留占位符时返回空串，避免原样上屏。 */
export function fillPlaceholders(text: string, vars?: Record<string, string | number>): string {
  const filled = text.replace(PLACEHOLDER, (whole, name: string) => {
    const value = vars?.[name];
    return value === undefined ? whole : String(value);
  });
  return UNFILLED.test(filled) ? '' : filled;
}

/**
 * 取一条文案；缺键、空文本、残留占位符均返回空串，交给调用方 fallback。
 * 三种 fallback 各记一次"表现层降级"计数（方向四）：漏项在线上原本是静默的，
 * 只有计数能把它变成"哪条键在跌回旧文案"。计数未启用时是空操作，不影响返回值。
 */
export function copyText(key: string, vars?: Record<string, string | number>): string {
  const entry = COPY_ENTRIES[key];
  if (!entry) {
    obsCount('copy.fallback', { reason: 'missing-key', key });
    return '';
  }
  if (typeof entry.text !== 'string' || !entry.text.trim()) {
    obsCount('copy.fallback', { reason: 'empty-text', key });
    return '';
  }
  const text = fillPlaceholders(entry.text, vars);
  if (!text) obsCount('copy.fallback', { reason: 'placeholder', key });
  return text;
}

/** 按钮/入口短文案：取不到就用旧文案，不出现空按钮。 */
export function btnLabel(key: string, fallback: string): string {
  return copyText(key) || fallback;
}

/** 操作微反馈：只取 micro.* 命名空间。 */
export function microText(key: string, vars?: Record<string, string | number>): string {
  return key.startsWith('micro.') ? copyText(key, vars) : '';
}

export interface EmptyCopy {
  key: string;
  text: string;
  /** 玩家可见的按钮文字；为 null 时不渲染 CTA。 */
  next: string | null;
  /** 机器页签键；为 null 时不渲染 CTA（页内动作优先）。 */
  target: PlayTarget | null;
  inPanel: boolean;
}

/**
 * 空态三要素（缺什么／为何补齐／下一步）。
 * `next` 与 `target` 必须成对且 target 合法，否则整条不启用，保留旧空态。
 * `variant` 用于 C 线拆分态（如 `empty.fudi` 的 `unlocked_empty`）。
 */
export function emptyCopy(key: string, variant?: string): EmptyCopy | null {
  const entry = COPY_ENTRIES[key];
  if (!entry) {
    obsCount('copy.fallback', { reason: 'missing-key', key });
    return null;
  }
  const source = variant ? entry.variants?.[variant] : undefined;
  const text = fillPlaceholders(source?.text ?? entry.text ?? '');
  if (!text) {
    obsCount('copy.fallback', { reason: 'placeholder', key });
    return null;
  }
  const next = source?.next ?? entry.next ?? '';
  const target = source?.target ?? entry.target ?? '';
  const cta = next && isPlayTarget(target) ? { next, target } : { next: null, target: null };
  return {
    key: variant ? `${key}#${variant}` : key,
    text,
    next: cta.next,
    target: cta.target,
    inPanel: source?.inPanel === true,
  };
}

/* ---------------------------------------------------------------- 微反馈 */

/**
 * 引擎 notice → 文案包 micro.* 的**精确等价**映射。
 * 只收语义完全一致、且引擎不携带额外数值的条目；带数值或场景不符的一律保留原提示。
 * 其余 micro.*（购入/卖出/采集/炼制成功等）需要引擎补发成功事件，已在 `变更请求_A.md` 登记。
 */
const NOTICE_RULES: readonly { pattern: RegExp; key: string }[] = [
  { pattern: /^灵石不足$/, key: 'micro.stones_short' },
  { pattern: /^破境 · /, key: 'micro.breakthrough_ok' },
  { pattern: /^此关未过$/, key: 'micro.breakthrough_fail' },
  { pattern: /^本境已.+满——该去破境/, key: 'micro.xinggong_full' },
];

/** 把引擎提示语换成文案包的微反馈；未命中返回原文。 */
export function microNotice(text: unknown): string {
  const value = typeof text === 'string' ? text : '';
  if (!value) return '';
  for (const rule of NOTICE_RULES) {
    if (rule.pattern.test(value)) return microText(rule.key) || value;
  }
  return value;
}

/* ---------------------------------------------------------------- 纪事标签 */

export type ChronTone = 'gold' | 'ink' | 'jade' | 'cinnabar' | 'azur';

export interface ChronTag {
  key: string;
  label: string;
  tone: ChronTone;
}

const CHRON_TONES: Record<string, ChronTone> = {
  'chron.gain': 'gold',
  'chron.loss': 'ink',
  'chron.breakthrough': 'jade',
  'chron.danger': 'cinnabar',
  'chron.fortune': 'jade',
  'chron.relations': 'azur',
};

function chronTagOf(key: string): ChronTag | null {
  const label = copyText(key);
  const tone = CHRON_TONES[key];
  return label && tone ? { key, label, tone } : null;
}

/**
 * 纪事语义标签：只在类别与结果都确凿时给标签，拿不准就不给（宁缺勿错标）。
 * 危险只用于 danger 结果；正向入账用金；破境/渡劫用青瓷；奇遇用青玉；往来用黛蓝。
 */
export function chronTag(cat: unknown, cls: unknown, text: unknown): ChronTag | null {
  const category = typeof cat === 'string' ? cat : '';
  const result = typeof cls === 'string' ? cls : '';
  const line = typeof text === 'string' ? text : '';
  if (result === 'danger') return chronTagOf('chron.danger');
  if (category === 'npc') return chronTagOf('chron.relations');
  if (category === 'story') return chronTagOf('chron.fortune');
  if (category === 'trade') return chronTagOf('chron.gain');
  if (category === 'combat') return result === 'good' ? chronTagOf('chron.gain') : null;
  if (category === 'cult') {
    if (/破境|突破|升境|破柱|结丹|渡劫|道胎|尸解|证位/.test(line))
      return chronTagOf('chron.breakthrough');
    if (/损失|折损|反噬|耗损|跌落/.test(line)) return chronTagOf('chron.loss');
    if (result === 'good') return chronTagOf('chron.gain');
  }
  return null;
}
