<script setup lang="ts">
/**
 * 委托面板（F19）：紧凑横排卡片 + 类别下拉筛选 + 点击展开委托细述。
 * 已了之事默认折叠进 `<details>`，既保留可查入口，又不拉长据点页。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, getQuestInfo } from '@wendao/core';
import type { QuestView } from '@wendao/core';
import { useGame } from '../stores/game';
import InkSelect, { type InkSelectOption } from './ui/InkSelect.vue';

const game = useGame();
const kindFilter = ref('all');
const expandedId = ref<string | null>(null);

const quests = computed<QuestView[]>(() => (game.state ? getQuestInfo(game.state, CONTENT) : []));
const claimable = computed(() => quests.value.filter((row) => row.done && !row.claimed));
const active = computed(() =>
  quests.value
    .filter((row) => !row.claimed)
    .sort((a, b) => Number(b.done) - Number(a.done) || b.percent - a.percent),
);
const done = computed(() => quests.value.filter((row) => row.claimed));

const KIND_NAMES: Record<string, string> = {
  realm: '境界',
  kill: '杀伐',
  trial: '历练',
  place: '足迹',
};

const filterOptions = computed<InkSelectOption[]>(() => {
  const counts = new Map<string, number>();
  for (const q of active.value) {
    counts.set(q.kind, (counts.get(q.kind) ?? 0) + 1);
  }
  const opts: InkSelectOption[] = [{ value: 'all', label: '全部', count: active.value.length }];
  for (const [kind, count] of counts) {
    opts.push({ value: kind, label: KIND_NAMES[kind] ?? '其他', count });
  }
  return opts;
});

const filteredActive = computed(() =>
  kindFilter.value === 'all'
    ? active.value
    : active.value.filter((row) => row.kind === kindFilter.value),
);

function canAct(): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes('do_questclaim');
}

function claim(id: string): void {
  if (!canAct()) return;
  game.dispatch('world-action', { name: 'do_questclaim', args: [id] });
}

function toggleExpand(id: string): void {
  expandedId.value = expandedId.value === id ? null : id;
}

function kindLabel(kind: string, need: number): string {
  if (kind === 'realm') return `第 ${need} 境`;
  if (kind === 'kill') return `击杀 ${need}`;
  if (kind === 'trial') return `历练 ${need} 关`;
  if (kind === 'place') return `踏足 ${need} 州`;
  return `累积 ${need}`;
}
</script>

<template>
  <section class="quest-panel play-card" aria-label="委托" data-testid="quest-panel">
    <header class="qp-head">
      <div class="qp-head-left">
        <span class="eyebrow">委托</span>
        <h3>案头之事</h3>
        <span v-if="claimable.length" class="wd-badge gold" data-testid="quest-claimable">
          可领 {{ claimable.length }}
        </span>
        <span v-else-if="active.length" class="note tnum">{{ active.length }} 项进行中</span>
      </div>
      <div class="qp-head-right">
        <InkSelect
          v-if="filterOptions.length > 2"
          v-model="kindFilter"
          :options="filterOptions"
          prefix="类目"
          aria-label="筛选委托类目"
          :active-highlight="kindFilter !== 'all'"
        />
      </div>
    </header>

    <p v-if="!active.length" class="note qp-empty" data-testid="quest-empty">
      案上无事。修行久了，自会有人托付。
    </p>

    <ul v-else class="qp-list">
      <li
        v-for="quest in filteredActive"
        :key="quest.id"
        class="qp-card"
        :class="{ done: quest.done, 'is-open': expandedId === quest.id }"
        :data-testid="`quest-${quest.id}`"
        @click="toggleExpand(quest.id)"
      >
        <div class="qp-card-head">
          <b class="qp-name" :title="quest.name">{{ quest.name }}</b>
          <span class="qp-kind tnum">{{ kindLabel(quest.kind, quest.need) }}</span>
        </div>
        <p class="qp-desc" :title="quest.desc">
          {{ quest.desc }}
          <em v-if="expandedId === quest.id && quest.giver" class="qp-giver"
            >—— {{ quest.giver }}</em
          >
        </p>
        <div
          class="qp-bar"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="quest.need"
          :aria-valuenow="quest.progress"
          :aria-label="`${quest.name} 进度`"
        >
          <i :style="{ '--qp-progress': quest.percent / 100 }"></i>
        </div>
        <div class="qp-foot">
          <span class="qp-progress tnum" :data-testid="`quest-progress-${quest.id}`">
            {{ quest.progress }} / {{ quest.need }}
          </span>
          <button
            class="btn sm qp-claim"
            type="button"
            :data-testid="`quest-claim-${quest.id}`"
            :disabled="!quest.done || !canAct()"
            @click.stop="claim(quest.id)"
          >
            {{ quest.done ? '领取' : '未竟' }}
          </button>
        </div>
      </li>
    </ul>

    <details v-if="done.length" class="qp-done-box">
      <summary class="qp-done-title">已了之事（{{ done.length }}）</summary>
      <ul class="qp-list qp-done">
        <li v-for="quest in done" :key="quest.id" class="qp-card claimed">
          <b class="qp-name">{{ quest.name }}</b>
          <p class="qp-desc is-full">{{ quest.after }}</p>
        </li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.quest-panel {
  display: grid;
  gap: 8px;
  padding: 10px 13px;
}
.qp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.qp-head-left,
.qp-head-right {
  display: flex;
  align-items: center;
  gap: 7px;
}
.qp-head h3 {
  margin: 0;
  font-size: 14px;
  color: var(--strong);
  letter-spacing: 1.5px;
}
.qp-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 7px;
  max-height: 204px;
  overflow-y: auto;
  padding: 1px 2px 1px 0;
  margin: 0;
  list-style: none;
  scrollbar-width: thin;
}
.qp-card {
  display: grid;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 72%, var(--panel-surface));
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease;
}
.qp-card:hover {
  border-color: var(--edge);
}
.qp-card.done {
  border-color: color-mix(in srgb, var(--gold) 62%, var(--edge));
  background: color-mix(in srgb, var(--gold) 8%, var(--panel-surface));
}
.qp-card.claimed {
  opacity: 0.78;
  cursor: default;
}
.qp-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.qp-name {
  font-size: 12.5px;
  color: var(--strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qp-kind {
  flex: none;
  font-size: 10.5px;
  color: var(--muted);
}
.qp-desc {
  margin: 0;
  font-size: 11px;
  color: var(--muted);
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qp-card.is-open .qp-desc,
.qp-desc.is-full {
  white-space: normal;
  color: var(--ink);
}
.qp-giver {
  display: inline-block;
  margin-left: 4px;
  font-style: normal;
  color: var(--jade-deep);
}
.qp-bar {
  display: block;
  height: 4px;
  overflow: hidden;
  background: var(--edge-faint);
  border-radius: 999px;
}
.qp-bar i {
  display: block;
  width: calc(var(--qp-progress) * 100%);
  height: 100%;
  background: var(--jade-deep);
}
.qp-card.done .qp-bar i {
  background: var(--gold);
}
.qp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.qp-progress {
  font-size: 11px;
  color: var(--muted);
}
.qp-claim {
  min-height: 22px;
  padding: 1px 9px;
  font-size: 11px;
}
.qp-empty {
  margin: 0;
  padding: 6px 0 2px;
  font-size: 12px;
}
.qp-done-box {
  border-top: 1px dashed var(--edge-faint);
  padding-top: 6px;
}
.qp-done-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  letter-spacing: 1px;
  color: var(--muted);
  cursor: pointer;
  user-select: none;
}
.qp-done-title:hover {
  color: var(--strong);
}
.qp-done {
  margin-top: 7px;
  max-height: 132px;
}
</style>
