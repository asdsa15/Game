<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import CelestialGallery from './CelestialGallery.vue';
import PlanBArt from './PlanBArt.vue';
import {
  buildAdvancedPanelsModel,
  type AdvancedAction,
  type AdvancedPageModel,
  type AdvancedTabId,
} from './advanced-panel-model';

type PanelTab = AdvancedTabId;

const game = useGame();
const tab = ref<PanelTab>('family');
const tabs: { id: PanelTab; label: string }[] = [
  { id: 'family', label: '家族' },
  { id: 'shinto', label: '神道' },
  { id: 'life', label: '人生' },
  { id: 'meta', label: '元系统' },
];

const pages = computed(() =>
  game.state
    ? buildAdvancedPanelsModel(toLegacyView(game.state))
    : buildAdvancedPanelsModel({ phase: 'create' }),
);
const activePage = computed<AdvancedPageModel>(() => pages.value[tab.value]);

function run(action: AdvancedAction | null | undefined): void {
  if (!action || action.disabledReason) return;
  game.dispatch('world-action', { name: action.name, args: [...action.args] });
}
</script>

<template>
  <section class="advanced-panels" aria-label="进阶玩法面板">
    <nav class="ap-tabs" aria-label="进阶玩法分类">
      <button
        v-for="item in tabs"
        :key="item.id"
        type="button"
        :class="{ on: tab === item.id }"
        :aria-pressed="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </nav>

    <p v-if="game.error" class="ap-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="ap-message ok" role="status">{{ game.notice }}</p>

    <div class="ap-page">
      <header class="ap-heading">
        <div>
          <h3>{{ activePage.title }}</h3>
          <p class="ap-note">{{ activePage.note }}</p>
        </div>
      </header>

      <dl v-if="activePage.facts.length" class="ap-facts">
        <template v-for="item in activePage.facts" :key="item.label">
          <dt>{{ item.label }}</dt>
          <dd>{{ item.value }}</dd>
        </template>
      </dl>

      <div v-if="activePage.empty" class="ap-empty">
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
            class="ap-button"
            type="button"
            :disabled="!!action.disabledReason"
            :title="action.disabledReason ?? action.hint"
            @click="run(action)"
          >
            {{ action.disabledReason ?? action.label }}
          </button>
          <small v-if="action.hint" class="ap-note">{{ action.hint }}</small>
        </div>
      </div>

      <section
        v-for="section in activePage.sections"
        :key="section.id"
        class="ap-section"
        :aria-labelledby="`ap-${activePage.id}-${section.id}`"
      >
        <div class="ap-section-head">
          <h4 :id="`ap-${activePage.id}-${section.id}`">{{ section.title }}</h4>
          <p v-if="section.note" class="ap-note">{{ section.note }}</p>
        </div>

        <div v-if="section.cards.length" class="ap-card-grid">
          <article v-for="card in section.cards" :key="`${section.id}:${card.id}`" class="ap-card">
            <div class="ap-card-title">
              <PlanBArt v-if="card.artKey" :art-key="card.artKey" :label="card.title" size="sm" />
              <b>{{ card.title }}</b>
              <span v-for="tag in card.tags ?? []" :key="tag" class="ap-tag">{{ tag }}</span>
            </div>
            <p v-if="card.description" class="ap-desc">{{ card.description }}</p>
            <dl v-if="card.facts?.length" class="ap-card-facts">
              <template v-for="item in card.facts" :key="item.label">
                <dt>{{ item.label }}</dt>
                <dd>{{ item.value }}</dd>
              </template>
            </dl>
            <button
              v-for="action in card.actions ?? []"
              :key="`${action.name}:${action.args.join(':')}`"
              class="ap-button ghost"
              :disabled="!!action.disabledReason"
              :title="action.disabledReason ?? action.hint"
              @click="run(action)"
            >
              {{ action.disabledReason ?? action.label }}
            </button>
            <button
              v-if="card.action"
              class="ap-button ghost"
              type="button"
              :disabled="!!card.action.disabledReason"
              :title="card.action.disabledReason ?? card.action.hint"
              @click="run(card.action)"
            >
              {{ card.action.disabledReason ?? card.action.label }}
            </button>
            <p v-else-if="card.unavailableReason" class="ap-unavailable">
              {{ card.unavailableReason }}
            </p>
          </article>
        </div>
        <p v-else class="ap-empty small">暂无记录。</p>
      </section>

      <p v-if="activePage.footerNote" class="ap-footer-note">{{ activePage.footerNote }}</p>
      <CelestialGallery v-if="tab === 'shinto'" />
    </div>
  </section>
</template>

<style scoped>
.advanced-panels {
  width: 100%;
  min-width: 0;
  color: var(--ink);
}
.advanced-panels button {
  font: inherit;
}
.ap-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: 1px solid var(--edge);
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.ap-tabs button {
  flex: 1 1 0;
  min-width: 0;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
  color: var(--muted);
  padding: 6px 12px;
  cursor: pointer;
}
.ap-tabs button.on {
  color: #fff;
  border-color: var(--jade-deep);
  background: var(--jade-deep);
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
  color: var(--jade-deep);
  letter-spacing: 3px;
}
.ap-heading p,
.ap-section p {
  margin: 4px 0 0;
}
.ap-note,
.ap-desc,
.ap-footer-note {
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.ap-facts,
.ap-card-facts {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 6px 12px;
  margin: 0 0 14px;
}
.ap-facts dt,
.ap-card-facts dt {
  color: var(--muted);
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
.ap-button {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--jade-deep);
  border-radius: 5px;
  background: var(--jade-deep);
  color: #fff;
  padding: 7px 10px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.ap-button.ghost {
  color: var(--jade-deep);
  background: transparent;
}
.ap-button:disabled {
  border-color: var(--edge);
  background: var(--paper2);
  color: var(--muted);
  cursor: not-allowed;
}
.ap-section {
  min-width: 0;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--edge);
}
.ap-section-head {
  margin-bottom: 10px;
}
.ap-card-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.ap-card {
  min-width: 0;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: #fffdf8;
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
  color: var(--jade-deep);
  overflow-wrap: anywhere;
}
.ap-tag {
  flex: none;
  border-radius: 4px;
  background: var(--paper2);
  color: var(--muted);
  padding: 0 6px;
  font-size: 11px;
}
.ap-card-facts {
  margin: 10px 0 0;
  font-size: 12px;
}
.ap-card .ap-button {
  margin-top: 10px;
}
.ap-unavailable {
  margin-top: 10px;
  border-radius: 5px;
  background: var(--paper2);
  color: var(--muted);
  padding: 7px 9px;
  font-size: 12px;
}
.ap-empty {
  border: 1px dashed var(--edge);
  border-radius: 7px;
  padding: 20px 14px;
  color: var(--muted);
  text-align: center;
  overflow-wrap: anywhere;
}
.ap-empty b {
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.ap-empty p {
  margin-bottom: 0;
}
.ap-empty.small {
  padding: 12px;
}
.ap-message {
  margin: 0 0 10px;
  border-radius: 5px;
  background: var(--paper2);
  padding: 7px 10px;
}
.ap-message.err {
  color: var(--cinnabar);
}
.ap-message.ok {
  color: var(--jade-deep);
}
.ap-footer-note {
  margin-top: 16px;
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
}
</style>
