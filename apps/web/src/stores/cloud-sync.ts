/**
 * 云同步层：槽 0 的防抖上传、If-Match 乐观锁、409 冲突与瞬时故障补试。
 *
 * 从 `stores/game.ts` 拆出（架构优化方案 方向二）。拆出的正当性在于**并发正确性可以单独验证**：
 * 此前 generation 守卫、cloudPending 重入、补试代数全混在 setup store 里，只能靠 E2E 观察。
 *
 * 状态由调用方持有并以 ref 传入；本模块不 new 任何 Pinia store，纯函数式组合。
 * 与 store 的契约只有三条：
 *   1. `getState()` 返回当前快照（null 表示无对局）；
 *   2. `getCommands()` 返回命令史，用于云信封的 meta；
 *   3. `applyLoaded()` 在"从云端恢复"时把快照交回 store（含破境续进等修复）。
 */
import { computed, ref } from 'vue';
import { api, ApiError, type SaveDetail, type SaveEnvelopeV2 } from '../api';
// 只引适配器，不引 store：cloud-sync → observability → api，无环。
import { cloudMetricToObs } from '../observability';
import { isGameState, stableStringify, type GameState } from '@wendao/core';
import type { GameCommand } from './local-save';

export const CLOUD_SLOT = 0;
const CLOUD_DEBOUNCE_MS = 800;
/** 429/5xx 属瞬时故障：2 秒后自动补试，每代最多两次。 */
const RETRY_DELAY_MS = 2000;
const MAX_RETRY_ATTEMPTS = 2;
/** 云存档单次请求上限；超过即视为瞬时故障，释放 syncing 状态。 */
const CLOUD_REQUEST_TIMEOUT_MS = 15_000;

export type CloudSyncStatus = 'idle' | 'syncing' | 'success' | 'error' | 'conflict';

/** 云同步健康度量（方向四）。本模块只上报，不碰 fetch——接线由 store / observability 决定。 */
export interface CloudSyncMetric {
  /** 一次同步尝试的结局；`none` 表示没有数据或未登录，直接跳过。 */
  outcome: 'success' | 'conflict' | 'error' | 'none';
  /** syncing → 终态的耗时；`none` 为 0。 */
  durationMs: number;
  /** 触发来源：同步写入 / 冷启引导 / 从云端载入。 */
  phase: 'sync' | 'bootstrap' | 'load';
  /** 失败时的 HTTP 状态；成功或无网络错误为 0。 */
  status: number;
}

/**
 * 可注入的度量出口。默认不注入即完全静默（单测与本地单文件版不需要接线）。
 * 实现方**不得**在这里直接联网；交由 observability 批量上报。
 */
export type CloudSyncOnMetric = (metric: CloudSyncMetric) => void;

export interface CloudSyncDeps {
  /** 当前快照；无对局返回 null。 */
  getState: () => GameState | null;
  /** 命令史，写进云信封 meta.commands。 */
  getCommands: () => GameCommand[];
  /** 是否有登录用户；未登录一律不同步。 */
  hasUser: () => boolean;
  /** 从云端恢复快照（调用方负责 applyLoaded + 落本地盘）。 */
  onRestore: (detail: SaveDetail) => boolean;
  /** 本地写盘后递增的修订号，用于识别"上传途中又改过档"。 */
  getLocalRevision: () => number;
  /**
   * 可选的健康度量出口。不传时走 observability 的默认适配器
   * （未安装观测则自动静默）。本模块不联网、不抛错。
   */
  onMetric?: CloudSyncOnMetric;
}

/** 单调时钟；performance 不可用时退回 Date.now，度量精度不影响正确性。 */
function clock(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** 状态机终态 → 度量结局；`idle` 视为没跑（`none`），不制造假样本。 */
function outcomeOf(status: CloudSyncStatus): CloudSyncMetric['outcome'] {
  if (status === 'success') return 'success';
  if (status === 'conflict') return 'conflict';
  if (status === 'error') return 'error';
  return 'none';
}

/**
 * 默认度量出口：交给 observability 的批量上报。
 * 未 install 观测（本地单文件版、单测）时它是空操作，所以默认接线也不改变既有行为。
 */
const defaultOnMetric: CloudSyncOnMetric = (metric) => cloudMetricToObs(metric);

/** 统一出口：任何异常都不许从度量回调溢出到同步流程。 */
function report(deps: CloudSyncDeps, metric: CloudSyncMetric, startedAt?: number): void {
  const emit = deps.onMetric ?? defaultOnMetric;
  try {
    emit({
      ...metric,
      durationMs: typeof startedAt === 'number' ? Math.max(0, Math.round(clock() - startedAt)) : 0,
    });
  } catch {
    /* 观测失败不影响同步 */
  }
}

function cloudMeta(state: GameState, commands: GameCommand[]): Record<string, unknown> {
  const cultivate =
    state.domains.cultivate && typeof state.domains.cultivate === 'object'
      ? (state.domains.cultivate as Record<string, unknown>)
      : {};
  const meta =
    state.domains.meta && typeof state.domains.meta === 'object'
      ? (state.domains.meta as Record<string, unknown>)
      : {};
  return {
    ...(typeof meta.name === 'string' ? { dao: meta.name } : {}),
    ...(typeof cultivate.xRealm === 'number' ? { realm: cultivate.xRealm } : {}),
    ...(typeof cultivate.age === 'number' ? { age: cultivate.age } : {}),
    turn: state.meta.turn,
    commands,
  };
}

export function createCloudSync(deps: CloudSyncDeps) {
  const status = ref<CloudSyncStatus>('idle');
  const error = ref('');
  const version = ref<number | null>(null);
  const lastSyncedAt = ref<string | null>(null);

  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryRun = -1;
  let retryAttempts = 0;
  let running = false;
  let pending = false;
  let bootstrapping = false;
  let forceVersion: number | null = null;
  /** 每次"作废在途请求"递增；任何 await 之后都要核对 run === generation。 */
  let generation = 0;
  /** 最近一次失败的状态码；只用于度量分维度，不参与同步判定。 */
  let lastFailureStatus = 0;
  const activeRequests = new Set<AbortController>();

  const isBusy = computed(() => status.value === 'syncing');

  /** 每个云请求都带自己的取消信号与超时；invalidate 会中止全部在途请求。 */
  async function withRequest<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    activeRequests.add(controller);
    const timer = setTimeout(() => controller.abort(), CLOUD_REQUEST_TIMEOUT_MS);
    try {
      return await run(controller.signal);
    } finally {
      clearTimeout(timer);
      activeRequests.delete(controller);
    }
  }

  function buildSave(): SaveEnvelopeV2 | null {
    const current = deps.getState();
    if (!current) return null;
    return {
      format: 'wendao-save',
      version: 2,
      contentVersion: current.meta.contentVersion,
      savedAt: Date.now(),
      seed: current.meta.seed,
      state: current as unknown as Record<string, unknown>,
      meta: cloudMeta(current, deps.getCommands()),
    };
  }

  /** 让所有在途请求失效，并清干净定时器与状态。 */
  function invalidate(): void {
    generation += 1;
    for (const controller of activeRequests) controller.abort();
    activeRequests.clear();
    clearTimeout(debounceTimer);
    clearTimeout(retryTimer);
    retryRun = -1;
    retryAttempts = 0;
    pending = false;
    running = false;
    bootstrapping = false;
    forceVersion = null;
    version.value = null;
    status.value = 'idle';
    error.value = '';
    lastSyncedAt.value = null;
  }

  function setFailure(cause: unknown): void {
    const aborted =
      cause instanceof Error && (cause.name === 'AbortError' || cause.name === 'TimeoutError');
    lastFailureStatus = cause instanceof ApiError ? cause.status : 0;
    status.value = cause instanceof ApiError && cause.status === 409 ? 'conflict' : 'error';
    const details = cause instanceof ApiError ? cause.details : undefined;
    const currentVersion =
      details && typeof details === 'object' && 'currentVersion' in details
        ? Number(details.currentVersion)
        : NaN;
    if (Number.isInteger(currentVersion) && currentVersion > 0) version.value = currentVersion;
    error.value =
      status.value === 'conflict'
        ? '云端与本机各执一词。择一而续。'
        : cause instanceof ApiError && cause.status === 404
          ? '云端尚无此卷，本机进度仍在。'
          : cause instanceof ApiError && cause.code === 'OFFLINE'
            ? '离线亦可修行。联网后自动合卷。'
            : aborted || (cause instanceof ApiError && cause.status === 0)
              ? '云路暂断，本机修行不受影响。'
              : cause instanceof TypeError
                ? '云路暂断，本机修行不受影响。'
                : '合卷未成，本机进度已保留。';
    pending = false;
    const transient = cause instanceof ApiError && (cause.status === 429 || cause.status >= 500);
    if (transient && retryAttempts < MAX_RETRY_ATTEMPTS) {
      retryAttempts += 1;
      retryRun = generation;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (retryRun !== generation) return;
        if (!deps.hasUser() || !deps.getState() || bootstrapping) return;
        if (status.value !== 'error') return;
        void syncNow().catch(setFailure);
      }, RETRY_DELAY_MS);
    }
  }

  function schedule(): void {
    if (!deps.hasUser() || !deps.getState() || bootstrapping || status.value === 'conflict') return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void syncNow().catch(setFailure);
    }, CLOUD_DEBOUNCE_MS);
  }

  async function syncNow(overwrite = false): Promise<boolean> {
    if (!deps.hasUser() || !deps.getState() || bootstrapping) return false;
    if (status.value === 'conflict' && !overwrite) return false;
    const startedAt = clock();
    lastFailureStatus = 0;
    clearTimeout(debounceTimer);
    if (overwrite) forceVersion = version.value;
    pending = true;
    if (running) return false;
    running = true;
    const run = generation;
    status.value = 'syncing';
    error.value = '';
    try {
      while (pending && run === generation && deps.hasUser() && deps.getState()) {
        pending = false;
        const revision = deps.getLocalRevision();
        const save = buildSave();
        if (!save) break;
        const expected = forceVersion ?? version.value;
        forceVersion = null;
        if (expected === null) {
          let remote: SaveDetail | null = null;
          try {
            remote = await withRequest((signal) => api.getSave(CLOUD_SLOT, signal));
          } catch (e) {
            if (run !== generation || !deps.hasUser()) return false;
            if (!(e instanceof ApiError && e.status === 404)) {
              setFailure(e);
              return false;
            }
          }
          if (run !== generation || !deps.hasUser()) return false;
          if (remote) version.value = remote.version;
        }
        try {
          const result = await withRequest((signal) =>
            api.putSave(CLOUD_SLOT, save, version.value ?? undefined, signal),
          );
          if (run !== generation || !deps.hasUser()) return false;
          version.value = result.version;
          lastSyncedAt.value = result.updatedAt;
          status.value = 'success';
          retryAttempts = 0;
          retryRun = -1;
          clearTimeout(retryTimer);
          if (revision !== deps.getLocalRevision()) pending = true;
        } catch (e) {
          if (run !== generation || !deps.hasUser()) return false;
          setFailure(e);
          break;
        }
      }
      return status.value === 'success';
    } finally {
      // 只在真正跑完的那一代上报：被 invalidate 掉的半程既没结局也没意义。
      if (run === generation) {
        report(
          deps,
          {
            outcome: outcomeOf(status.value),
            durationMs: 0,
            phase: 'sync',
            status: lastFailureStatus,
          },
          startedAt,
        );
      }
      if (run === generation) running = false;
      if (run !== generation && pending && deps.hasUser() && !bootstrapping) {
        void syncNow().catch(setFailure);
      }
    }
  }

  function overwrite(): Promise<boolean> {
    return syncNow(true);
  }

  function restore(detail: SaveDetail): boolean {
    if (!deps.onRestore(detail)) {
      status.value = 'error';
      error.value = '云端存档无法恢复，本机进度仍在。';
      return false;
    }
    version.value = detail.version;
    lastSyncedAt.value = detail.updatedAt;
    status.value = 'success';
    error.value = '';
    return true;
  }

  async function loadCloud(): Promise<boolean> {
    if (!deps.hasUser()) return false;
    const run = generation;
    const startedAt = clock();
    lastFailureStatus = 0;
    const revision = deps.getLocalRevision();
    bootstrapping = true;
    status.value = 'syncing';
    error.value = '';
    try {
      const detail = await withRequest((signal) => api.getSave(CLOUD_SLOT, signal));
      if (run !== generation || !deps.hasUser()) return false;
      if (revision !== deps.getLocalRevision()) {
        version.value = detail.version;
        status.value = 'conflict';
        error.value = '云端与本机各执一词。择一而续。';
        return false;
      }
      return restore(detail);
    } catch (e) {
      if (run !== generation || !deps.hasUser()) return false;
      setFailure(e);
      return false;
    } finally {
      if (run === generation) {
        bootstrapping = false;
        report(
          deps,
          {
            outcome: outcomeOf(status.value),
            durationMs: 0,
            phase: 'load',
            status: lastFailureStatus,
          },
          startedAt,
        );
      }
    }
  }

  async function bootstrap(loadLocalFirst: () => void): Promise<void> {
    const run = generation;
    const startedAt = clock();
    lastFailureStatus = 0;
    /** 交给 syncNow 的那条路径由 syncNow 自己上报，避免一次同步记两条。 */
    let delegated = false;
    bootstrapping = true;
    clearTimeout(debounceTimer);
    pending = false;
    try {
      if (!deps.getState()) loadLocalFirst();
      status.value = 'syncing';
      error.value = '';
      let remote: SaveDetail;
      try {
        remote = await withRequest((signal) => api.getSave(CLOUD_SLOT, signal));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
        if (run !== generation || !deps.hasUser()) return;
        version.value = null;
        if (!deps.getState()) {
          status.value = 'idle';
          return;
        }
        bootstrapping = false;
        delegated = true;
        await syncNow();
        return;
      }
      if (run !== generation || !deps.hasUser()) return;
      const detail = remote;
      const localState = deps.getState();
      if (!isGameState(detail.state)) {
        status.value = 'error';
        error.value = '合卷未成，本机进度已保留。';
        return;
      }
      version.value = detail.version;
      if (!localState) {
        restore(detail);
        return;
      }
      if (stableStringify(localState) === stableStringify(detail.state)) {
        lastSyncedAt.value = detail.updatedAt;
        status.value = 'success';
        return;
      }
      status.value = 'conflict';
      error.value = '云端与本机各执一词。择一而续。';
    } catch (e) {
      if (run === generation && deps.hasUser()) setFailure(e);
    } finally {
      if (run === generation) {
        bootstrapping = false;
        if (!delegated) {
          report(
            deps,
            {
              outcome: outcomeOf(status.value),
              durationMs: 0,
              phase: 'bootstrap',
              status: lastFailureStatus,
            },
            startedAt,
          );
        }
      }
    }
  }

  /**
   * 登录用户变化：旧代全作废，再按需冷启一次。
   * 注意顺序——invalidate 会清掉 bootstrapping，必须**先作废再启动**，
   * 且 bootstrap 内部捕获的 run 要晚于 generation 的递增。
   */
  function onUserChanged(
    userId: string | null,
    bootstrapNow: () => Promise<void>,
    shouldInvalidate = true,
  ): void {
    if (shouldInvalidate) invalidate();
    if (userId) void bootstrapNow();
  }

  return {
    status,
    error,
    version,
    lastSyncedAt,
    isBusy,
    buildSave,
    syncNow,
    overwrite,
    loadCloud,
    bootstrap,
    schedule,
    invalidate,
    restore,
    setFailure,
    onUserChanged,
    /** 供单测/调试读取当前代数。 */
    currentGeneration: () => generation,
  };
}

export type CloudSync = ReturnType<typeof createCloudSync>;

/** 便于测试的纯函数导出。 */
export const __test = { cloudMeta, stableStringify };
