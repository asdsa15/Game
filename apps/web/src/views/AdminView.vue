<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import {
  api,
  ApiError,
  type AuditRecord,
  type ContentReleaseDetail,
  type ContentReleaseSummary,
  type ContentVersion,
} from '../api';
import { formatAuditDetail, parsePayloadObject } from '../components/admin/admin-model';
import ContentEditor from '../components/admin/ContentEditor.vue';
import AdminStats from '../components/admin/AdminStats.vue';

const version = ref<ContentVersion | null>(null);
const releases = ref<ContentReleaseSummary[]>([]);
const audit = ref<AuditRecord[]>([]);
const selected = ref<ContentReleaseDetail | null>(null);
const selectedId = ref('');

const versionLoading = ref(false);
const releasesLoading = ref(false);
const detailLoading = ref(false);
const auditLoading = ref(false);
const refreshing = ref(false);
const submitting = ref(false);

const versionError = ref('');
const releasesError = ref('');
const detailError = ref('');
const auditError = ref('');
const formError = ref('');
const notice = ref('');

const form = reactive({ version: '', note: '', payload: '' });
let detailRequest = 0;

/** 目标环境仅作提示：本地地址按开发/模拟服务标注，其余显示当前主机名。 */
const targetEnv = computed(() => {
  const host = typeof window === 'undefined' ? '' : window.location.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1') return '本地开发（模拟服务）';
  return `线上（${host}）`;
});

function errorText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return `${e.message}（${e.code}）`;
  return e instanceof Error ? e.message : fallback;
}

function fmtTime(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

async function loadVersion(): Promise<void> {
  versionLoading.value = true;
  versionError.value = '';
  try {
    version.value = await api.getContentVersion();
  } catch (e) {
    versionError.value = errorText(e, '当前内容版本读取失败');
  } finally {
    versionLoading.value = false;
  }
}

async function loadReleases(): Promise<void> {
  releasesLoading.value = true;
  releasesError.value = '';
  try {
    releases.value = (await api.listContentReleases()).releases;
  } catch (e) {
    releasesError.value = errorText(e, '发布列表读取失败');
  } finally {
    releasesLoading.value = false;
  }
}

async function loadAudit(): Promise<void> {
  auditLoading.value = true;
  auditError.value = '';
  try {
    audit.value = (await api.listAudit()).audit;
  } catch (e) {
    auditError.value = errorText(e, '审计记录读取失败');
  } finally {
    auditLoading.value = false;
  }
}

async function loadRelease(id: string): Promise<void> {
  const request = ++detailRequest;
  selectedId.value = id;
  selected.value = null;
  detailError.value = '';
  detailLoading.value = true;
  try {
    const detail = await api.getContentRelease(id);
    if (request === detailRequest) selected.value = detail;
  } catch (e) {
    if (request === detailRequest) detailError.value = errorText(e, '发布详情读取失败');
  } finally {
    if (request === detailRequest) detailLoading.value = false;
  }
}

async function refreshAll(): Promise<void> {
  refreshing.value = true;
  const tasks = [loadVersion(), loadReleases(), loadAudit()];
  if (selectedId.value) tasks.push(loadRelease(selectedId.value));
  await Promise.all(tasks);
  refreshing.value = false;
}

async function submitRelease(): Promise<void> {
  if (submitting.value) return;
  formError.value = '';
  notice.value = '';

  const releaseVersion = form.version.trim();
  if (!releaseVersion) {
    formError.value = '请填写内容版本号。';
    return;
  }

  let payload: Record<string, unknown>;
  try {
    payload = parsePayloadObject(form.payload);
  } catch (e) {
    formError.value = errorText(e, '请检查 payload JSON。');
    return;
  }

  submitting.value = true;
  try {
    const created = await api.createContentRelease({
      version: releaseVersion,
      note: form.note.trim() || undefined,
      payload,
    });
    detailRequest += 1;
    detailLoading.value = false;
    selectedId.value = created.id;
    selected.value = created;
    detailError.value = '';
    form.version = '';
    form.note = '';
    form.payload = '';
    notice.value = `已发布内容版本 ${created.version}。`;
    await Promise.all([loadVersion(), loadReleases(), loadAudit()]);
  } catch (e) {
    formError.value = errorText(e, '发布失败，请检查内容包后重试');
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  void refreshAll();
});
</script>

<template>
  <div class="admin">
    <header class="admin-topbar">
      <div class="admin-title">
        <h1>内容管理</h1>
        <span class="env-badge" data-testid="admin-env">目标环境：{{ targetEnv }}</span>
      </div>
      <div class="admin-version" data-testid="admin-version">
        <template v-if="versionError">
          <span class="err" role="alert">{{ versionError }}</span>
          <button class="btn ghost sm" type="button" @click="loadVersion">重试</button>
        </template>
        <span v-else-if="versionLoading" class="note">正在读取内容版本…</span>
        <template v-else-if="version">
          <span class="version-chip"
            >当前内容版本 <b>{{ version.version }}</b></span
          >
          <span class="note">
            {{ version.tables }} 张表 · 指纹 <code>{{ version.digest }}</code>
          </span>
        </template>
        <span v-else class="note">暂无内容版本信息。</span>
      </div>
      <div class="heading-actions">
        <RouterLink class="btn ghost sm" to="/home">返回首页</RouterLink>
        <button class="btn ghost sm" type="button" :disabled="refreshing" @click="refreshAll">
          {{ refreshing ? '刷新中…' : '刷新' }}
        </button>
      </div>
      <p v-if="submitting" class="note admin-submitting" role="status">正在提交发布…</p>
      <p v-if="notice" class="ok admin-notice" role="status" data-testid="admin-notice">
        {{ notice }}
      </p>
    </header>

    <div class="admin-grid">
      <section class="panel admin-list" aria-label="发布列表">
        <div class="panel-head">
          <h2>发布列表</h2>
          <span class="hint">共 {{ releases.length }} 个版本</span>
        </div>
        <div class="panel-body">
          <p v-if="releasesError" class="err" role="alert">
            {{ releasesError }}
            <button class="btn ghost sm" type="button" @click="loadReleases">重试</button>
          </p>
          <p v-else-if="releasesLoading" class="empty">正在读取发布列表…</p>
          <div v-else-if="releases.length" class="release-list">
            <article
              v-for="release in releases"
              :key="release.id"
              class="release-item"
              :class="{ selected: selectedId === release.id }"
            >
              <div class="release-copy">
                <div class="release-title">
                  <strong>{{ release.version }}</strong>
                  <span class="note">{{ fmtTime(release.publishedAt) }}</span>
                </div>
                <p class="release-note">{{ release.note || '无发布说明' }}</p>
                <div class="note">发布者：{{ release.authorNickname }}</div>
              </div>
              <button
                class="btn ghost sm"
                type="button"
                aria-controls="release-detail"
                :aria-pressed="selectedId === release.id"
                :disabled="detailLoading && selectedId === release.id"
                @click="loadRelease(release.id)"
              >
                {{ detailLoading && selectedId === release.id ? '读取中…' : '查看详情' }}
              </button>
            </article>
          </div>
          <p v-else class="empty">还没有发布记录，可在下方创建首个内容版本。</p>
        </div>
      </section>

      <section id="release-detail" class="panel admin-detail" aria-label="发布详情">
        <div class="panel-head">
          <h2>发布详情</h2>
          <span v-if="selected" class="hint">{{ selected.version }}</span>
          <span v-else class="hint">从左侧列表选择版本查看载荷</span>
        </div>
        <div class="panel-body">
          <p v-if="detailLoading" class="empty">正在读取发布详情…</p>
          <template v-else-if="selected">
            <dl class="meta-grid">
              <div>
                <dt>版本号</dt>
                <dd>{{ selected.version }}</dd>
              </div>
              <div>
                <dt>发布者</dt>
                <dd>{{ selected.authorNickname }}</dd>
              </div>
              <div>
                <dt>发布时间</dt>
                <dd>{{ fmtTime(selected.publishedAt) }}</dd>
              </div>
              <div>
                <dt>发布 ID</dt>
                <dd>
                  <code>{{ selected.id }}</code>
                </dd>
              </div>
              <div class="wide">
                <dt>发布说明</dt>
                <dd>{{ selected.note || '无发布说明' }}</dd>
              </div>
            </dl>
            <h3 class="detail-title">内容载荷</h3>
            <pre class="json">{{ prettyJson(selected.payload) }}</pre>
          </template>
          <template v-else-if="detailError">
            <p class="err" role="alert">{{ detailError }}</p>
            <button class="btn ghost sm" type="button" @click="loadRelease(selectedId)">
              重试
            </button>
          </template>
          <p v-else class="empty">从发布列表选择一个版本，查看完整载荷。</p>
        </div>
      </section>

      <section class="panel full admin-create" aria-label="创建发布">
        <div class="panel-head">
          <h2>创建发布</h2>
          <span class="hint">发布记录将写入审计；仅查看详情不会触发发布</span>
        </div>
        <form class="panel-body release-form" @submit.prevent="submitRelease">
          <div class="create-row">
            <div class="field">
              <label for="release-version">内容版本号</label>
              <input
                id="release-version"
                v-model.trim="form.version"
                type="text"
                maxlength="64"
                placeholder="例如 6.2.0"
                required
              />
            </div>
            <div class="field">
              <label for="release-note">发布说明（可选）</label>
              <input
                id="release-note"
                v-model.trim="form.note"
                type="text"
                maxlength="500"
                placeholder="本次内容变更摘要"
              />
            </div>
          </div>
          <div class="field">
            <label for="release-payload">内容载荷（JSON 对象）</label>
            <textarea
              id="release-payload"
              v-model="form.payload"
              class="payload-input"
              rows="12"
              spellcheck="false"
              placeholder='{"tables": {}, "text": {}}'
              required
            />
            <span class="note">提交前会校验 JSON 语法，并拒绝数组、null 和标量。</span>
          </div>
          <p v-if="formError" class="err" role="alert">{{ formError }}</p>
          <div class="form-foot">
            <button class="btn" type="submit" :disabled="submitting">
              {{ submitting ? '发布中…' : '发布内容' }}
            </button>
            <span class="note">请确认版本号和载荷内容后再发布。</span>
          </div>
        </form>
      </section>

      <section class="panel full admin-tools" aria-label="内容编辑与运营统计">
        <div class="panel-body admin-tools-body">
          <div class="admin-tool">
            <ContentEditor />
          </div>
          <div class="admin-tool">
            <AdminStats />
          </div>
        </div>
      </section>

      <section class="panel full admin-audit" aria-label="审计记录">
        <div class="panel-head">
          <h2>审计记录</h2>
          <span class="hint">共 {{ audit.length }} 条</span>
        </div>
        <div class="panel-body">
          <p v-if="auditError" class="err" role="alert">
            {{ auditError }}
            <button class="btn ghost sm" type="button" @click="loadAudit">重试</button>
          </p>
          <p v-else-if="auditLoading" class="empty">正在读取审计记录…</p>
          <div v-else-if="audit.length" class="audit-list">
            <article v-for="entry in audit" :key="entry.id" class="audit-item">
              <div class="audit-head">
                <strong>{{ entry.action }}</strong>
                <span class="note">{{ fmtTime(entry.createdAt) }}</span>
              </div>
              <div class="audit-target">
                目标：<code>{{ entry.target }}</code>
              </div>
              <pre class="json audit-detail">{{ formatAuditDetail(entry.detail) }}</pre>
              <div class="note">操作者：{{ entry.actorNickname }}</div>
            </article>
          </div>
          <p v-else class="empty">暂无审计记录。</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.admin {
  width: 100%;
  min-width: 0;
  overflow-wrap: anywhere;
}
.admin-topbar {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px 18px;
  margin-bottom: 14px;
  padding: 12px 16px;
  border: 1px solid var(--edge);
  border-radius: 8px;
  background: var(--panel-surface);
}
.admin-title {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.admin-title h1 {
  margin: 0;
  color: var(--strong);
  font-size: 22px;
  letter-spacing: 4px;
}
.env-badge {
  padding: 2px 8px;
  border: 1px solid var(--gold-dim);
  border-radius: 999px;
  color: var(--jade-deep);
  font-size: 12px;
  white-space: nowrap;
}
.admin-version {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  min-width: 0;
  font-size: 13px;
}
.version-chip b {
  color: var(--jade-deep);
  font-variant-numeric: tabular-nums;
}
.admin-notice,
.admin-submitting {
  grid-column: 1 / -1;
  margin: 0;
}
.heading-actions,
.form-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.admin-grid {
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}
.admin-grid .panel {
  min-width: 0;
}
.admin-grid .panel + .panel {
  margin-top: 0;
}
.admin-grid .full {
  grid-column: 1 / -1;
}
.admin-list .panel-body {
  max-height: 520px;
  overflow-y: auto;
}
.release-list,
.audit-list {
  display: grid;
  gap: 10px;
}
.release-item {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
}
.release-item.selected {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 8%, var(--panel-surface));
}
.release-copy {
  flex: 1 1 160px;
  min-width: 0;
}
.release-title,
.audit-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.release-title strong,
.audit-head strong {
  color: var(--strong);
  overflow-wrap: anywhere;
}
.release-note {
  margin: 3px 0;
  overflow-wrap: anywhere;
}
.version-grid,
.meta-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
}
.meta-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.version-grid > div,
.meta-grid > div {
  min-width: 0;
}
.version-grid dt,
.meta-grid dt {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.version-grid dd,
.meta-grid dd {
  margin: 2px 0 0;
  overflow-wrap: anywhere;
}
.meta-grid .wide {
  grid-column: 1 / -1;
}
.create-row {
  display: grid;
  grid-template-columns: minmax(180px, 0.6fr) minmax(0, 1fr);
  gap: 0 14px;
}
.release-form .field:last-of-type {
  margin-bottom: 8px;
}
.payload-input {
  width: 100%;
  max-width: 100%;
  min-height: 200px;
  padding: 10px 12px;
  resize: vertical;
  border: 1px solid var(--edge);
  border-radius: 6px;
  outline: none;
  background: var(--panel-surface);
  color: var(--ink);
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.65;
}
.payload-input:focus {
  border-color: var(--jade);
  box-shadow: 0 0 0 2px rgba(50, 107, 96, 0.12);
}
.form-foot {
  margin-top: 10px;
}
.form-foot .note {
  flex: 1 1 180px;
  margin: 0;
}
.detail-title {
  margin: 16px 0 8px;
  color: var(--strong);
  font-size: 14px;
  letter-spacing: 1px;
}
.json {
  max-width: 100%;
  max-height: 340px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--paper2);
  color: var(--ink);
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.audit-item {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
}
.audit-target {
  margin: 3px 0 6px;
  overflow-wrap: anywhere;
}
.audit-detail {
  margin-bottom: 6px;
  padding: 8px 10px;
  background: var(--paper);
}
.admin-tools-body {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(240px, 1fr);
  gap: 20px;
  align-items: start;
}
.admin-tool {
  min-width: 0;
}
.admin-tool :deep(.content-editor),
.admin-tool :deep(.admin-stats) {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}
@media (max-width: 860px) {
  .admin-topbar {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
  .admin-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .admin-grid .full {
    grid-column: auto;
  }
  .admin-list .panel-body {
    max-height: 320px;
  }
  .admin-tools-body {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 560px) {
  .heading-actions {
    width: 100%;
  }
  .version-grid,
  .meta-grid,
  .create-row {
    grid-template-columns: minmax(0, 1fr);
  }
  .meta-grid .wide {
    grid-column: auto;
  }
  .release-item .btn {
    margin-left: auto;
  }
}
</style>
