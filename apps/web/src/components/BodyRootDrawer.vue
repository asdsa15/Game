<script setup lang="ts">
/**
 * 体质与灵根详情抽屉（P1 人物→道基增量）：
 * 点击人物页「体质」「灵根」格展开，不破坏默认 6 格属性紧凑外观。
 * 展示先天/已成后天体质、本命技切换、1 条追踪成体路线与灵根连招规则。
 */
import { computed } from 'vue';
import {
  BODY_NATAL_SPECS,
  ELEMENT_STARTER_SOURCES,
  bodySpecById,
  readBodyRootState,
  rootComboSpecOf,
  toLegacyView,
} from '@wendao/core';
import { useGame } from '../stores/game';

defineEmits<{ close: [] }>();

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const bodyState = computed(() => readBodyRootState(legacy.value));
const innateId = computed(() => String(legacy.value.body || 'plain'));
const activeSpec = computed(
  () => bodySpecById(bodyState.value.activeBodyId) ?? bodySpecById(innateId.value),
);
const rootSpec = computed(() => rootComboSpecOf(legacy.value.root));
const acquiredSpecs = computed(() => BODY_NATAL_SPECS.filter((row) => row.category === 'acquired'));
const canOperate = computed(() => game.phase === 'play');

function switchBody(id: string): void {
  if (!canOperate.value) return;
  game.dispatch('world-action', { name: 'do_body_switch', args: [id] });
}

function forgeBody(id: 'jade_marrow' | 'broken_sword_body'): void {
  if (!canOperate.value) return;
  game.dispatch('world-action', { name: 'do_body_forge', args: [id] });
}

function trackBody(id: 'jade_marrow' | 'broken_sword_body'): void {
  if (!canOperate.value) return;
  game.dispatch('world-action', { name: 'do_body_track', args: [id] });
}
</script>

<template>
  <section
    class="play-card body-root-drawer"
    data-testid="body-root-drawer"
    aria-label="体质与灵根详情"
  >
    <header class="br-head">
      <div>
        <span class="eyebrow">道基脉络</span>
        <h4>体质本命与灵根连招</h4>
      </div>
      <button type="button" class="btn ghost sm" @click="$emit('close')">收起</button>
    </header>

    <div v-if="activeSpec" class="br-block">
      <div class="br-row">
        <strong>当前主运：{{ activeSpec.name }}</strong>
        <span class="wd-badge jade">本命技 · {{ activeSpec.natalSkillName }}</span>
      </div>
      <p class="br-note">{{ activeSpec.summary }}；{{ activeSpec.desc }}</p>
      <p class="br-sub">代价：{{ activeSpec.costNote }}</p>
    </div>

    <div v-if="rootSpec" class="br-block">
      <div class="br-row">
        <strong>灵根连招：{{ rootSpec.name }}</strong>
        <span class="wd-badge gold">{{ rootSpec.short }}</span>
      </div>
      <p class="br-note">{{ rootSpec.desc }}</p>
    </div>

    <div class="br-block">
      <strong class="br-title">体质切换与后天成体</strong>
      <div class="br-switch-list">
        <button
          type="button"
          class="wd-chip"
          data-testid="body-switch-innate"
          :class="{ on: bodyState.activeBodyId === innateId }"
          :disabled="!canOperate"
          @click="switchBody(innateId)"
        >
          先天 · {{ bodySpecById(innateId)?.name ?? innateId }}
        </button>
        <button
          v-for="id in bodyState.acquiredBodies"
          :key="id"
          type="button"
          class="wd-chip"
          :data-testid="`body-switch-${id}`"
          :class="{ on: bodyState.activeBodyId === id }"
          :disabled="!canOperate"
          @click="switchBody(id)"
        >
          后天 · {{ bodySpecById(id)?.name ?? id }}
        </button>
      </div>
      <div class="br-forge-list">
        <div v-for="spec in acquiredSpecs" :key="spec.id" class="br-forge-item">
          <div>
            <b>{{ spec.name }}</b>
            <small>{{ spec.costNote }}</small>
          </div>
          <div class="br-forge-actions">
            <button
              v-if="
                !bodyState.acquiredBodies.includes(spec.id as 'jade_marrow' | 'broken_sword_body')
              "
              type="button"
              class="btn ghost sm"
              :data-testid="`body-forge-${spec.id}`"
              :disabled="!canOperate"
              @click="forgeBody(spec.id as 'jade_marrow' | 'broken_sword_body')"
            >
              炼服成体
            </button>
            <button
              v-if="bodyState.trackedBodyId !== spec.id"
              type="button"
              class="btn ghost sm"
              :data-testid="`body-track-${spec.id}`"
              :disabled="!canOperate"
              @click="trackBody(spec.id as 'jade_marrow' | 'broken_sword_body')"
            >
              追踪
            </button>
            <span v-else class="wd-badge jade">追踪中</span>
          </div>
        </div>
      </div>
    </div>

    <details class="br-sources">
      <summary>五行入门术法出处</summary>
      <ul>
        <li v-for="item in ELEMENT_STARTER_SOURCES" :key="item.el">
          <b>{{ item.skill }}</b>：{{ item.source }}
        </li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.body-root-drawer {
  display: grid;
  gap: 10px;
  border-color: color-mix(in srgb, var(--jade) 36%, var(--edge));
}
.br-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.br-head h4 {
  margin: 2px 0 0;
  font-size: 14px;
}
.br-block {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper2) 60%, transparent);
}
.br-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.br-note,
.br-sub {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--strong);
}
.br-sub {
  color: var(--muted);
}
.br-title {
  font-size: 12.5px;
}
.br-switch-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}
.br-forge-list {
  display: grid;
  gap: 6px;
  margin-top: 6px;
}
.br-forge-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px dashed var(--edge-faint);
}
.br-forge-item b {
  display: block;
  font-size: 12.5px;
}
.br-forge-item small {
  font-size: 11px;
  color: var(--muted);
}
.br-forge-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.br-sources {
  font-size: 12px;
  color: var(--muted);
}
.br-sources summary {
  cursor: pointer;
  color: var(--jade-deep);
  font-weight: 600;
}
.br-sources ul {
  margin: 6px 0 0;
  padding-left: 16px;
  display: grid;
  gap: 3px;
}
</style>
