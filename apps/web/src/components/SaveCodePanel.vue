<script setup lang="ts">
import { ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { importSave, shadowDraftOf, toLegacyView } from '@wendao/core';
import { decodeSaveCode } from '../save-code';
import { useGame } from '../stores/game';
import { btnLabel, microText } from '../copy';

const emit = defineEmits<{ imported: [] }>();
const game = useGame();
const code = ref('');
const busy = ref(false);
const message = ref('');
const error = ref('');

async function exportCode(): Promise<void> {
  clear();
  busy.value = true;
  try {
    const exported = await game.exportSaveCode();
    if (!exported) throw new Error('当前没有可导出的进度');
    code.value = exported;
    message.value = '存档文本码已生成，请复制并妥善保管。';
  } catch (e) {
    error.value = e instanceof Error ? e.message : '存档文本码生成失败';
  } finally {
    busy.value = false;
  }
}

async function copyCode(): Promise<void> {
  if (!code.value) return;
  clear();
  try {
    await navigator.clipboard.writeText(code.value);
    message.value = '已复制到剪贴板。';
  } catch {
    error.value = '浏览器未允许复制，请手动全选文本码复制。';
  }
}

async function importCode(): Promise<void> {
  clear();
  if (!code.value.trim()) {
    error.value = '请粘贴 WDS2 存档文本码。';
    return;
  }
  if (game.hasGame && !window.confirm('导入此卷？\n导入将替换当前本机进度。建议先导出文本码留底。'))
    return;
  busy.value = true;
  try {
    await game.importSaveCode(code.value);
    message.value = '导入成功，可以继续游戏。';
    emit('imported');
  } catch (e) {
    error.value =
      e instanceof Error && /版本|version/i.test(e.message)
        ? '此卷出自另一版道籍，暂不能读取。'
        : microText('micro.import_bad') || '此码残缺或已被改动，未能展开。';
  } finally {
    busy.value = false;
  }
}

function clear(): void {
  message.value = '';
  error.value = '';
}

/** 从前世 WDS2 存档码提取姓名/境界/战力，录为本世的前世留影。 */
async function recordShadow(): Promise<void> {
  clear();
  if (!code.value.trim()) {
    error.value = '请先粘贴或导出一份 WDS2 存档文本码。';
    return;
  }
  if (game.phase !== 'play') {
    error.value = '须在游戏中才能录下前世留影。';
    return;
  }
  busy.value = true;
  try {
    const envelope = await decodeSaveCode(code.value);
    const { state } = importSave(envelope, { now: 0 });
    const draft = shadowDraftOf(toLegacyView(state) as Record<string, unknown>, CONTENT);
    const ok = game.dispatch('world-action', {
      name: 'do_shadow',
      args: ['record', draft.name, draft.realmName, draft.power],
    });
    if (!ok) throw new Error(game.error || '留影录入失败');
    message.value = `已录下 ${draft.name} 的前世留影，可往人物页切磋。`;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '留影录入失败';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="save-code" aria-labelledby="save-code-title">
    <header>
      <div>
        <h3 id="save-code-title">签名备份码</h3>
        <p>WDS2 文本码可跨设备复制，不依赖本地存储；签名用于发现意外篡改，不提供防伪造保证。</p>
      </div>
      <span class="save-code__limit">上限 12 MB</span>
    </header>
    <textarea
      v-model="code"
      data-testid="save-code"
      aria-label="WDS2 存档文本码"
      placeholder="点击导出生成，或在此粘贴存档文本码"
      rows="3"
      spellcheck="false"
    ></textarea>
    <div class="save-code__actions">
      <button
        class="btn"
        type="button"
        :disabled="busy || !game.hasGame"
        data-testid="save-export"
        @click="exportCode"
      >
        {{ btnLabel('btn.export_code', '导出文本码') }}
      </button>
      <button class="btn ghost" type="button" :disabled="busy || !code" @click="copyCode">
        复制
      </button>
      <button
        class="btn ghost"
        type="button"
        :disabled="busy"
        data-testid="save-import"
        @click="importCode"
      >
        导入文本码
      </button>
      <button
        v-if="game.phase === 'play'"
        class="btn ghost"
        type="button"
        :disabled="busy || !code"
        data-testid="save-shadow"
        @click="recordShadow"
      >
        录为前世留影
      </button>
    </div>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <p v-else-if="message" class="ok" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.save-code {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 14px 0;
  padding: 14px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.save-code header,
.save-code__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.save-code header {
  justify-content: space-between;
}
.save-code h3 {
  margin: 0;
  font-family: var(--font-title);
}
.save-code p {
  margin: 3px 0 0;
  color: var(--ink-muted);
  font-size: 12px;
}
.save-code__limit {
  color: var(--gold-dim);
  font-size: 12px;
}
.save-code textarea {
  width: 100%;
  resize: vertical;
  box-sizing: border-box;
  padding: 9px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-raised);
  color: inherit;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
}
.save-code__actions .btn {
  padding: 7px 11px;
  font-size: 12px;
}
</style>
