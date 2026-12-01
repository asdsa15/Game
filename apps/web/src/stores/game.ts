import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { api, ApiError, type SaveDetail, type SaveEnvelopeV2 } from '../api';
import { useSession } from './session';
import {
  apply,
  cmdAdvanceXun,
  cmdAnswerHeartDemon,
  cmdBreakXian,
  cmdCombatAction,
  cmdCombatPrepare,
  cmdCombatWait,
  cmdCompleteAfterBreak,
  cmdConfirmTribulation,
  cmdContinueAfterBreak,
  cmdCreate,
  cmdCultivate,
  cmdCultivateTo,
  cmdEquipShentong,
  cmdEquipSkill,
  cmdMeditate,
  cmdPrepareBreak,
  cmdQuench,
  cmdStart,
  cmdStartCombat,
  cmdUseTalisman,
  cmdWorldAction,
  createGame,
  importSave,
  isGameState,
  type Command,
  type CreateGameArgs,
  type GameEvent,
  type GameState,
  type HeartDemonChoice,
} from '@wendao/core';
import { getRuntimeContentVersion, runtimeContent as CONTENT } from '@wendao/content';
import { decodeSaveCode, encodeSaveCode } from '../save-code';

export const SAVE_KEY = 'wendao.play.v1';
export const CLOUD_SLOT = 0;
const CLOUD_DEBOUNCE_MS = 800;

export type CloudSyncStatus = 'idle' | 'syncing' | 'success' | 'error' | 'conflict';
export type LocalSaveStatus = 'unsaved' | 'saved' | 'error';

export interface GameCommand {
  name: string;
  args?: unknown;
}

export type CommandName =
  | 'create'
  | 'start'
  | 'advance-xun'
  | 'cultivate'
  | 'cultivate-to'
  | 'meditate'
  | 'break-xian'
  | 'confirm-tribulation'
  | 'answer-heart-demon'
  | 'continue-after-break'
  | 'complete-after-break'
  | 'world-action'
  | 'start-combat'
  | 'combat-action'
  | 'combat-prepare'
  | 'combat-wait'
  | 'use-talisman'
  | 'equip-skill'
  | 'equip-shentong'
  | 'prepare-break'
  | 'quench';

interface SaveEnvelope {
  format: 'wendao-play';
  version: 1;
  state: GameState;
  commands: GameCommand[];
}

function randomSeed(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined') globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readCommands(value: unknown): GameCommand[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is GameCommand =>
          !!item && typeof item.name === 'string' && item.name.length <= 80,
      )
    : [];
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

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export const useGame = defineStore('game', () => {
  const state = shallowRef<GameState | null>(null);
  const commands = ref<GameCommand[]>([]);
  const events = ref<GameEvent[]>([]);
  const prompt = ref<Extract<GameEvent, { type: 'prompt' }> | null>(null);
  const notice = ref('');
  const error = ref('');
  const saving = ref<LocalSaveStatus>('unsaved');
  const cloudStatus = ref<CloudSyncStatus>('idle');
  const cloudError = ref('');
  const cloudVersion = ref<number | null>(null);
  const lastSyncedAt = ref<string | null>(null);
  const phase = computed(() => state.value?.meta.phase ?? 'create');
  const hasGame = computed(() => state.value !== null);
  const session = useSession();

  let cloudTimer: ReturnType<typeof setTimeout> | undefined;
  let cloudRetryTimer: ReturnType<typeof setTimeout> | undefined;
  let cloudRetryRun = -1;
  let cloudRetryAttempts = 0;
  let cloudRunning = false;
  let cloudPending = false;
  let cloudBootstrapping = false;
  let forceVersion: number | null = null;
  let localRevision = 0;
  let generation = 0;

  function saveLocal(): boolean {
    if (!state.value) return false;
    try {
      const envelope: SaveEnvelope = {
        format: 'wendao-play',
        version: 1,
        state: state.value,
        commands: commands.value,
      };
      const store = storage();
      if (!store) throw new Error('本地存储不可用');
      store.setItem(SAVE_KEY, JSON.stringify(envelope));
      saving.value = 'saved';
      localRevision += 1;
      scheduleCloudSync();
      return true;
    } catch {
      saving.value = 'error';
      error.value = '本机纸卷未落墨。重试一次？';
      return false;
    }
  }

  function applyLoaded(next: GameState, history: GameCommand[]): void {
    const cultivate =
      next.domains.cultivate && typeof next.domains.cultivate === 'object'
        ? (next.domains.cultivate as Record<string, unknown>)
        : {};
    const pop = cultivate.breakPop;
    const hasAfterBreak = Array.isArray(cultivate.afterBreak) && cultivate.afterBreak.length > 0;
    if (
      next.meta.phase === 'play' &&
      cultivate.holdEvent === true &&
      !hasAfterBreak &&
      (!pop || typeof pop !== 'object' || Array.isArray(pop))
    ) {
      next = apply(next, cmdContinueAfterBreak, undefined, { content: CONTENT }).state;
      history = [...history, { name: 'continue-after-break' }];
    }
    const pendingStep =
      hasAfterBreak && Array.isArray(cultivate.afterBreak)
        ? String(cultivate.afterBreak[0] ?? '')
        : '';
    const restoredPrompt: Extract<GameEvent, { type: 'prompt' }> | null =
      next.meta.phase === 'play' && cultivate.holdEvent === true
        ? pop && typeof pop === 'object' && !Array.isArray(pop)
          ? {
              type: 'prompt',
              promptId: 'break-result',
              title: String((pop as Record<string, unknown>).title ?? '破境结果'),
              payload: pop,
            }
          : pendingStep
            ? {
                type: 'prompt',
                promptId: `after-break:${pendingStep}`,
                title: '破境后续',
                payload: { step: pendingStep },
              }
            : null
        : null;
    state.value = next;
    commands.value = history;
    events.value = [];
    prompt.value = restoredPrompt;
  }

  function loadLocal(): boolean {
    try {
      const raw = storage()?.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as Partial<SaveEnvelope>;
      if (data.format !== 'wendao-play' || data.version !== 1 || !isGameState(data.state)) {
        error.value = '本地存档格式无效，未覆盖当前进度';
        return false;
      }
      applyLoaded(data.state, readCommands(data.commands));
      notice.value = '已恢复本地进度';
      error.value = '';
      saveLocal();
      return true;
    } catch {
      error.value = '无法读取本地存档';
      return false;
    }
  }

  function reset(): void {
    generation += 1;
    clearTimeout(cloudTimer);
    clearTimeout(cloudRetryTimer);
    cloudRetryRun = -1;
    cloudRetryAttempts = 0;
    cloudPending = false;
    cloudRunning = false;
    cloudBootstrapping = false;
    forceVersion = null;
    cloudVersion.value = null;
    cloudStatus.value = 'idle';
    cloudError.value = '';
    lastSyncedAt.value = null;
    state.value = null;
    commands.value = [];
    events.value = [];
    prompt.value = null;
    notice.value = '';
    error.value = '';
    saving.value = 'unsaved';
    try {
      storage()?.removeItem(SAVE_KEY);
    } catch {
      // 隐私模式下存储不可用，内存重开仍然可用
    }
  }

  async function exportSaveCode(): Promise<string | null> {
    const envelope = buildCloudSave();
    return envelope ? encodeSaveCode(envelope) : null;
  }

  async function importSaveCode(code: string): Promise<boolean> {
    const envelope = await decodeSaveCode(code.trim());
    const restored = importSave(envelope);
    // 文本码是明确的替换动作：先让在途云同步失效，避免旧请求覆盖刚导入的进度。
    generation += 1;
    clearTimeout(cloudTimer);
    cloudPending = false;
    cloudRunning = false;
    cloudBootstrapping = false;
    forceVersion = null;
    cloudVersion.value = null;
    cloudStatus.value = 'idle';
    cloudError.value = '';
    applyLoaded(restored.state, readCommands(envelope.meta?.commands));
    notice.value = '已从存档文本码恢复进度';
    error.value = '';
    saveLocal();
    return true;
  }

  function buildCloudSave(): SaveEnvelopeV2 | null {
    const current = state.value;
    if (!current) return null;
    return {
      format: 'wendao-save',
      version: 2,
      contentVersion: current.meta.contentVersion,
      savedAt: Date.now(),
      seed: current.meta.seed,
      state: current as unknown as Record<string, unknown>,
      meta: cloudMeta(current, commands.value),
    };
  }

  function scheduleCloudSync(): void {
    if (!session.user || !state.value || cloudBootstrapping || cloudStatus.value === 'conflict')
      return;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => {
      void syncNow().catch(setCloudFailure);
    }, CLOUD_DEBOUNCE_MS);
  }

  function setCloudFailure(e: unknown): void {
    cloudStatus.value = e instanceof ApiError && e.status === 409 ? 'conflict' : 'error';
    const details = e instanceof ApiError ? e.details : undefined;
    const currentVersion =
      details && typeof details === 'object' && 'currentVersion' in details
        ? Number(details.currentVersion)
        : NaN;
    if (Number.isInteger(currentVersion) && currentVersion > 0) cloudVersion.value = currentVersion;
    cloudError.value =
      cloudStatus.value === 'conflict'
        ? '云端与本机各执一词。择一而续。'
        : e instanceof ApiError && e.status === 404
          ? '云端尚无此卷，本机进度仍在。'
          : e instanceof ApiError && e.code === 'OFFLINE'
            ? '离线亦可修行。联网后自动合卷。'
            : e instanceof ApiError && e.status === 0
              ? '云路暂断，本机修行不受影响。'
              : e instanceof TypeError
                ? '云路暂断，本机修行不受影响。'
                : '合卷未成，本机进度已保留。';
    cloudPending = false;
    // 限流/服务端宕机属瞬时故障：2 秒后自动补试，每代最多两次；其余失败仍靠手动或下次写档触发。
    if (e instanceof ApiError && (e.status === 429 || e.status >= 500) && cloudRetryAttempts < 2) {
      cloudRetryAttempts += 1;
      cloudRetryRun = generation;
      clearTimeout(cloudRetryTimer);
      cloudRetryTimer = setTimeout(() => {
        if (cloudRetryRun !== generation) return;
        if (!session.user || !state.value || cloudBootstrapping) return;
        if (cloudStatus.value !== 'error') return;
        void syncNow().catch(setCloudFailure);
      }, 2000);
    }
  }

  async function syncNow(overwrite = false): Promise<boolean> {
    if (!session.user || !state.value || cloudBootstrapping) return false;
    if (cloudStatus.value === 'conflict' && !overwrite) return false;
    clearTimeout(cloudTimer);
    if (overwrite) forceVersion = cloudVersion.value;
    cloudPending = true;
    if (cloudRunning) return false;
    cloudRunning = true;
    const run = generation;
    cloudStatus.value = 'syncing';
    cloudError.value = '';
    try {
      while (cloudPending && run === generation && session.user && state.value) {
        cloudPending = false;
        const revision = localRevision;
        const save = buildCloudSave();
        if (!save) break;
        const expected = forceVersion ?? cloudVersion.value;
        forceVersion = null;
        if (expected === null) {
          let remote: SaveDetail | null = null;
          try {
            remote = await api.getSave(CLOUD_SLOT);
          } catch (e) {
            if (run !== generation || !session.user) return false;
            if (!(e instanceof ApiError && e.status === 404)) {
              setCloudFailure(e);
              return false;
            }
          }
          if (run !== generation || !session.user) return false;
          if (remote) {
            cloudVersion.value = remote.version;
          }
        }
        try {
          const result = await api.putSave(CLOUD_SLOT, save, cloudVersion.value ?? undefined);
          if (run !== generation || !session.user) return false;
          cloudVersion.value = result.version;
          lastSyncedAt.value = result.updatedAt;
          cloudStatus.value = 'success';
          cloudRetryAttempts = 0;
          cloudRetryRun = -1;
          clearTimeout(cloudRetryTimer);
          if (revision !== localRevision) cloudPending = true;
        } catch (e) {
          if (run !== generation || !session.user) return false;
          setCloudFailure(e);
          break;
        }
      }
      return cloudStatus.value === 'success';
    } finally {
      if (run === generation) cloudRunning = false;
      if (run !== generation && cloudPending && session.user && !cloudBootstrapping) {
        void syncNow().catch(setCloudFailure);
      }
    }
  }

  /** 明确的用户覆盖动作；仍带 If-Match，若云端又变化会再次报告 409。 */
  function overwriteCloud(): Promise<boolean> {
    return syncNow(true);
  }

  function restoreCloudSave(detail: SaveDetail): boolean {
    if (!isGameState(detail.state)) {
      cloudStatus.value = 'error';
      cloudError.value = '合卷未成，本机进度已保留。';
      return false;
    }
    cloudVersion.value = detail.version;
    applyLoaded(detail.state, readCommands(detail.meta.commands));
    saveLocal();
    lastSyncedAt.value = detail.updatedAt;
    cloudStatus.value = 'success';
    cloudError.value = '';
    notice.value = '已读取云端槽 0';
    return true;
  }

  /** 玩家明确选择“从云端继续”时才替换本地状态。 */
  async function loadCloud(): Promise<boolean> {
    if (!session.user) return false;
    const run = generation;
    const revision = localRevision;
    cloudBootstrapping = true;
    cloudStatus.value = 'syncing';
    cloudError.value = '';
    try {
      const detail = await api.getSave(CLOUD_SLOT);
      if (run !== generation || !session.user) return false;
      if (revision !== localRevision) {
        cloudVersion.value = detail.version;
        cloudStatus.value = 'conflict';
        cloudError.value = '云端与本机各执一词。择一而续。';
        return false;
      }
      return restoreCloudSave(detail);
    } catch (e) {
      if (run !== generation || !session.user) return false;
      setCloudFailure(e);
      return false;
    } finally {
      if (run === generation) cloudBootstrapping = false;
    }
  }

  async function bootstrapCloud(): Promise<void> {
    const run = generation;
    cloudBootstrapping = true;
    clearTimeout(cloudTimer);
    cloudPending = false;
    try {
      if (!state.value) loadLocal();
      cloudStatus.value = 'syncing';
      cloudError.value = '';
      let remote: SaveDetail;
      try {
        remote = await api.getSave(CLOUD_SLOT);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
        if (run !== generation || !session.user) return;
        cloudVersion.value = null;
        if (!state.value) {
          cloudStatus.value = 'idle';
          return;
        }
        cloudBootstrapping = false;
        await syncNow();
        return;
      }
      if (run !== generation || !session.user) return;
      if (!isGameState(remote.state)) {
        cloudStatus.value = 'error';
        cloudError.value = '合卷未成，本机进度已保留。';
        return;
      }
      cloudVersion.value = remote.version;
      if (!state.value) {
        restoreCloudSave(remote);
        return;
      }
      if (stableJson(state.value) === stableJson(remote.state)) {
        lastSyncedAt.value = remote.updatedAt;
        cloudStatus.value = 'success';
        return;
      }
      cloudStatus.value = 'conflict';
      cloudError.value = '云端与本机各执一词。择一而续。';
    } catch (e) {
      if (run === generation && session.user) setCloudFailure(e);
    } finally {
      if (run === generation) cloudBootstrapping = false;
    }
  }

  watch(
    () => session.user?.id ?? null,
    (userId, previousUserId) => {
      if (previousUserId && previousUserId !== userId) reset();
      generation += 1;
      clearTimeout(cloudTimer);
      cloudPending = false;
      forceVersion = null;
      cloudVersion.value = null;
      lastSyncedAt.value = null;
      cloudError.value = '';
      cloudStatus.value = 'idle';
      if (userId) void bootstrapCloud();
    },
    { immediate: true },
  );

  function consumeEvents(next: GameEvent[]): void {
    events.value = [...next, ...events.value].slice(0, 500);
    for (const event of next) {
      if (event.type === 'notice') notice.value = event.text;
      if (event.type === 'prompt') prompt.value = event;
    }
  }

  function track(
    event: 'start' | 'ending' | 'funnel',
    step: 'create' | 'start' | 'break' | 'combat' | 'ruin' | 'over',
  ): void {
    if (session.user) void api.trackEvent(event, step).catch(() => undefined);
  }

  function dispatch<A>(name: CommandName, args?: A): boolean {
    if (!state.value) {
      error.value = '请先创角';
      return false;
    }
    error.value = '';
    notice.value = '';
    let command: Command<A>;
    switch (name) {
      case 'create':
        command = cmdCreate as unknown as Command<A>;
        break;
      case 'start':
        command = cmdStart as unknown as Command<A>;
        break;
      case 'advance-xun':
        command = cmdAdvanceXun as unknown as Command<A>;
        break;
      case 'cultivate':
        command = cmdCultivate as unknown as Command<A>;
        break;
      case 'cultivate-to':
        command = cmdCultivateTo as unknown as Command<A>;
        break;
      case 'meditate':
        command = cmdMeditate as unknown as Command<A>;
        break;
      case 'break-xian':
        command = cmdBreakXian as unknown as Command<A>;
        break;
      case 'confirm-tribulation':
        command = cmdConfirmTribulation as unknown as Command<A>;
        break;
      case 'answer-heart-demon':
        command = cmdAnswerHeartDemon as unknown as Command<A>;
        break;
      case 'continue-after-break':
        command = cmdContinueAfterBreak as unknown as Command<A>;
        break;
      case 'complete-after-break':
        command = cmdCompleteAfterBreak as unknown as Command<A>;
        break;
      case 'world-action':
        command = cmdWorldAction as unknown as Command<A>;
        break;
      case 'start-combat':
        command = cmdStartCombat as unknown as Command<A>;
        break;
      case 'combat-action':
        command = cmdCombatAction as unknown as Command<A>;
        break;
      case 'combat-prepare':
        command = cmdCombatPrepare as unknown as Command<A>;
        break;
      case 'combat-wait':
        command = cmdCombatWait as unknown as Command<A>;
        break;
      case 'use-talisman':
        command = cmdUseTalisman as unknown as Command<A>;
        break;
      case 'equip-skill':
        command = cmdEquipSkill as unknown as Command<A>;
        break;
      case 'equip-shentong':
        command = cmdEquipShentong as unknown as Command<A>;
        break;
      case 'prepare-break':
        command = cmdPrepareBreak as unknown as Command<A>;
        break;
      case 'quench':
        command = cmdQuench as unknown as Command<A>;
        break;
      default:
        error.value = `未知命令：${String(name)}`;
        return false;
    }
    try {
      const result = apply(state.value, command, args, { content: CONTENT });
      state.value = result.state;
      if (name === 'continue-after-break' || name === 'complete-after-break') prompt.value = null;
      consumeEvents(result.events);
      commands.value.push(args === undefined ? { name } : { name, args });
      if (name === 'create') track('funnel', 'create');
      if (name === 'start') {
        track('start', 'start');
        track('funnel', 'start');
      }
      if (name === 'break-xian') track('funnel', 'break');
      if (name === 'start-combat') track('funnel', 'combat');
      if (name === 'world-action' && (args as { name?: string } | undefined)?.name === 'do_ruingo')
        track('funnel', 'ruin');
      if (result.state.meta.phase === 'over') track('ending', 'over');
      saveLocal();
      return true;
    } catch (e) {
      error.value = e instanceof Error ? e.message : '命令执行失败';
      return false;
    }
  }

  function create(args: CreateGameArgs = {}): boolean {
    if (state.value) reset();
    state.value = createGame({ seed: randomSeed(), contentVersion: getRuntimeContentVersion() });
    if (!dispatch('create', args)) return false;
    return dispatch('start');
  }

  function closePrompt(): void {
    prompt.value = null;
  }

  function answerHeartDemon(choice: HeartDemonChoice): void {
    dispatch('answer-heart-demon', { choice });
  }

  return {
    state,
    commands,
    events,
    prompt,
    notice,
    error,
    saving,
    cloudStatus,
    cloudError,
    cloudVersion,
    lastSyncedAt,
    phase,
    hasGame,
    create,
    start: () => dispatch('start'),
    dispatch,
    reset,
    loadLocal,
    saveLocal,
    exportSaveCode,
    importSaveCode,
    syncNow,
    overwriteCloud,
    loadCloud,
    closePrompt,
    answerHeartDemon,
  };
});
