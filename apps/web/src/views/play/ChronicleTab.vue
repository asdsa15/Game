<script setup lang="ts">
/**
 * 纪事页签（从 PlayView.vue 拆出）。
 *
 * 纯展示 + 三个回传动作：筛选、更多菜单开合、打开传记。
 * 数据仍由 PlayView 的 chronicleRows 计算后传入，子组件不重算规则；
 * 仅在视图层提供关键词过滤、更多类目水墨下拉与条目点按展开，压缩纵深滚动。
 */
import { computed, ref } from 'vue';
import { readLetterBox, toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import EmptyState from '../../components/ui/EmptyState.vue';
import InkSelect, { type InkSelectOption } from '../../components/ui/InkSelect.vue';
import WorldChroniclePanel from '../../components/WorldChroniclePanel.vue';
import LetterPanel from '../../components/LetterPanel.vue';

interface Category {
  id: string;
  name: string;
}

interface ChronicleRow {
  log: Record<string, unknown>;
  tag: { tone: string; label: string } | null;
}

const props = defineProps<{
  categories: Category[];
  moreCategories: Category[];
  filter: string;
  moreOpen: boolean;
  count: number;
  rows: ChronicleRow[];
}>();

const emit = defineEmits<{
  select: [id: string];
  'update:moreOpen': [open: boolean];
  chronicle: [];
}>();

const query = ref('');
const expanded = ref<Record<string, boolean>>({});
const section = ref<'log' | 'world' | 'letters'>('log');
const game = useGame();
const pendingLetters = computed(() => {
  if (!game.state) return 0;
  const box = readLetterBox(toLegacyView(game.state));
  return box.letters.filter((letter) => letter.status === 'unread' || letter.status === 'read')
    .length;
});

const moreOptions = computed<InkSelectOption[]>(() =>
  props.moreCategories.map((c) => ({ value: c.id, label: c.name })),
);
const inMore = computed(() => props.moreCategories.some((c) => c.id === props.filter));

const visibleRows = computed(() => {
  const needle = query.value.toLowerCase();
  if (!needle) return props.rows;
  return props.rows.filter((row) => {
    const txt = String(row.log.txt ?? '').toLowerCase();
    const time = String(row.log.t ?? '').toLowerCase();
    const tag = row.tag?.label.toLowerCase() ?? '';
    return txt.includes(needle) || time.includes(needle) || tag.includes(needle);
  });
});

function rowKey(row: ChronicleRow, index: number): string {
  return String(row.log.seq ?? index);
}

function toggle(key: string): void {
  expanded.value = { ...expanded.value, [key]: !expanded.value[key] };
}

function onSelect(id: string): void {
  if (props.moreOpen) emit('update:moreOpen', false);
  emit('select', id);
}
</script>

<template>
  <section class="play-card chron-card" aria-label="纪事">
    <header class="chron-head">
      <div class="chron-title">
        <h2>纪事</h2>
        <span class="hint tnum">
          <template v-if="query">筛出 {{ visibleRows.length }} / {{ rows.length }} 条</template>
          <template v-else>最近 {{ count }} 条</template>
        </span>
      </div>
      <div class="chron-actions">
        <input
          v-model.trim="query"
          type="search"
          class="chron-search"
          placeholder="筛关键词…"
          aria-label="筛选纪事关键词"
        />
        <button
          type="button"
          class="btn ghost sm"
          data-testid="chronicle-read"
          @click="emit('chronicle')"
        >
          观此生传记
        </button>
      </div>
    </header>

    <nav class="chron-sections" aria-label="纪事卷目">
      <button
        type="button"
        class="wd-chip chron-section-btn"
        :class="{ on: section === 'log' }"
        :aria-pressed="section === 'log'"
        data-testid="chronicle-tab-log"
        @click="section = 'log'"
      >
        当前纪事
      </button>
      <button
        type="button"
        class="wd-chip chron-section-btn"
        :class="{ on: section === 'world' }"
        :aria-pressed="section === 'world'"
        data-testid="chronicle-tab-world"
        @click="section = 'world'"
      >
        世事年谱
      </button>
      <button
        type="button"
        class="wd-chip chron-section-btn"
        :class="{ on: section === 'letters' }"
        :aria-pressed="section === 'letters'"
        data-testid="chronicle-tab-letters"
        @click="section = 'letters'"
      >
        书信往来
        <span
          v-if="pendingLetters > 0"
          class="chron-letter-badge tnum"
          data-testid="chronicle-letter-pending"
          >{{ pendingLetters }}</span
        >
      </button>
    </nav>

    <div v-show="section === 'log'" class="chron-section-panel" data-testid="chronicle-log-panel">
      <div class="chron-toolbar">
        <div class="chron-filters">
          <div class="log-filter" role="tablist" aria-label="纪事类目">
            <button
              v-for="c in categories"
              :key="c.id"
              type="button"
              role="tab"
              :aria-selected="filter === c.id"
              :class="{ on: filter === c.id }"
              @click="onSelect(c.id)"
            >
              {{ c.name }}
            </button>
          </div>
          <InkSelect
            v-if="moreOptions.length"
            :model-value="inMore ? filter : ''"
            :options="moreOptions"
            aria-label="更多纪事类目"
            placeholder="更多"
            :active-highlight="inMore"
            align="left"
            @update:model-value="onSelect"
          />
        </div>
        <span v-if="visibleRows.length" class="chron-tip">点按条目展开全文</span>
      </div>

      <ol v-if="visibleRows.length" class="chronicle wd-prose">
        <li
          v-for="(row, i) in visibleRows"
          :key="rowKey(row, i)"
          :class="[String(row.log.cls ?? ''), { 'is-open': Boolean(expanded[rowKey(row, i)]) }]"
          @click="toggle(rowKey(row, i))"
        >
          <span class="pill note chron-time tnum">{{ row.log.t }}</span>
          <span v-if="row.tag" class="chron-tag" :class="`chron-${row.tag.tone}`">
            {{ row.tag.label }}
          </span>
          <p>{{ row.log.txt }}</p>
        </li>
      </ol>

      <div v-else-if="rows.length" class="chron-nomatch">
        <span>未见含「{{ query }}」的纪事。</span>
        <button type="button" class="btn ghost sm" @click="query = ''">清除筛选</button>
      </div>

      <EmptyState v-else copy-key="empty.jishi" art="ui_empty_chronicle">
        <b>此世尚未落笔</b>
        <p>行过一事，便记一笔。</p>
      </EmptyState>
    </div>

    <div
      v-show="section === 'world'"
      class="chron-section-panel"
      data-testid="chronicle-world-panel"
    >
      <WorldChroniclePanel />
    </div>
    <div
      v-show="section === 'letters'"
      class="chron-section-panel"
      data-testid="chronicle-letters-panel"
    >
      <LetterPanel />
    </div>
  </section>
</template>

<style scoped>
.chron-card {
  display: grid;
  gap: 10px;
}
.chron-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}
.chron-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.chron-title h2 {
  margin: 0;
}
.chron-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chron-search {
  width: 168px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--field-surface, var(--panel-surface));
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  transition:
    border-color 140ms ease,
    width 140ms ease;
}
.chron-search::placeholder {
  color: var(--muted);
}
.chron-search:focus {
  outline: none;
  border-color: var(--jade);
  width: 210px;
}
.chron-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--edge-faint, var(--edge));
}
.chron-sections {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chron-section-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}
.chron-section-btn.on {
  border-color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 14%, var(--panel-surface));
  color: var(--jade-deep);
  font-weight: 600;
}
.chron-letter-badge {
  min-width: 17px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--cinnabar);
  color: #fff;
  font-size: 10px;
  line-height: 1.6;
  text-align: center;
}
.chron-section-panel {
  display: grid;
  gap: 8px;
}
.chron-filters,
.log-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.log-filter button {
  height: 27px;
  padding: 0 10px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--panel-surface);
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    color 140ms ease;
}
.log-filter button:hover {
  border-color: var(--jade);
  color: var(--strong);
}
.log-filter button.on {
  border-color: color-mix(in srgb, var(--jade) 55%, var(--edge));
  background: color-mix(in srgb, var(--jade) 10%, var(--panel-surface));
  color: var(--jade-deep, var(--jade));
  font-weight: 600;
}
.chron-tip {
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
}
.chronicle {
  list-style: none;
  padding: 0 4px 0 0;
  margin: 0;
  max-height: clamp(260px, 52vh, 460px);
  overflow-y: auto;
  scrollbar-width: thin;
}
.chronicle li {
  display: flex;
  align-items: baseline;
  gap: 7px;
  padding: 6px 8px;
  border-bottom: 1px dotted var(--edge-faint, var(--edge));
  border-radius: var(--radius-soft);
  cursor: pointer;
  transition: background-color 120ms ease;
}
.chronicle li:hover {
  background: color-mix(in srgb, var(--paper2) 52%, transparent);
}
.chronicle li.is-open {
  background: color-mix(in srgb, var(--paper2) 78%, transparent);
}
.chron-time,
.chronicle .chron-tag {
  flex: none;
}
.chronicle p {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chronicle li.is-open p {
  /* S38：展开全文时沿用 --lh-body 叙事行高。 */
  font-size: 13.5px;
  line-height: var(--lh-body);
  white-space: normal;
  overflow: visible;
}
.chronicle .good p {
  color: var(--jade-deep);
}
.chronicle .danger p {
  color: var(--cinnabar);
}
.chron-nomatch {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 28px 12px;
  color: var(--muted);
  font-size: 13px;
}
@media (max-width: 640px) {
  .chron-search {
    width: 136px;
  }
  .chron-search:focus {
    width: 164px;
  }
  .chron-tip {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .chron-search,
  .log-filter button,
  .chronicle li {
    transition: none;
  }
}
</style>
