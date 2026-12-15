<script setup lang="ts">
/**
 * 通用规则图鉴弹层骨架（UI-3 · 对标 205347）。
 *
 * 顶 3 分段切换 + 图标/词条宫格 + 底部 3 联汇总卡，
 * 用于功过格、天意因果、神性档位、成就等规则图鉴展示。
 */
import { computed, ref, watch } from 'vue';
import GameModal from './GameModal.vue';

export interface CodexItem {
  id: string;
  name: string;
  badge?: string;
  desc?: string;
  unlocked?: boolean;
}

export interface CodexTab {
  id: string;
  label: string;
  items: readonly CodexItem[];
}

export interface CodexSummaryMetric {
  label: string;
  value: string | number;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    subtitle?: string;
    tabs: readonly CodexTab[];
    summary?: readonly CodexSummaryMetric[];
    testId?: string;
  }>(),
  {
    subtitle: '',
    summary: () => [],
    testId: 'rule-codex-modal',
  },
);

const emit = defineEmits<{ close: [] }>();
const activeTabId = ref('');

watch(
  () => [props.open, props.tabs] as const,
  ([, tabs]) => {
    if (!tabs.some((t) => t.id === activeTabId.value)) {
      activeTabId.value = tabs[0]?.id ?? '';
    }
  },
  { immediate: true },
);

const activeTab = computed(
  () => props.tabs.find((t) => t.id === activeTabId.value) ?? props.tabs[0] ?? null,
);
</script>

<template>
  <GameModal
    :open="open"
    :title="title"
    :description="subtitle"
    size="medium"
    :test-id="testId"
    @close="emit('close')"
  >
    <div class="codex-modal">
      <nav v-if="tabs.length > 1" class="codex-tabs" role="tablist" :aria-label="title">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          class="codex-tab"
          :class="{ on: activeTab?.id === tab.id }"
          :aria-selected="activeTab?.id === tab.id"
          :data-testid="`codex-tab-${tab.id}`"
          @click="activeTabId = tab.id"
        >
          {{ tab.label }}
        </button>
      </nav>

      <div v-if="activeTab?.items.length" class="codex-grid" role="tabpanel">
        <article
          v-for="item in activeTab.items"
          :key="item.id"
          class="codex-item"
          :class="{ locked: item.unlocked === false }"
          :data-testid="`codex-item-${item.id}`"
        >
          <div class="codex-item-head">
            <span class="codex-seal" aria-hidden="true">{{ item.name.slice(0, 1) }}</span>
            <div class="codex-item-title">
              <b>{{ item.name }}</b>
              <span v-if="item.badge" class="codex-badge">{{ item.badge }}</span>
            </div>
          </div>
          <p v-if="item.desc" class="codex-desc">{{ item.desc }}</p>
        </article>
      </div>
      <p v-else class="note">此卷暂无收录条目。</p>

      <dl v-if="summary.length" class="codex-summary">
        <div v-for="metric in summary" :key="metric.label" class="codex-summary-cell">
          <dt>{{ metric.label }}</dt>
          <dd>{{ metric.value }}</dd>
        </div>
      </dl>
    </div>
  </GameModal>
</template>

<style scoped>
.codex-modal {
  display: grid;
  gap: 14px;
}
.codex-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
  gap: 5px;
  padding: 4px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
}
.codex-tab {
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.codex-tab.on {
  border-color: var(--jade-deep);
  background: var(--jade-deep);
  color: var(--button-ink, #fff);
  font-weight: 600;
}
.codex-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px;
}
.codex-item {
  display: grid;
  gap: 6px;
  align-content: start;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.codex-item.locked {
  opacity: 0.56;
  border-style: dashed;
}
.codex-item-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.codex-seal {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 50%;
  background: color-mix(in srgb, var(--jade) 8%, var(--paper2));
  color: var(--jade-deep);
  font-family: var(--font-title);
  font-size: 15px;
}
.codex-item-title {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.codex-item-title b {
  color: var(--strong);
  font-size: 13.5px;
}
.codex-badge {
  width: fit-content;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--gold) 12%, transparent);
  color: var(--gold);
  font-size: 11px;
}
.codex-desc {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.codex-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--edge-faint);
}
.codex-summary-cell {
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  text-align: center;
}
.codex-summary-cell dt {
  color: var(--muted);
  font-size: 11.5px;
}
.codex-summary-cell dd {
  margin: 3px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
}
@media (max-width: 680px) {
  .codex-summary {
    gap: 6px;
  }
  .codex-summary-cell {
    padding: 6px 6px;
  }
  .codex-summary-cell dd {
    font-size: 14px;
  }
}
</style>
