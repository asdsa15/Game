<script setup lang="ts">
/**
 * 据点节点图（L3）：全景州境头图 + 当前州地点链 + 快捷动作胶囊。
 *
 * 与 `WorldMapPanel.vue` 分工不变：跨州迁徙仅经舆图弹层，「你在此处」只标在州级。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import { useModals } from '../stores/modals';
import SceneImage from './SceneImage.vue';
import {
  locationSceneKey,
  mapCanvasSceneKey,
  regionSceneKey,
  type SceneAssetKey,
} from '../scene-assets';
import {
  actionChips,
  buildNodes,
  commandOf,
  placesOfRegion,
  type LocationRow,
  type RouteRow,
} from '../base-node-map';

const game = useGame();
const modals = useModals();
const rows = <T,>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);
const locations = computed(() => rows<LocationRow>('LOCATIONS'));
const routes = computed(() => rows<RouteRow>('ROUTES'));
const regions = computed(() =>
  rows<{ id: string; name: string; danger: number; suggest: string; desc: string }>('REGIONS'),
);
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));

const currentRegion = computed(() => {
  const place = String(legacy.value.place ?? '');
  return regions.value.some((row) => row.id === place)
    ? place
    : (regions.value[0]?.id ?? 'qingyue');
});
const heroKey = computed<SceneAssetKey>(() => regionSceneKey(currentRegion.value) ?? 'dongtian');
const canvasKey = computed<SceneAssetKey | null>(() => mapCanvasSceneKey(currentRegion.value));
const regionRow = computed(
  () => regions.value.find((row) => row.id === currentRegion.value) ?? null,
);
const places = computed(() => placesOfRegion(locations.value, currentRegion.value));
const nodes = computed(() => buildNodes(places.value, routes.value));
const chips = computed(() => actionChips(places.value));

const kindLabels: Record<string, string> = {
  sect: '宗门',
  market: '坊市',
  village: '村落',
  cave: '洞府',
  dungeon_gate: '秘境',
  ruin: '遗迹',
  danger: '险地',
  spirit_land: '灵地',
};

const artOf = (place: { id: string; kind: string; art: string }): SceneAssetKey | null =>
  locationSceneKey(place);

const canAct = computed(() => game.phase === 'play');

function runKind(kind: string): void {
  if (!canAct.value) return;
  const command = commandOf(kind);
  if (!command) return;
  if (!(WORLD_ACTIONS as readonly string[]).includes(command.name)) return;
  game.dispatch('world-action', command);
}

function runPlace(action: { kind: string }): void {
  runKind(action.kind);
}

const availableChips = computed(() =>
  chips.value.filter((chip) => {
    const command = commandOf(chip.kind);
    return !!command && (WORLD_ACTIONS as readonly string[]).includes(command.name);
  }),
);
</script>

<template>
  <section class="base-map" aria-label="据点节点图" data-testid="base-node-map">
    <header class="bm-hero">
      <SceneImage :asset-key="heroKey" alt="" class="bm-hero-bg" aria-hidden="true" eager />
      <div class="bm-hero-scrim" aria-hidden="true" />
      <div class="bm-hero-main">
        <span class="bm-eyebrow">据点 · 洞府所在</span>
        <div class="bm-title-row">
          <h3 data-testid="base-node-map-region">{{ regionRow?.name ?? currentRegion }}</h3>
          <span class="bm-here" data-testid="base-node-map-here">
            你在：{{ regionRow?.name ?? currentRegion }}
          </span>
        </div>
        <p v-if="regionRow?.desc" class="bm-region-desc">{{ regionRow.desc }}</p>
        <p class="bm-meta">
          <span>危险度 {{ regionRow?.danger ?? 0 }}</span>
          <span>建议 {{ regionRow?.suggest ?? '—' }}</span>
          <span>{{ places.length }} 处节点</span>
        </p>
      </div>
      <button
        type="button"
        class="btn sm bm-map-btn"
        data-testid="base-open-worldmap"
        @click="modals.open('map')"
      >
        舆图切换 →
      </button>
    </header>

    <div class="bm-canvas-wrap">
      <SceneImage
        v-if="canvasKey"
        :asset-key="canvasKey"
        alt=""
        class="bm-canvas"
        aria-hidden="true"
      />
      <div class="bm-canvas-veil" aria-hidden="true" />
      <ol class="bm-nodes" data-testid="base-node-list">
        <li
          v-for="(node, index) in nodes"
          :key="node.id"
          class="bm-node"
          :class="{ 'has-next': node.next.length > 0 }"
          :data-testid="`base-node-${node.id}`"
        >
          <div class="bm-node-seal">
            <SceneImage v-if="artOf(node)" :asset-key="artOf(node)!" :alt="node.name" />
            <span v-else class="bm-node-seal-char" aria-hidden="true">{{
              node.name.slice(0, 1)
            }}</span>
            <span class="bm-node-index" aria-hidden="true">{{ index + 1 }}</span>
          </div>
          <div class="bm-node-body">
            <h4>
              <span class="bm-node-name">{{ node.name }}</span>
              <span class="bm-node-kind">{{ kindLabels[node.kind] ?? node.kind }}</span>
            </h4>
            <p class="bm-node-desc">{{ node.desc }}</p>
            <div v-if="node.actions.length" class="bm-node-actions">
              <button
                v-for="action in node.actions"
                :key="action.id"
                class="btn ghost sm"
                type="button"
                :data-testid="`base-node-act-${node.id}-${action.id}`"
                :disabled="!canAct"
                @click="runPlace(action)"
              >
                {{ action.label }}
              </button>
            </div>
          </div>
        </li>
      </ol>
    </div>

    <div class="bm-chips-block">
      <h4 class="bm-chips-title">此处可做</h4>
      <div v-if="availableChips.length" class="bm-chips" data-testid="base-node-actions">
        <button
          v-for="chip in availableChips"
          :key="chip.kind"
          class="wd-chip bm-chip"
          type="button"
          :data-testid="`base-act-${chip.kind}`"
          :title="`可在：${chip.places.join('、')}`"
          :disabled="!canAct"
          @click="runKind(chip.kind)"
        >
          {{ chip.label }}
        </button>
      </div>
      <p v-else class="note">此处暂无可做的动作。</p>
    </div>
  </section>
</template>

<style scoped>
.base-map {
  display: grid;
  gap: 10px;
  padding: 0 0 8px;
}
.bm-hero {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  width: 100%;
  min-height: 144px;
  padding: 14px 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 30%, var(--edge));
  border-radius: var(--radius-card);
  background: #1f2722;
  box-shadow: var(--shadow-1);
}
.bm-hero-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.bm-hero-bg :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 44%;
  opacity: 0.96;
}
.bm-hero-bg::after {
  display: none;
}
.bm-hero-scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    96deg,
    rgba(16, 22, 19, 0.84) 0%,
    rgba(16, 22, 19, 0.58) 44%,
    rgba(16, 22, 19, 0.14) 76%,
    rgba(16, 22, 19, 0.36) 100%
  );
}
.bm-hero-main {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 5px;
  min-width: 0;
  max-width: 560px;
}
.bm-eyebrow {
  color: rgba(240, 224, 186, 0.9);
  font-size: 11px;
  letter-spacing: 2px;
}
.bm-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.bm-hero h3 {
  margin: 0;
  color: #f8f3e8;
  font-family: var(--font-title);
  font-size: 23px;
  font-weight: 600;
  letter-spacing: 3px;
  line-height: 1.15;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.bm-here {
  padding: 2px 9px;
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--jade-deep);
  background: color-mix(in srgb, var(--paper) 90%, transparent);
  border: 1px solid color-mix(in srgb, var(--jade) 48%, transparent);
  border-radius: 999px;
  backdrop-filter: blur(6px);
}
.bm-region-desc {
  margin: 0;
  color: rgba(248, 243, 232, 0.88);
  font-size: 12px;
  line-height: 1.45;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}
.bm-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 2px 0 0;
}
.bm-meta span {
  padding: 1px 8px;
  border: 1px solid rgba(248, 243, 232, 0.28);
  border-radius: 999px;
  background: rgba(16, 22, 19, 0.42);
  color: rgba(248, 243, 232, 0.92);
  font-size: 11px;
  backdrop-filter: blur(4px);
}
.bm-map-btn {
  position: relative;
  z-index: 1;
  flex: none;
  min-height: 32px;
  padding: 4px 14px;
  border: 1px solid color-mix(in srgb, var(--gold) 58%, rgba(255, 255, 255, 0.4));
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 92%, transparent);
  color: var(--strong);
  backdrop-filter: blur(8px);
  white-space: nowrap;
}
.bm-map-btn:hover {
  border-color: var(--gold-bright, var(--gold));
  color: var(--jade-deep);
}
.bm-canvas-wrap {
  position: relative;
  overflow: hidden;
  padding: 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.bm-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: inherit;
  opacity: 0.48;
}
.bm-canvas :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
}
.bm-canvas-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 45%,
    color-mix(in srgb, var(--paper) 34%, transparent),
    color-mix(in srgb, var(--paper) 70%, transparent)
  );
}
.bm-nodes {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(228px, 1fr));
  grid-auto-rows: 1fr;
  gap: 10px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bm-node {
  position: relative;
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  align-items: start;
  gap: 9px;
  padding: 9px 10px;
  min-height: 92px;
  border: 1px solid color-mix(in srgb, var(--jade) 24%, var(--edge));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper) 90%, transparent);
  backdrop-filter: blur(4px);
}
.bm-node.has-next::after {
  content: '';
  position: absolute;
  top: 50%;
  right: -14px;
  width: 14px;
  border-top: 1.5px dashed color-mix(in srgb, var(--jade) 55%, transparent);
  pointer-events: none;
}
.bm-node-seal {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  border: 1.5px solid color-mix(in srgb, var(--jade) 55%, transparent);
  background: var(--paper2);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--jade) 10%, transparent);
}
.bm-node-seal :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
}
.bm-node-seal :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bm-node-seal-char {
  color: var(--jade-deep);
  font-family: var(--font-title);
  font-size: 18px;
  line-height: 1;
}
.bm-node-index {
  position: absolute;
  right: -2px;
  bottom: -2px;
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--jade-deep);
  color: var(--paper);
  font-size: 9.5px;
  font-weight: 600;
}
.bm-node-body {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
}
.bm-node-body h4 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin: 0;
  font-size: 13px;
  color: var(--strong);
}
.bm-node-name {
  min-width: 0;
}
.bm-node-kind {
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--jade-deep);
  font-size: 10.5px;
  letter-spacing: 0.5px;
}
.bm-node-desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 3px 0 0;
  font-size: 11.5px;
  color: var(--muted);
  line-height: 1.4;
}
.bm-node-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: auto;
  padding-top: 6px;
}
.bm-node-actions .btn {
  min-height: 25px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
}
.bm-chips-block {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 7px 11px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper2) 72%, transparent);
}
.bm-chips-title {
  margin: 0;
  flex: none;
  font-size: 12px;
  letter-spacing: 1.5px;
  color: var(--jade-deep);
}
.bm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bm-chip {
  min-height: 27px;
  border-radius: 999px;
  padding: 2px 11px;
  font-size: 12px;
}
@media (max-width: 720px) {
  .bm-hero {
    flex-direction: column;
    align-items: flex-start;
    min-height: 132px;
    padding: 12px;
  }
  .bm-canvas-wrap {
    padding: 8px;
  }
  .bm-nodes {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .bm-node.has-next::after {
    top: auto;
    right: auto;
    bottom: -8px;
    left: 31px;
    width: 0;
    height: 8px;
    border-top: 0;
    border-left: 1.5px dashed color-mix(in srgb, var(--jade) 55%, transparent);
  }
}
</style>
