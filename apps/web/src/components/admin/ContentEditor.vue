<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { CONTENT, CONTENT_TABLE_NAMES, CONTENT_VERSION } from '@wendao/content';
import { api, type ContentReleaseSummary } from '../../api';
import { diffContent } from './content-diff';

const tables = reactive<Record<string, unknown>>({ ...CONTENT });
const selected = ref('NPC_POOL');
const source = ref(JSON.stringify(CONTENT.NPC_POOL, null, 2));
const version = ref(`${CONTENT_VERSION}-editor`);
const note = ref('');
const rollout = ref(0);
const error = ref('');
const notice = ref('');
const busy = ref(false);
const releases = ref<ContentReleaseSummary[]>([]);
const parsed = computed<Record<string, unknown>>(() => {
  try {
    return JSON.parse(source.value) as Record<string, unknown>;
  } catch {
    return {};
  }
});
const diffs = computed(() => diffContent(CONTENT[selected.value], parsed.value));
const validJson = computed(() => {
  try {
    JSON.parse(source.value);
    return true;
  } catch {
    return false;
  }
});

function choose(): void {
  source.value = JSON.stringify(tables[selected.value], null, 2);
  error.value = '';
}
function apply(): void {
  if (!validJson.value) {
    error.value = '当前表不是合法 JSON';
    return;
  }
  tables[selected.value] = JSON.parse(source.value);
  notice.value = `已应用 ${selected.value}，尚未发布`;
}
async function refresh(): Promise<void> {
  releases.value = (await api.listContentReleases()).releases;
}
async function publish(): Promise<void> {
  if (busy.value || !version.value.trim()) return;
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await api.createContentRelease({
      version: version.value.trim(),
      note: note.value.trim() || undefined,
      payload: { tables },
      rolloutPercent: rollout.value,
    });
    notice.value = `已保存 ${version.value}，灰度 ${rollout.value}%`;
    await refresh();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '发布失败';
  } finally {
    busy.value = false;
  }
}
async function setRollout(id: string, percent: number): Promise<void> {
  busy.value = true;
  error.value = '';
  try {
    await api.setContentRollout(id, percent);
    notice.value = `灰度已调整为 ${percent}%`;
    await refresh();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '灰度调整失败';
  } finally {
    busy.value = false;
  }
}
void refresh().catch((e: unknown) => {
  error.value = e instanceof Error ? e.message : '发布列表读取失败';
});
</script>

<template>
  <section class="content-editor" aria-label="内容表编辑器">
    <h3>表编辑与灰度发布</h3>
    <p class="note">
      按表编辑完整内容快照；发布前查看字段级 diff。0% 仅保存，100% 全量，回滚时将灰度调回 0%。
    </p>
    <label
      >数据表
      <select v-model="selected" @change="choose">
        <option v-for="name in CONTENT_TABLE_NAMES" :key="name" :value="name">{{ name }}</option>
      </select></label
    >
    <textarea v-model="source" rows="16" spellcheck="false" aria-label="数据表 JSON"></textarea>
    <div class="ce-actions">
      <button type="button" :disabled="!validJson" @click="apply">应用到草稿</button
      ><span>变更 {{ diffs.length }} 处</span>
    </div>
    <ul v-if="diffs.length" class="ce-diff">
      <li v-for="item in diffs.slice(0, 50)" :key="item.path">
        <b>{{ item.path }}</b><code
          >{{ JSON.stringify(item.before) }} → {{ JSON.stringify(item.after) }}</code
        >
      </li>
    </ul>
    <div class="ce-publish">
      <label>版本 <input v-model="version" maxlength="64" /></label
      ><label>说明 <input v-model="note" maxlength="500" /></label
      ><label
        >灰度
        <select v-model.number="rollout">
          <option :value="0">0% 仅保存</option>
          <option :value="10">10%</option>
          <option :value="50">50%</option>
          <option :value="100">100% 全量</option>
        </select></label
      ><button type="button" :disabled="busy || !version.trim()" @click="publish">
        校验并发布
      </button>
    </div>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <p v-else-if="notice" class="ok">{{ notice }}</p>
    <h4>发布灰度</h4>
    <ul class="ce-releases">
      <li v-for="release in releases" :key="release.id">
        <b>{{ release.version }}</b><span>{{ release.rolloutPercent }}%</span
        ><button type="button" :disabled="busy" @click="setRollout(release.id, 0)">回滚</button
        ><button type="button" :disabled="busy" @click="setRollout(release.id, 50)">50%</button
        ><button type="button" :disabled="busy" @click="setRollout(release.id, 100)">全量</button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.content-editor {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid var(--edge);
}
.content-editor h3,
.content-editor h4 {
  color: var(--jade-deep);
}
.content-editor label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
.content-editor input,
.content-editor select,
.content-editor textarea {
  font: inherit;
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 4px;
  min-width: 0;
}
.content-editor textarea {
  width: 100%;
  box-sizing: border-box;
  font-family: monospace;
}
.ce-actions,
.ce-publish {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin: 10px 0;
}
.ce-publish {
  padding: 10px;
  border: 1px solid var(--edge);
  border-radius: 5px;
}
button {
  font: inherit;
  padding: 6px 9px;
  border: 1px solid var(--edge);
  border-radius: 4px;
  background: #fffdf8;
  color: var(--ink);
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.ce-diff,
.ce-releases {
  list-style: none;
  padding: 0;
}
.ce-diff li,
.ce-releases li {
  display: grid;
  gap: 4px;
  margin: 6px 0;
  padding: 6px;
  background: #fffdf8;
  border: 1px solid var(--edge);
}
.ce-diff code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ce-releases li {
  grid-template-columns: 1fr auto repeat(3, auto);
  align-items: center;
}
.note {
  color: var(--muted);
  line-height: 1.6;
}
.err {
  color: var(--cinnabar);
}
.ok {
  color: var(--jade-deep);
}
</style>
