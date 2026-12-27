import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import type { SaveDetail } from '../api';
import { useSession } from './session';
import * as core from '@wendao/core';
import type {
  ClientCommandName,
  Command,
  CreateGameArgs,
  CreationPool,
  GameEvent,
  GameState,
  HeartDemonChoice,
} from '@wendao/core';
import { getRuntimeContentVersion, runtimeContent as CONTENT } from '@wendao/content';
import { decodeSaveCode, encodeSaveCode } from '../save-code';
import * as localSave from './local-save';
import type { GameCommand, LocalSaveStatus } from './local-save';
import { CLOUD_SLOT, createCloudSync } from './cloud-sync';
import { loadGameState } from './load-state';
import { randomSeed, trackGameCommand } from './game-telemetry';
import { takeStagedLife } from '../life-lineage';

export { CLOUD_SLOT };
export { SAVE_KEY } from './local-save';
export type { CloudSyncStatus } from './cloud-sync';
export type { GameCommand, LocalSaveStatus } from './local-save';
export type CommandName = ClientCommandName;

export const useGame = defineStore('game', () => {
  const state = shallowRef<GameState | null>(null);
  const commands = ref<GameCommand[]>([]);
  const events = ref<GameEvent[]>([]);
  const prompt = ref<Extract<GameEvent, { type: 'prompt' }> | null>(null);
  const creationDraft = ref<CreationPool | null>(null);
  const notice = ref('');
  const error = ref('');
  const saving = ref<LocalSaveStatus>('unsaved');
  const historyTruncated = ref(false);
  const corruptedSaveRaw = ref<string | null>(null);
  const hasBackupSave = ref(false);
  const motionEpoch = ref(0);
  const phase = computed(() => state.value?.meta.phase ?? 'create');
  const hasGame = computed(() => state.value !== null);
  const historyComplete = computed(() =>
    localSave.isCommandHistoryComplete(commands.value, historyTruncated.value),
  );
  const session = useSession();
  const currentUserId = (): string | null => session.user?.id ?? null;
  let localRevision = 0;
  let diskRev: number | null = null;

  const cloud = createCloudSync({
    getState: () => state.value,
    getCommands: () => commands.value,
    hasUser: () => !!session.user && !session.localOnly,
    onRestore: (detail) => restoreCloudSave(detail),
    getLocalRevision: () => localRevision,
  });

  function persistLocal(force = false): boolean {
    if (!state.value) return false;
    // 创角草稿避让损坏的原档（口径见 local-save.canPersistCreationDraft）。
    const draft = state.value.meta.phase === 'create' && !state.value.meta.started;
    if (draft && !force && !localSave.canPersistCreationDraft(currentUserId())) return false;
    try {
      diskRev = localSave.writeEnvelope(state.value, commands.value, {
        userId: currentUserId(),
        expectedRev: force ? null : diskRev,
        historyTruncated: historyTruncated.value,
      });
      saving.value = 'saved';
      corruptedSaveRaw.value = null;
      localRevision += 1;
      cloud.schedule();
      return true;
    } catch (e) {
      saving.value = 'error';
      error.value =
        e instanceof localSave.SaveConflictError ? e.message : '本机纸卷未落墨。重试一次？';
      return false;
    }
  }

  function applyLoaded(next: GameState, history: GameCommand[]): boolean {
    try {
      const loaded = loadGameState(next, history, CONTENT);
      motionEpoch.value += 1;
      state.value = loaded.state;
      commands.value = loaded.commands;
      events.value = [];
      prompt.value = loaded.prompt;
      return true;
    } catch {
      error.value = '存档迁移失败，未覆盖当前进度';
      return false;
    }
  }

  function finishLoad(
    next: GameState,
    history: GameCommand[],
    msg: string,
    force: boolean,
    rev: number | null = null,
    truncated = history.length > localSave.MAX_COMMAND_HISTORY,
    strict = false,
  ): boolean {
    if (!applyLoaded(next, history)) return false;
    diskRev = force ? null : rev;
    historyTruncated.value = truncated;
    corruptedSaveRaw.value = null;
    hasBackupSave.value = false;
    error.value = '';
    const saved = persistLocal(force);
    notice.value = saved ? msg : '已临时载入文本码，但本机保存失败，请重试或导出备份';
    return strict ? saved : true;
  }

  function loadLocal(): boolean {
    const res = localSave.readEnvelope(currentUserId());
    if (res.kind === 'empty') {
      corruptedSaveRaw.value = null;
      hasBackupSave.value = false;
      return false;
    }
    if (res.kind === 'invalid') {
      corruptedSaveRaw.value = res.raw;
      hasBackupSave.value = res.hasBackup;
      error.value = res.hasBackup
        ? '本地存档已损坏，原档已保留；可尝试从上次备份恢复'
        : '本地存档格式无效，未覆盖原档';
      return false;
    }
    const { state: s, commands: c, rev, historyTruncated: t } = res;
    return finishLoad(s, c, '已恢复本地进度', false, rev, t);
  }

  function restoreBackup(): boolean {
    const res = localSave.readBackupEnvelope(currentUserId());
    if (res.kind !== 'ok') return false;
    return finishLoad(
      res.state,
      res.commands,
      '已从上次可用备份恢复进度',
      true,
      null,
      res.historyTruncated,
    );
  }

  function clearRuntime(clearDisk = false): void {
    cloud.invalidate();
    motionEpoch.value += 1;
    state.value = null;
    commands.value = [];
    events.value = [];
    prompt.value = null;
    notice.value = '';
    error.value = '';
    saving.value = 'unsaved';
    historyTruncated.value = false;
    localRevision = 0;
    diskRev = null;
    if (clearDisk) {
      corruptedSaveRaw.value = null;
      hasBackupSave.value = false;
      localSave.clearEnvelope(currentUserId());
    }
  }

  async function exportSaveCode(): Promise<string | null> {
    const envelope = cloud.buildSave();
    return envelope ? encodeSaveCode(envelope) : null;
  }

  async function importSaveCode(code: string): Promise<boolean> {
    const envelope = await decodeSaveCode(code.trim());
    const restored = core.importSave(envelope);
    cloud.invalidate();
    const cmds = localSave.readCommands(envelope.meta?.commands);
    return finishLoad(restored.state, cmds, '已从存档文本码恢复进度', true, null, undefined, true);
  }

  function restoreCloudSave(detail: SaveDetail): boolean {
    if (!core.isGameState(detail.state)) {
      error.value = '合卷未成，本机进度已保留。';
      return false;
    }
    const cmds = localSave.readCommands(detail.meta.commands);
    return finishLoad(detail.state, cmds, '已读取云端槽 0', true);
  }

  function consumeEvents(next: GameEvent[]): void {
    events.value = [...next, ...events.value].slice(0, 500);
    for (const event of next) {
      if (event.type === 'notice') notice.value = event.text;
      if (event.type === 'signal' && event.signal === 'after-break') prompt.value = null;
      if (event.type === 'prompt') prompt.value = event;
    }
  }

  function dispatch<A>(name: CommandName, args?: A): boolean {
    if (!state.value) {
      error.value = '请先创角';
      return false;
    }
    error.value = '';
    notice.value = '';
    const entry: GameCommand = args === undefined ? { name } : { name, args };
    const command = core.commandOf(name) as Command<A> | null;
    if (!command) {
      error.value = `未知命令：${String(name)}`;
      return false;
    }
    try {
      const result = core.apply(state.value, command, args, { content: CONTENT });
      state.value = result.state;
      if (name === 'continue-after-break' || name === 'complete-after-break') prompt.value = null;
      consumeEvents(result.events);
      if (!historyTruncated.value && commands.value.length < localSave.MAX_COMMAND_HISTORY) {
        commands.value.push(entry);
      } else {
        historyTruncated.value = true;
      }
      trackGameCommand(!!session.user, name, args, result.state.meta.phase);
      persistLocal();
      return true;
    } catch (e) {
      error.value = e instanceof Error ? e.message : '命令执行失败';
      return false;
    }
  }

  function prepareCreate(clearDisk: boolean): void {
    if (state.value && (state.value.meta.phase !== 'create' || state.value.meta.started))
      clearRuntime(clearDisk);
    if (!state.value) {
      // 只有结局卡/存档页明确进入下一世时才留下标记；普通新开没有标记 → 第 1 世。
      const staged = takeStagedLife();
      state.value = core.createGame({
        seed: randomSeed(),
        contentVersion: getRuntimeContentVersion(),
        ...(staged.staged ? { lifeCount: staged.lifeCount } : {}),
      });
    }
  }

  function create(args: CreateGameArgs = {}): boolean {
    prepareCreate(true);
    if (!dispatch('create', args)) return false;
    creationDraft.value = null;
    diskRev = null;
    return dispatch('start');
  }

  function previewCreation(reroll = false): boolean {
    prepareCreate(false);
    if (!dispatch('create', { mode: 'random', preview: true, reroll }) || !state.value)
      return false;
    creationDraft.value = core.creationPool(state.value, CONTENT);
    return true;
  }

  watch(
    () => session.user?.id ?? null,
    (userId, previousUserId) => {
      const switchedUser = !!previousUserId && previousUserId !== userId;
      if (switchedUser) clearRuntime();
      const cloudUid = session.localOnly ? null : userId;
      cloud.onUserChanged(cloudUid, () => cloud.bootstrap(loadLocal), !switchedUser);
      if (session.localOnly && !state.value) loadLocal();
    },
    { immediate: true },
  );

  return {
    state,
    commands,
    events,
    prompt,
    creationDraft,
    notice,
    error,
    saving,
    corruptedSaveRaw,
    hasBackupSave,
    restoreBackup,
    cloudStatus: cloud.status,
    cloudError: cloud.error,
    cloudVersion: cloud.version,
    lastSyncedAt: cloud.lastSyncedAt,
    phase,
    hasGame,
    historyComplete,
    motionEpoch,
    create,
    previewCreation,
    start: () => dispatch('start'),
    dispatch,
    reset: () => clearRuntime(true),
    loadLocal,
    saveLocal: () => persistLocal(false),
    exportSaveCode,
    importSaveCode,
    syncNow: cloud.syncNow,
    overwriteCloud: cloud.overwrite,
    loadCloud: cloud.loadCloud,
    closePrompt: () => {
      prompt.value = null;
    },
    answerHeartDemon: (choice: HeartDemonChoice) => dispatch('answer-heart-demon', { choice }),
  };
});
