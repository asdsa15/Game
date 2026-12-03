/**
 * 前端可观测性（架构优化方案 方向四）：错误采集 + 表现层降级计数。
 *
 * 设计约束，按重要性排：
 * 1. **绝不影响游戏**：所有入口 try/catch 兜住，失败只吞不抛；渲染热路径上只多一次 Map 查找。
 * 2. **默认静默**：没有 install 之前所有计数都是空操作；install 之后仍要过闸门——
 *    `file:` 协议、离线、未登录一律只计数不上报（需求：没有登录用户或离线时不上报）。
 * 3. **只报聚合，不报原文**：按 (kind, reason, key, outcome, source, message) 聚合成计数，
 *    消息截断 200 字、抹掉邮箱与长令牌样式串，**永不上报堆栈与完整 URL**。
 * 4. **进程内有界**：最多 60 个聚合键；达到批量阈值（默认 10 个聚合项）或 30 秒冲刷一次；
 *    上报失败不重试，避免"断网 → 每 30 秒重试 → 失败日志风暴"。
 *
 * 服务端端点：`POST /analytics/observability`（apps/api/src/routes/analytics.ts），
 * 只做 Zod 校验 + 清洗 + 结构化日志，不落库（不改 schema，见落地记录"未做"一节）。
 */
import { getRuntimeContentVersion } from '@wendao/content';
import { hasToken } from './api';

/**
 * 允许上报的类别。这份清单与服务端 Zod 枚举**必须一致**：
 * 客户端加了新类别而服务端没加，整批会被 400 拒掉。
 */
export const OBS_KINDS = [
  'web.error',
  'web.rejection',
  'copy.fallback',
  'art.missing',
  'panel.error',
  'cloud.sync',
] as const;
export type ObsKind = (typeof OBS_KINDS)[number];

const MAX_MESSAGE = 200;
const MAX_FIELD = 80;
const MAX_KEYS = 60;
const DEFAULT_MAX_ENTRIES = 10;
const DEFAULT_FLUSH_INTERVAL_MS = 30_000;

export interface ObsDetail {
  /** 细分原因：missing-key / empty-text / placeholder / resolve-null / frames-missing … */
  reason?: string;
  /** 命中的键（文案键、美术键、面板名）。 */
  key?: string;
  /** 人读样本，会被截断与清洗。 */
  message?: string;
  /** 归一化后的 文件名:行号，不含目录与查询串。 */
  source?: string;
  /** 云同步用：success / conflict / error。 */
  outcome?: string;
}

export interface ObsEntry {
  kind: ObsKind;
  reason: string;
  key: string;
  message: string;
  source: string;
  outcome: string;
  count: number;
  durationMsTotal: number;
  durationMsMax: number;
}

export interface ObsBatch {
  contentVersion: string;
  client: string;
  sentAt: number;
  entries: ObsEntry[];
}

const EMAIL_LIKE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const SECRET_LIKE = /[A-Za-z0-9_\-+/=]{32,}/g;

/** 单行化 + 截断。所有对外文本都过这一道。 */
function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const flat = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 1))}…` : flat;
}

/** 抹掉邮箱与长令牌样式串：日志里不该出现玩家可识别信息，也不该出现凭证。 */
function scrub(text: string): string {
  return text.replace(EMAIL_LIKE, '[mail]').replace(SECRET_LIKE, '[token]');
}

/** `https://host/assets/x.js?v=1` → `x.js:12`；不带目录、不带查询串。 */
function sourceOf(filename: unknown, line: unknown): string {
  const raw = typeof filename === 'string' ? filename : '';
  if (!raw) return '';
  // 去掉查询串与 hash：`index-abc.js?v=1#x` 只留 `index-abc.js`。
  const base = (raw.split(/[\\/]/).pop() ?? '').split(/[?#]/)[0] ?? '';
  const n = Number(line);
  return clip(base + (Number.isFinite(n) && n > 0 ? `:${n}` : ''), MAX_FIELD);
}

/** 把任意原因压成一行人读文本。 */
function describe(cause: unknown): string {
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`;
  if (typeof cause === 'string') return cause;
  if (cause && typeof cause === 'object') {
    try {
      return JSON.stringify(cause);
    } catch {
      /* 循环引用等：退回原型名 */
      return Object.prototype.toString.call(cause);
    }
  }
  return String(cause ?? '');
}

function readClientId(): string {
  try {
    return globalThis.localStorage?.getItem('wendao-content-client') ?? 'guest';
  } catch {
    /* 隐私模式禁 localStorage：用固定占位，不影响上报 */
    return 'guest';
  }
}

/** 上报闸门：本地单文件版、离线、未登录都不报。 */
function defaultGate(): boolean {
  if (globalThis.location?.protocol === 'file:') return false;
  if (globalThis.navigator?.onLine === false) return false;
  return hasToken();
}

async function defaultPost(batch: ObsBatch): Promise<void> {
  await fetch('/analytics/observability', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(batch),
    keepalive: true,
  });
}

/** 最小事件目标接口：真实 window 与单测假对象都满足，避免把 DOM 类型带进模块契约。 */
export interface ObsEventTarget {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export interface ObservabilityOptions {
  post?: (batch: ObsBatch) => Promise<void>;
  /** 上报闸门；默认 `默认未登录/离线/file: 不上报`。 */
  gate?: () => boolean;
  /** 聚合项达到这个数就立即冲刷；默认 10。 */
  maxEntries?: number;
  /** 定时冲刷间隔；默认 30 秒。 */
  flushIntervalMs?: number;
  /** 聚合键上限；默认 60。 */
  maxKeys?: number;
  now?: () => number;
  contentVersion?: () => string;
  clientId?: () => string;
  /** 观测自身出错时的出口，默认静默。 */
  onError?: (error: unknown) => void;
}

export interface Observability {
  /** install 后为 true；关掉即清空窗口。 */
  readonly enabled: boolean;
  setEnabled(value: boolean): void;
  /** 计数 +1（同键聚合）。 */
  count(kind: ObsKind, detail?: ObsDetail): void;
  /** 计数 +1 并累计耗时（云同步时延）。 */
  metric(kind: ObsKind, durationMs: number, detail?: ObsDetail): void;
  /** 立即冲刷；永不 reject。 */
  flush(): Promise<void>;
  /** 当前窗口的聚合快照（不消费、不清空），供调试与单测。 */
  snapshot(): ObsEntry[];
  /** 计数统计：观察到的次数、被丢弃的次数、待冲刷的聚合项数。 */
  stats(): { observed: number; dropped: number; pending: number; sentAt: number };
  /** 清空窗口与定时器（单测用）。 */
  reset(): void;
  /** 挂 window 监听，返回解绑函数。 */
  install(target: ObsEventTarget): () => void;
}

export function createObservability(options: ObservabilityOptions = {}): Observability {
  const now = options.now ?? (() => Date.now());
  const gate = options.gate ?? defaultGate;
  const post = options.post ?? defaultPost;
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  const flushIntervalMs = Math.max(1000, options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS);
  const maxKeys = Math.max(1, options.maxKeys ?? MAX_KEYS);
  const contentVersionOf = options.contentVersion ?? (() => getRuntimeContentVersion());
  const clientIdOf = options.clientId ?? readClientId;
  const onError = options.onError ?? ((): void => undefined);

  const pending = new Map<string, ObsEntry>();
  let on = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let observed = 0;
  let dropped = 0;
  let sentAt = 0;

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(): void {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, flushIntervalMs);
  }

  function safeGate(): boolean {
    try {
      return gate() === true;
    } catch (error) {
      onError(error);
      return false;
    }
  }

  function record(kind: ObsKind, detail: ObsDetail, durationMs?: number): void {
    if (!on) return;
    try {
      const reason = clip(detail.reason, MAX_FIELD);
      const key = clip(detail.key, MAX_FIELD);
      const source = clip(detail.source, MAX_FIELD);
      const outcome = clip(detail.outcome, 16);
      const message = clip(scrub(clip(detail.message, MAX_MESSAGE * 2)), MAX_MESSAGE);
      const id = [kind, reason, key, outcome, source, message].join('\u0001');
      const ms =
        typeof durationMs === 'number' && Number.isFinite(durationMs)
          ? Math.max(0, Math.round(durationMs))
          : 0;
      const existing = pending.get(id);
      if (existing) {
        existing.count += 1;
        existing.durationMsTotal += ms;
        existing.durationMsMax = Math.max(existing.durationMsMax, ms);
      } else {
        if (pending.size >= maxKeys) {
          // 超出上限说明出了成片新问题；丢新的、保已有的，避免内存无界。
          dropped += 1;
          return;
        }
        pending.set(id, {
          kind,
          reason,
          key,
          message,
          source,
          outcome,
          count: 1,
          durationMsTotal: ms,
          durationMsMax: ms,
        });
      }
      observed += 1;
      if (pending.size >= maxEntries) void flush();
      else schedule();
    } catch (error) {
      // 计数失败绝不影响调用方（copy/ui-art 在渲染热路径上）。
      onError(error);
    }
  }

  async function flush(): Promise<void> {
    if (!on || flushing) return;
    clearTimer();
    if (pending.size === 0) return;
    const entries = [...pending.values()].map((entry) => ({ ...entry }));
    pending.clear();
    if (!safeGate()) return; // 未登录/离线：丢弃本窗口，不重试、不堆积
    flushing = true;
    try {
      await post({
        contentVersion: contentVersionOf(),
        client: clientIdOf(),
        sentAt: now(),
        entries,
      });
      sentAt = now();
    } catch (error) {
      // 上报失败不重试：端点挂了不该反过来拖慢游戏。
      onError(error);
    } finally {
      flushing = false;
    }
  }

  function setEnabled(value: boolean): void {
    on = value === true;
    if (!on) {
      clearTimer();
      pending.clear();
    }
  }

  function install(target: ObsEventTarget): () => void {
    setEnabled(true);
    const onErrorEvent = (event: unknown): void => {
      try {
        const e = event as {
          message?: unknown;
          filename?: unknown;
          lineno?: unknown;
          error?: unknown;
        };
        // 资源加载失败（img/script）也走 error 事件但没有 message，不计入脚本错误。
        if (!e || typeof e.message !== 'string' || !e.message) return;
        record('web.error', {
          reason: e.error instanceof Error ? e.error.name : 'uncaught',
          message: e.message,
          source: sourceOf(e.filename, e.lineno),
        });
      } catch (error) {
        onError(error);
      }
    };
    const onRejection = (event: unknown): void => {
      try {
        const e = event as { reason?: unknown };
        record('web.rejection', {
          reason: e?.reason instanceof Error ? e.reason.name : 'unhandled',
          message: describe(e?.reason),
        });
      } catch (error) {
        onError(error);
      }
    };
    const onPageHide = (): void => {
      // 关页前最后一批：fetch(keepalive) 仍有机会送达。
      void flush();
    };
    try {
      target.addEventListener('error', onErrorEvent);
      target.addEventListener('unhandledrejection', onRejection);
      target.addEventListener('pagehide', onPageHide);
    } catch (error) {
      onError(error);
    }
    return () => {
      try {
        target.removeEventListener('error', onErrorEvent);
        target.removeEventListener('unhandledrejection', onRejection);
        target.removeEventListener('pagehide', onPageHide);
      } catch (error) {
        onError(error);
      }
      setEnabled(false);
    };
  }

  return {
    get enabled() {
      return on;
    },
    setEnabled,
    count(kind, detail = {}) {
      record(kind, detail);
    },
    metric(kind, durationMs, detail = {}) {
      record(kind, detail, durationMs);
    },
    flush,
    snapshot: () => [...pending.values()].map((entry) => ({ ...entry })),
    stats: () => ({ observed, dropped, pending: pending.size, sentAt }),
    reset() {
      clearTimer();
      pending.clear();
      observed = 0;
      dropped = 0;
      sentAt = 0;
    },
    install,
  };
}

/** 全应用共享的单例：未 install 前一切都是空操作。 */
export const observability = createObservability();

/** 计数钩子；未启用时是空操作，调用方不必判空。 */
export function obsCount(kind: ObsKind, detail?: ObsDetail): void {
  observability.count(kind, detail);
}

/** 时延钩子（云同步健康上报）。 */
export function obsMetric(kind: ObsKind, durationMs: number, detail?: ObsDetail): void {
  observability.metric(kind, durationMs, detail);
}

/**
 * 云同步健康 → 观测计数的适配器。
 * 接线方式（由 store 层决定，本模块不 import 任何 store，避免环依赖）：
 * ```ts
 * createCloudSync({ ...deps, onMetric: cloudMetricToObs })
 * ```
 * `syncNow` 已经 try/catch 兜住回调，这里再兜一层是为了让度量永不反噬同步。
 */
export function cloudMetricToObs(
  metric: {
    outcome: string;
    durationMs: number;
    phase: string;
    status: number;
  },
  target: Observability = observability,
): void {
  try {
    if (metric.outcome === 'none') return; // 未登录/无对局：不制造假样本
    target.metric('cloud.sync', metric.durationMs, {
      reason: metric.phase,
      outcome: metric.outcome,
      message: metric.status ? `status ${metric.status}` : '',
    });
  } catch {
    /* 观测失败不影响同步 */
  }
}

/** 面板异步加载失败（PlayView 的 AsyncPanelError 处调用）。 */
export function obsPanelError(
  panel: string,
  cause?: unknown,
  target: Observability = observability,
): void {
  target.count('panel.error', { reason: 'async-load', key: panel, message: describe(cause) });
}

/** 挂全局错误监听；返回解绑函数。main.ts 启动时调一次。 */
export function installObservability(
  target: ObsEventTarget = globalThis as unknown as ObsEventTarget,
): () => void {
  try {
    return observability.install(target);
  } catch {
    /* 观测装配失败不该拦住启动 */
    return () => undefined;
  }
}
