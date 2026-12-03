import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { api, type SaveDetail, type SaveEnvelopeV2 } from '../api';
import { useSession } from './session';
import {
  apply,
  cmdContinueAfterBreak,
  commandOf,
  createGame,
  importSave,
  isGameState,
  type ClientCommandName,
  type Command,
  type CreateGameArgs,
  type GameEvent,
  type GameState,
  type HeartDemonChoice,
} from '@wendao/core';
import { getRuntimeContentVersion, runtimeContent as CONTENT } from '@wendao/content';
import { decodeSaveCode, encodeSaveCode } from '../save-code';
import {
  SAVE_KEY,
  clearEnvelope,
  readCommands,
  readEnvelope,
  writeEnvelope,
  type GameCommand,
  type LocalSaveStatus,
} from './local-save';
import { CLOUD_SLOT, createCloudSync } from './cloud-sync';

export { CLOUD_SLOT, SAVE_KEY };
export type { CloudSyncStatus } from './cloud-sync';
export type { GameCommand, LocalSaveStatus } from './local-save';

/** 客户端可派发的命令名由内核注册表派生（`commands/registry.ts`），此处不再手抄。 */
export type CommandName = ClientCommandName;

function randomSeed(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined') globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 对局 store：状态持有、命令调度、事件消费与三个模块的聚合入口。
 *
 * 架构优化方向二把两类"能单独验证的职责"拆了出去：
 * - 本地存档信封 → `./local-save.ts`（信封格式、损坏与缺失的区分）
 * - 云同步（generation 守卫、补试、409）→ `./cloud-sync.ts`
 *
 * 对外 API 与拆分前完全一致，视图层无需改动。
 */
export const useGame = defineStore('game', () => {
  const state = shallowRef<GameState | null>(null);
  const commands = ref<GameCommand[]>([]);
  const events = ref<GameEvent[]>([]);
  const prompt = ref<Extract<GameEvent, { type: 'prompt' }> | null>(null);
  const notice = ref('');
  const error = ref('');
  const saving = ref<LocalSaveStatus>('unsaved');
  /** 装载帧计数：每次 applyLoaded/reset 递增；动效层据此重置本命基线。 */
  const motionEpoch = ref(0);
  const phase = computed(() => state.value?.meta.phase ?? 'create');
  const hasGame = computed(() => state.value !== null);
  const session = useSession();

  /** 本地写盘次数；云同步据此识别"上传途中又改过档"。 */
  let localRevision = 0;

  const cloud = createCloudSync({
    getState: () => state.value,
    getCommands: () => commands.value,
    hasUser: () => !!session.user,
    onRestore: (detail) => restoreCloudSave(detail),
    getLocalRevision: () => localRevision,
  });

  function saveLocal(): boolean {
    if (!state.value) return false;
    try {
      writeEnvelope(state.value, commands.value);
      saving.value = 'saved';
      localRevision += 1;
      cloud.schedule();
      return true;
    } catch {
      saving.value = 'error';
      error.value = '本机纸卷未落墨。重试一次？';
      return false;
    }
  }

  function applyLoaded(next: GameState, history: GameCommand[]): void {
    // 装载帧标记：动效层据此重置本命基线，避免读档突变被当成"锻造"误播。
    motionEpoch.value += 1;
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
    const result = readEnvelope();
    if (result.kind === 'empty') return false;
    if (result.kind === 'invalid') {
      error.value = '本地存档格式无效，未覆盖当前进度';
      return false;
    }
    applyLoaded(result.state, result.commands);
    notice.value = '已恢复本地进度';
    error.value = '';
    saveLocal();
    return true;
  }

  function reset(): void {
    cloud.invalidate();
    motionEpoch.value += 1;
    state.value = null;
    commands.value = [];
    events.value = [];
    prompt.value = null;
    notice.value = '';
    error.value = '';
    saving.value = 'unsaved';
    localRevision = 0;
    clearEnvelope();
  }

  /** 文本码导出复用云信封（v2），与云槽走同一份序列化，避免两种格式漂移。 */
  function buildCloudSave(): SaveEnvelopeV2 | null {
    return cloud.buildSave();
  }

  async function exportSaveCode(): Promise<string | null> {
    const envelope = buildCloudSave();
    return envelope ? encodeSaveCode(envelope) : null;
  }

  async function importSaveCode(code: string): Promise<boolean> {
    const envelope = await decodeSaveCode(code.trim());
    const restored = importSave(envelope);
    // 文本码是明确的替换动作：先让在途云同步失效，避免旧请求覆盖刚导入的进度。
    cloud.invalidate();
    applyLoaded(restored.state, readCommands(envelope.meta?.commands));
    notice.value = '已从存档文本码恢复进度';
    error.value = '';
    saveLocal();
    return true;
  }

  function restoreCloudSave(detail: SaveDetail): boolean {
    if (!isGameState(detail.state)) {
      error.value = '合卷未成，本机进度已保留。';
      return false;
    }
    applyLoaded(detail.state, readCommands(detail.meta.commands));
    saveLocal();
    notice.value = '已读取云端槽 0';
    return true;
  }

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
    const command = commandOf(name) as Command<A> | null;
    if (!command) {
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

  watch(
    () => session.user?.id ?? null,
    (userId, previousUserId) => {
      // reset() 内部已 invalidate；切换用户时不要重复作废，否则代数连跳两代，
      // bootstrap 捕获的 run 立刻过期，冷启永远恢复不出来。
      const switchedUser = !!previousUserId && previousUserId !== userId;
      if (switchedUser) reset();
      cloud.onUserChanged(userId, () => cloud.bootstrap(loadLocal), !switchedUser);
    },
    { immediate: true },
  );

  return {
    state,
    commands,
    events,
    prompt,
    notice,
    error,
    saving,
    cloudStatus: cloud.status,
    cloudError: cloud.error,
    cloudVersion: cloud.version,
    lastSyncedAt: cloud.lastSyncedAt,
    phase,
    hasGame,
    motionEpoch,
    create,
    start: () => dispatch('start'),
    dispatch,
    reset,
    loadLocal,
    saveLocal,
    exportSaveCode,
    importSaveCode,
    syncNow: cloud.syncNow,
    overwriteCloud: cloud.overwrite,
    loadCloud: cloud.loadCloud,
    closePrompt,
    answerHeartDemon,
  };
});
