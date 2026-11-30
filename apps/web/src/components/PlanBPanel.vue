<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent } from '@wendao/content';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
import BrushStroke from './BrushStroke.vue';
import SeasonWeather from './SeasonWeather.vue';
import SvgOrnament from './SvgOrnament.vue';
import {
  buildPlanBPages,
  planBStatus,
  type PlanBAction,
  type PlanBPages,
} from './plan-b-panel-model';

type PanelTab = keyof PlanBPages;
const tabs: Array<{ id: PanelTab; label: string }> = [
  { id: 'titles', label: '道号' },
  { id: 'daotrace', label: '道痕' },
  { id: 'totems', label: '图腾' },
  { id: 'codex', label: '共鸣' },
  { id: 'spirits', label: '灵虫' },
  { id: 'spiritCombos', label: '连招' },
  { id: 'cave', label: '福地' },
];
const game = useGame();
const tab = ref<PanelTab>('titles');
const pages = computed(() => buildPlanBPages(game.state, runtimeContent));
const active = computed(() => pages.value[tab.value]);
const status = computed(() => (game.state ? planBStatus(game.state) : null));

function run(action: PlanBAction): void {
  if (action.disabledReason || game.phase !== 'play') return;
  game.dispatch('world-action', { name: action.name, args: [...action.args] });
}

function fmt(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}
</script>

<template>
  <section class="plan-b" aria-label="仙途面板">
    <SvgOrnament :name="tab === 'cave' ? 'corner_water' : 'corner_hui'" class="pb-corner" />
    <header class="pb-heading">
      <div>
        <h3>仙途</h3>
        <p v-if="status">
          <SeasonWeather :season="status.season" /> · {{ status.seasonText }} · 材料价
          {{ fmt(status.materialPrice * 100) }}%
        </p>
        <p v-else class="pb-note">道号、道痕、图腾、共鸣、灵虫、连招与福地。</p>
      </div>
      <div v-if="status" class="pb-alignment">
        <b>{{ status.alignment }}</b>
        <span>正魔轴 {{ status.alignmentAxis }}</span>
        <small v-if="status.endingHint">已现{{ status.endingHint }}结局之机</small>
      </div>
    </header>

    <nav class="pb-tabs" aria-label="仙途分类">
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

    <p v-if="game.error" class="pb-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="pb-message ok" role="status">{{ game.notice }}</p>
    <p v-if="game.phase !== 'play'" class="pb-message note">当前阶段不可操作仙途。</p>

    <div class="pb-page">
      <PlanBArt
        v-if="active.artKey"
        :art-key="active.artKey"
        :label="active.title"
        shape="banner"
        eager
      />
      <div v-if="active.artItems?.length" class="pb-art-gallery">
        <figure v-for="item in active.artItems" :key="item.artKey">
          <PlanBArt :art-key="item.artKey" :label="item.label" :shape="item.shape" eager />
          <figcaption>{{ item.label }}</figcaption>
        </figure>
      </div>
      <header class="pb-section-head">
        <div>
          <h4>{{ active.title }}</h4>
          <p class="pb-note">{{ active.note }}</p>
          <BrushStroke tone="ink" class="pb-brush" />
          <SvgOrnament name="divider_dots" class="pb-divider" />
        </div>
      </header>

      <dl v-if="active.facts.length" class="pb-facts">
        <template v-for="fact in active.facts" :key="fact.label">
          <dt>{{ fact.label }}</dt>
          <dd>{{ fact.value }}</dd>
        </template>
      </dl>

      <div v-if="active.actions.length" class="pb-actions">
        <button
          v-for="action in active.actions"
          :key="`${action.name}:${action.args.join(':')}`"
          class="pb-button"
          type="button"
          :disabled="game.phase !== 'play' || !!action.disabledReason"
          @click="run(action)"
        >
          {{ action.disabledReason ? `${action.label} · ${action.disabledReason}` : action.label }}
        </button>
      </div>

      <div v-if="active.empty" class="pb-empty">
        <b>{{ active.empty.title }}</b>
        <p>{{ active.empty.text }}</p>
      </div>

      <div v-else-if="active.cards.length" class="pb-cards">
        <article v-for="card in active.cards" :key="card.id" class="pb-card">
          <div class="pb-card-head">
            <div class="pb-card-title">
              <PlanBArt v-if="card.artKey" :art-key="card.artKey" :label="card.title" />
              <b>{{ card.title }}</b>
            </div>
            <div>
              <span v-for="tag in card.tags" :key="tag" class="pb-tag">{{ tag }}</span>
            </div>
          </div>
          <p v-if="card.description" class="pb-desc">{{ card.description }}</p>
          <dl v-if="card.facts.length" class="pb-card-facts">
            <template v-for="fact in card.facts" :key="fact.label">
              <dt>{{ fact.label }}</dt>
              <dd>{{ fact.value }}</dd>
            </template>
          </dl>
          <div v-if="card.actions.length" class="pb-card-actions">
            <button
              v-for="action in card.actions"
              :key="`${action.name}:${action.args.join(':')}`"
              class="pb-button ghost"
              type="button"
              :disabled="game.phase !== 'play' || !!action.disabledReason"
              :title="action.disabledReason"
              @click="run(action)"
            >
              {{ action.label }}
            </button>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.plan-b {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.pb-corner {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 30px;
  height: 30px;
  color: var(--gold);
  opacity: 0.55;
  pointer-events: none;
}
.pb-brush {
  width: min(220px, 70%);
  margin-top: 6px;
  opacity: 0.68;
}
.pb-divider {
  width: 92px;
  height: 12px;
  margin-top: 2px;
  color: var(--gold);
  opacity: 0.7;
}
.pb-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.pb-art-gallery {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(120px, 1fr);
  align-items: center;
  gap: 12px;
}
.pb-art-gallery figure {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0;
}
.pb-art-gallery figcaption {
  color: var(--ink-muted);
  font-size: 12px;
}
.pb-art-gallery :deep(.plan-b-art.is-square) {
  width: min(100%, 180px);
  height: auto;
  aspect-ratio: 1;
}
.pb-heading,
.pb-section-head,
.pb-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.pb-heading h3,
.pb-section-head h4 {
  margin: 0 0 4px;
  font-family: var(--font-title);
  font-weight: 600;
}
.pb-heading p,
.pb-section-head p {
  margin: 0;
}
.pb-alignment {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  color: var(--gold-dim);
}
.pb-alignment small {
  color: var(--ink-muted);
}
.pb-tabs,
.pb-actions,
.pb-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pb-tabs {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--edge-faint);
}
.pb-tabs button,
.pb-button {
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  padding: 7px 13px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.pb-tabs button.on,
.pb-button:not(.ghost) {
  background: var(--gold-dim);
  color: #171b17;
}
.pb-tabs button.on {
  border-color: var(--gold);
}
.pb-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.pb-message {
  margin: 0;
  padding: 8px 10px;
  border-left: 2px solid currentColor;
  background: var(--panel-raised);
}
.pb-facts,
.pb-card-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px 18px;
  margin: 0;
}
.pb-facts dt,
.pb-card-facts dt {
  color: var(--ink-muted);
  font-size: 12px;
}
.pb-facts dd,
.pb-card-facts dd {
  margin: 2px 0 0;
}
.pb-facts {
  padding: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
}
.pb-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px;
}
.pb-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.pb-card-head {
  flex-wrap: wrap;
}
.pb-card-title {
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.pb-card-title,
.pb-card-head > div {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.pb-tag {
  padding: 2px 6px;
  border: 1px solid var(--gold-dim);
  border-radius: 99px;
  color: var(--gold-dim);
  font-size: 11px;
}
.pb-desc,
.pb-note {
  color: var(--ink-muted);
  font-size: 12px;
}
.pb-desc {
  margin: 0;
}
.pb-card-actions {
  margin-top: auto;
  padding-top: 4px;
}
.pb-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--ink-muted);
}
.pb-empty p {
  margin-bottom: 0;
}
@media (max-width: 640px) {
  .pb-cards {
    grid-template-columns: 1fr;
  }
  .pb-heading {
    flex-direction: column;
  }
  .pb-art-gallery {
    grid-template-columns: 1fr;
  }
  .pb-art-gallery :deep(.plan-b-art.is-square) {
    width: 140px;
  }
  .pb-alignment {
    align-items: flex-start;
  }
}
</style>
