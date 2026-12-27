<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useGame } from '../../stores/game';
import { useSession } from '../../stores/session';
import { stageNextLife } from '../../life-lineage';
import SaveCodePanel from '../SaveCodePanel.vue';

const game = useGame();
const session = useSession();

const copiedRaw = ref(false);
const isTabConflict = computed(() => game.saving === 'error' && game.error.includes('另一窗口'));
const saveLabel = computed(() => {
  if (game.saving === 'saved') {
    return game.historyComplete
      ? '已自动保存到本机'
      : '已自动保存到本机（超 5,000 步后仅本地续玩，重放记录已截断）';
  }
  if (game.saving === 'error') return game.error || '本机纸卷未落墨。重试一次？';
  return '尚未保存到本机';
});

async function copyCorruptedRaw(): Promise<void> {
  if (!game.corruptedSaveRaw || !navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(game.corruptedSaveRaw);
    copiedRaw.value = true;
    setTimeout(() => {
      copiedRaw.value = false;
    }, 1800);
  } catch {
    copiedRaw.value = false;
  }
}

function reloadLatestLocal(): void {
  if (!window.confirm('载入另一窗口的最新本机存档？\n当前窗口未保存的几步将被替换。')) return;
  game.loadLocal();
}
const cloudLabel = computed(() => {
  if (game.cloudStatus === 'syncing') return '正在合卷…';
  if (game.cloudStatus === 'success') return '两卷既合，进度已安。';
  if (game.cloudStatus === 'conflict') return '云端与本机各执一词。择一而续。';
  if (game.cloudStatus === 'error') return '合卷未成，本机进度已保留。';
  return '云同步';
});
const cloudTime = computed(() =>
  game.lastSyncedAt
    ? new Date(game.lastSyncedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '',
);
const cloudDetail = computed(
  () => game.cloudError || (cloudTime.value ? `云端槽 0 · ${cloudTime.value}` : '云端槽 0 待同步'),
);

async function syncCloud(): Promise<void> {
  if (game.cloudStatus === 'conflict') {
    if (window.confirm('覆盖云端？\n云端已有另一卷进度。覆盖后，本机存档将取代云端。'))
      await game.overwriteCloud();
    return;
  }
  await game.syncNow();
}
async function continueCloud(): Promise<void> {
  if (window.confirm('读取云端？\n读取云端槽 0 会替换本机当前进度。确定舍此取彼吗？'))
    await game.loadCloud();
}
/** P5 收尾：危险操作「重开」终态入口（规格书 §5.2），语义对齐原 PlayView restart()。 */
function restart(): void {
  if (!window.confirm('重开此世？\n此世修行将从头开始，前缘会留在主页。确定重开吗？')) return;
  // 「重开此世」不是进入下一世：沿当前世次重开；旧档缺世次时下局仍留空。
  stageNextLife(game.state, 'same');
  game.reset();
}
</script>

<template>
  <section class="save-panel" aria-label="存档与备份">
    <div class="save-row">
      <div class="save-row__copy">
        <h3>本机</h3>
        <p class="note" :class="{ err: game.saving === 'error' }">{{ saveLabel }}</p>
      </div>
      <div class="save-row__actions">
        <button v-if="isTabConflict" class="btn ghost sm" type="button" @click="reloadLatestLocal">
          载入最新进度
        </button>
        <button
          class="btn ghost sm"
          :class="{ danger: game.saving === 'error' }"
          type="button"
          @click="game.saveLocal"
        >
          {{ game.saving === 'error' ? '重试落墨' : '立即存档' }}
        </button>
      </div>
    </div>

    <div v-if="game.corruptedSaveRaw !== null" class="save-row save-row--danger">
      <div class="save-row__copy">
        <h3>本机原档异常</h3>
        <p class="note err">
          {{
            game.hasBackupSave
              ? '检测到本机主档损坏，原档已保留；可一键从上次备份恢复。'
              : '检测到本机主档格式异常，原档已保留；可复制原文或改用文本码恢复。'
          }}
        </p>
      </div>
      <div class="save-row__actions">
        <button
          v-if="game.hasBackupSave"
          class="btn primary sm"
          type="button"
          @click="game.restoreBackup"
        >
          从上次备份恢复
        </button>
        <button
          v-if="game.corruptedSaveRaw"
          class="btn ghost sm"
          type="button"
          @click="copyCorruptedRaw"
        >
          {{ copiedRaw ? '已复制原文' : '复制损坏原文' }}
        </button>
      </div>
    </div>

    <div v-if="session.user && session.localOnly" class="save-row">
      <div class="save-row__copy">
        <h3>本机道籍（离线）</h3>
        <p class="note">
          当前账号进度独立存放于本机槽位；离线模式不触发云同步，可用下方文本码跨设备迁移。
        </p>
      </div>
    </div>

    <div v-else-if="session.user" class="save-row">
      <div class="save-row__copy">
        <h3>云端</h3>
        <p
          class="note"
          :class="{ err: game.cloudStatus === 'error' || game.cloudStatus === 'conflict' }"
        >
          {{ cloudDetail }}
        </p>
      </div>
      <div class="save-row__actions">
        <button
          class="btn ghost sm"
          :disabled="game.cloudStatus === 'syncing'"
          type="button"
          @click="syncCloud"
        >
          {{ cloudLabel }}
        </button>
        <button
          v-if="game.cloudStatus === 'conflict'"
          class="btn ghost sm"
          type="button"
          @click="continueCloud"
        >
          读取云端
        </button>
        <RouterLink class="btn ghost sm" to="/home" data-testid="save-cloud">云存档四槽</RouterLink>
      </div>
    </div>

    <div v-else class="save-row">
      <div class="save-row__copy">
        <h3>云端</h3>
        <p class="note">立册后可开云端四槽，带版本冲突检测。</p>
      </div>
      <RouterLink class="btn ghost sm" to="/login">登录 / 立册</RouterLink>
    </div>

    <SaveCodePanel />

    <div class="save-row save-row--danger">
      <div class="save-row__copy">
        <h3>重开</h3>
        <p class="note">此世修行将从头开始，前缘会留在主页。不可撤销。</p>
      </div>
      <button class="btn ghost sm danger" type="button" data-testid="save-restart" @click="restart">
        重开此世
      </button>
    </div>
  </section>
</template>

<style scoped>
.save-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.save-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.save-row__copy {
  min-width: 0;
}
.save-row h3 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 1px;
}
.save-row .note {
  margin: 2px 0 0;
}
.save-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
/* P5 收尾：危险操作独立行，朱砂描边提示不可逆（规格书 §4.1/§5.2）。 */
.save-row--danger {
  border-color: color-mix(in srgb, var(--cinnabar) 38%, var(--edge-faint));
}
.save-row--danger h3 {
  color: var(--cinnabar);
}
</style>
