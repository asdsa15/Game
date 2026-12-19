<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import { microNotice } from '../copy';
import CelestialGallery from './CelestialGallery.vue';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';
import {
  buildAdvancedPanelsModel,
  type AdvancedAction,
  type AdvancedPageModel,
  type AdvancedTabId,
} from './advanced-panel-model';

type PanelTab = AdvancedTabId;

const props = withDefaults(
  defineProps<{
    /** 只渲染这几页：家族→人物、神道→仙窍、人生/元系统→据点，各自单页不再带页签。 */
    only?: readonly string[];
  }>(),
  { only: undefined },
);

const game = useGame();
const allTabs: { id: PanelTab; label: string }[] = [
  { id: 'family', label: '家族' },
  { id: 'shinto', label: '神道' },
  { id: 'life', label: '人生' },
  { id: 'meta', label: '元系统' },
];
const tabs = computed(() =>
  props.only ? allTabs.filter((item) => props.only?.includes(item.id)) : allTabs,
);
const expanded = ref<Record<string, boolean>>({});
const tab = ref<PanelTab>((tabs.value[0]?.id ?? 'family') as PanelTab);

const pages = computed(() =>
  game.state
    ? buildAdvancedPanelsModel(toLegacyView(game.state))
    : buildAdvancedPanelsModel({ phase: 'create' }),
);
const activePage = computed<AdvancedPageModel>(() => pages.value[tab.value]);

function isExpanded(key: string): boolean {
  return expanded.value[key] === true;
}

function toggleExpanded(key: string): void {
  expanded.value[key] = !expanded.value[key];
}

function visibleItems<T>(items: readonly T[], key: string): T[] {
  return isExpanded(key) || items.length <= 8 ? [...items] : items.slice(0, 8);
}

function run(action: AdvancedAction | null | undefined): void {
  if (!action || action.disabledReason) return;
  game.dispatch('world-action', { name: action.name, args: [...action.args] });
}

// B10：族运分配二选一（助修 / 泽信），选中即执行，替代原两枚独立键。
const luckMode = ref<'xiuwei' | 'shen'>('xiuwei');
const luckCurrent = computed(() => activePage.value.luckActions?.[luckMode.value] ?? null);

// C1：元系统按目录切换；可操作的教程 / 讨还人情与奖励优先排前。
const META_SECTION_ORDER = ['tutorial', 'rewards', 'goals', 'chronicle', 'achievements'];
const metaSectionTab = ref('');
const metaSections = computed(() => {
  if (activePage.value.id !== 'meta') return [];
  const sections = activePage.value.sections;
  return [...sections].sort((a, b) => {
    const rank = (id: string) => {
      const at = META_SECTION_ORDER.indexOf(id);
      return at < 0 ? META_SECTION_ORDER.length : at;
    };
    return rank(a.id) - rank(b.id);
  });
});
const activeMetaSection = computed(
  () =>
    metaSections.value.find((section) => section.id === metaSectionTab.value) ??
    metaSections.value[0] ??
    null,
);
const displayedSections = computed(() =>
  activePage.value.id === 'meta'
    ? activeMetaSection.value
      ? [activeMetaSection.value]
      : []
    : activePage.value.sections,
);
</script>

<template>
  <section class="advanced-panels" aria-label="进阶玩法面板">
    <nav v-if="tabs.length > 1" class="ap-tabs wd-chips" aria-label="进阶玩法分类">
      <button
        v-for="item in tabs"
        :key="item.id"
        type="button"
        class="tab wd-chip"
        :class="{ on: tab === item.id }"
        :aria-pressed="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </nav>

    <p v-if="game.error" class="ap-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="ap-message ok" role="status">
      {{ microNotice(game.notice) }}
    </p>

    <div class="ap-page">
      <!-- P3：页头横幅（家族=家祠、神道=香火柱）。 -->
      <div v-if="activePage.sceneKey" class="ap-scene" aria-hidden="true">
        <SceneImage :asset-key="activePage.sceneKey" :alt="`${activePage.title}横幅`" />
      </div>
      <header class="ap-heading">
        <div>
          <h3>{{ activePage.title }}</h3>
          <p class="note">{{ activePage.note }}</p>
        </div>
      </header>

      <dl v-if="activePage.facts.length" class="ap-facts panel">
        <template v-for="item in activePage.facts" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd>{{ item.value }}</dd>
        </template>
      </dl>

      <div v-if="activePage.empty" class="ap-empty empty">
        <b>{{ activePage.empty.title }}</b>
        <p>{{ activePage.empty.text }}</p>
      </div>

      <div v-if="activePage.actions.length" class="ap-action-row">
        <div
          v-for="action in activePage.actions"
          :key="`${action.name}:${action.args.join(':')}`"
          class="ap-action"
        >
          <button
            class="ap-button btn"
            type="button"
            :data-testid="`ap-action-${action.name}`"
            :disabled="!!action.disabledReason"
            :title="action.disabledReason ?? action.hint"
            @click="run(action)"
          >
            {{ action.disabledReason ?? action.label }}
          </button>
          <small v-if="action.hint" class="note">{{ action.hint }}</small>
        </div>
      </div>

      <!-- B10：族运分配分段（家族页）。 -->
      <div v-if="activePage.luckActions" class="ap-luck" role="radiogroup" aria-label="族运分配">
        <button
          v-for="(action, mode) in activePage.luckActions"
          :key="mode"
          type="button"
          class="btn ghost sm"
          :class="{ on: luckMode === mode }"
          role="radio"
          :aria-checked="luckMode === mode"
          :disabled="!action"
          @click="luckMode = mode as 'xiuwei' | 'shen'"
        >
          {{ action ? action.label : '未开放' }}
        </button>
        <button
          class="btn sm"
          type="button"
          :disabled="!luckCurrent || !!luckCurrent.disabledReason"
          :title="luckCurrent?.disabledReason ?? luckCurrent?.hint"
          @click="run(luckCurrent)"
        >
          分配族运
        </button>
        <small v-if="luckCurrent?.hint" class="note">{{ luckCurrent.hint }}</small>
      </div>

      <nav
        v-if="activePage.id === 'meta' && metaSections.length > 1"
        class="ap-meta-dir"
        aria-label="元系统目录"
      >
        <button
          v-for="section in metaSections"
          :key="section.id"
          type="button"
          class="wd-chip ap-meta-dir-btn"
          :class="{ on: activeMetaSection?.id === section.id }"
          :aria-pressed="activeMetaSection?.id === section.id"
          :data-testid="`meta-dir-${section.id}`"
          @click="metaSectionTab = section.id"
        >
          {{ section.title }}
          <span class="wd-badge ink">{{ section.cards.length }}</span>
        </button>
      </nav>

      <section
        v-for="section in displayedSections"
        :key="section.id"
        class="ap-section wd-section"
        :aria-labelledby="`ap-${activePage.id}-${section.id}`"
      >
        <header class="ap-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 :id="`ap-${activePage.id}-${section.id}`">{{ section.title }}</h4>
            <p v-if="section.note" class="note">{{ section.note }}</p>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ section.cards.length }} 项</span>
          </div>
        </header>

        <div class="wd-section-body">
          <div
            v-if="section.cards.length"
            :id="`ap-${activePage.id}-${section.id}-grid`"
            class="ap-card-grid"
          >
            <article
              v-for="card in visibleItems(section.cards, `${activePage.id}:${section.id}`)"
              :key="`${section.id}:${card.id}`"
              class="ap-card panel"
            >
              <div class="ap-card-title">
                <PlanBArt v-if="card.artKey" :art-key="card.artKey" :label="card.title" size="sm" />
                <b>{{ card.title }}</b>
                <span v-for="tag in card.tags ?? []" :key="tag" class="wd-badge ink">{{
                  tag
                }}</span>
              </div>
              <p v-if="card.description" class="ap-desc note">{{ card.description }}</p>
              <dl v-if="card.facts?.length" class="ap-card-facts">
                <template v-for="item in card.facts" :key="item.label">
                  <dt>{{ item.label }}</dt>
                  <dd>{{ item.value }}</dd>
                </template>
              </dl>
              <button
                v-for="action in card.actions ?? []"
                :key="`${action.name}:${action.args.join(':')}`"
                class="ap-button btn ghost"
                type="button"
                :data-testid="`ap-card-${card.id}-${action.name}`"
                :disabled="!!action.disabledReason"
                :title="action.disabledReason ?? action.hint"
                @click="run(action)"
              >
                {{ action.disabledReason ?? action.label }}
              </button>
              <button
                v-if="card.action"
                class="ap-button btn ghost"
                type="button"
                :disabled="!!card.action.disabledReason"
                :title="card.action.disabledReason ?? card.action.hint"
                @click="run(card.action)"
              >
                {{ card.action.disabledReason ?? card.action.label }}
              </button>
              <p v-else-if="card.unavailableReason" class="ap-unavailable note">
                {{ card.unavailableReason }}
              </p>
            </article>
          </div>
          <div v-if="section.cards.length > 8" class="ap-disclosure">
            <button
              class="ap-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded(`${activePage.id}:${section.id}`)"
              :aria-controls="`ap-${activePage.id}-${section.id}-grid`"
              @click="toggleExpanded(`${activePage.id}:${section.id}`)"
            >
              {{ isExpanded(`${activePage.id}:${section.id}`) ? '收起' : '展开全部' }}
            </button>
          </div>
          <p v-if="!section.cards.length" class="ap-empty empty small">暂无记录。</p>
        </div>
      </section>

      <p v-if="activePage.footerNote" class="ap-footer-note note">{{ activePage.footerNote }}</p>
      <CelestialGallery v-if="tab === 'shinto'" />
    </div>
  </section>
</template>

<style scoped>
.advanced-panels {
  width: 100%;
  min-width: 0;
}
.advanced-panels button {
  font: inherit;
}
.ap-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.ap-tabs button {
  flex: 1 1 0;
  min-width: 0;
}
.ap-page {
  min-width: 0;
}
.ap-heading {
  margin-bottom: 14px;
}
.ap-heading h3,
.ap-section h4 {
  margin: 0;
}
.ap-heading p,
.ap-section p {
  margin: 4px 0 0;
}
.ap-facts,
.ap-card-facts {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 5px 12px;
  margin: 0 0 10px;
  padding: 9px 12px;
  font-variant-numeric: tabular-nums;
}
.ap-facts dt,
.ap-card-facts dt {
  min-width: 0;
}
.ap-facts dd,
.ap-card-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.ap-action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 12px 0 18px;
}
.ap-action {
  display: grid;
  flex: 1 1 150px;
  min-width: 0;
  gap: 4px;
}
/* B10：族运分配分段。 */
.ap-luck {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 18px;
}
.ap-luck .btn.on {
  border-color: var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
}
/* P3：页头横幅。 */
.ap-scene {
  margin-bottom: 10px;
}
.ap-scene :deep(.scene-image) {
  height: clamp(72px, 11vh, 108px);
}
.ap-section {
  min-width: 0;
  margin-top: 10px;
}
.wd-section-head {
  align-items: center;
  flex-wrap: wrap;
}
.wd-section-heading {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.wd-section-head-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.wd-section-body {
  padding: 14px 16px 16px;
}
.ap-card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  max-height: clamp(220px, 42vh, 360px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.ap-card-grid > .panel {
  margin-top: 0;
}
.ap-card {
  min-width: 0;
  padding: 12px;
}
.ap-card-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
}
.ap-card-title b {
  overflow-wrap: anywhere;
}
.ap-card-facts {
  margin: 10px 0 0;
  padding: 0;
}
.ap-card .ap-button {
  margin-top: 10px;
}
.ap-unavailable {
  margin-top: 10px;
  padding: 7px 9px;
}
.ap-empty p {
  margin-bottom: 0;
}
.ap-empty.small {
  padding: 12px;
}
.ap-message {
  margin: 0 0 10px;
  padding: 7px 10px;
}
.ap-footer-note {
  margin-top: 16px;
}
.ap-disclosure {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.ap-disclosure-button {
  width: auto;
  min-width: 96px;
}
/* C1：元系统目录与三传并列。 */
.ap-meta-dir {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px;
}
.ap-meta-dir-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}
.ap-meta-dir-btn.on {
  border-color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 14%, var(--panel-surface));
  color: var(--jade-deep);
  font-weight: 600;
}
.ap-section[aria-labelledby='ap-life-legacy'] .ap-card-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
@media (max-width: 680px) {
  .ap-section[aria-labelledby='ap-life-legacy'] .ap-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 680px) {
  .ap-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .ap-tabs button {
    padding-inline: 6px;
  }
  .ap-facts,
  .ap-card-facts {
    grid-template-columns: 72px minmax(0, 1fr);
    gap: 6px 8px;
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .ap-tabs button,
  .ap-disclosure-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .advanced-panels,
  .advanced-panels .panel,
  .advanced-panels .tab,
  .advanced-panels .btn {
    animation: none;
    transition: none;
  }
}
</style>
