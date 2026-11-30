<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent } from '@wendao/content';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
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
  { id: 'codex', label: '共鸣' },
  { id: 'spirits', label: '灵虫' },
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
    <header class="pb-heading">
      <div>
        <h3>仙途</h3>
        <p v-if="status">
          {{ status.season }}季 · {{ status.seasonText }} · 材料价
          {{ fmt(status.materialPrice * 100) }}%
        </p>
        <p v-else class="pb-note">道号、道痕、共鸣、灵虫与福地。</p>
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
      <header class="pb-section-head">
        <div>
          <h4>{{ active.title }}</h4>
          <p class="pb-note">{{ active.note }}</p>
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
  display: flex;
  flex-direction: column;
  gap: 14px;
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
  .pb-alignment {
    align-items: flex-start;
  }
}
</style>
