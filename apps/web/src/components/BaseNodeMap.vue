<script setup lang="ts">
/**
 * 据点节点图（L3）：「我在此州 → 这里有哪几处 → 这里能做什么」。
 *
 * 与 `WorldMapPanel.vue` 的分工（写进方案的拍板结论，避免两个组件抢同一职责）：
 * - 舆图弹层：跨州、迁州、看全图连线——仍然是唯一的移动入口；
 * - 本组件：只画当前所在州的地点链与动作 chips，**不提供迁州、不重画全图**。
 *
 * "你在此处"只标在**州**上：core 的 `state.place` 是 REGIONS.id，没有地点粒度的位置，
 * 不能把某处地点标成"你在此处"。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import { useModals } from '../stores/modals';
import SceneImage from './SceneImage.vue';
import { locationSceneKey, mapCanvasSceneKey, type SceneAssetKey } from '../scene-assets';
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

/** P0 批次七接线：本州舆图画布作节点区水墨底图（与据点页方案 205404 同一资产）。 */
const canvasKey = computed<SceneAssetKey | null>(() => mapCanvasSceneKey(currentRegion.value));

const currentRegion = computed(() => {
  const place = String(legacy.value.place ?? '');
  return regions.value.some((row) => row.id === place)
    ? place
    : (regions.value[0]?.id ?? 'qingyue');
});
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

/** 专图优先，无专图回退地点类型图（宗门/坊市/村落…），都没有才不出图。 */
const artOf = (place: { id: string; kind: string; art: string }): SceneAssetKey | null =>
  locationSceneKey(place);

const canAct = computed(() => game.phase === 'play');

/** 动作 → 既有 core 命令；命令不在白名单内不出按钮（不猜）。 */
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
    <header class="bm-head">
      <div class="bm-head-main">
        <span class="eyebrow">据点</span>
        <div class="bm-title-row">
          <h3 data-testid="base-node-map-region">{{ regionRow?.name ?? currentRegion }}</h3>
          <span class="bm-here" data-testid="base-node-map-here">
            你在：{{ regionRow?.name ?? currentRegion }}
          </span>
        </div>
        <p class="bm-meta">
          危险度 {{ regionRow?.danger ?? 0 }} · 建议 {{ regionRow?.suggest ?? '—' }} ·
          {{ places.length }} 处节点
        </p>
      </div>
      <button
        type="button"
        class="btn ghost sm bm-map-btn"
        data-testid="base-open-worldmap"
        @click="modals.open('map')"
      >
        舆图切换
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
      <div class="bm-chips-head">
        <h4 class="bm-chips-title">此处可做</h4>
        <p v-if="regionRow?.desc" class="bm-region-desc">{{ regionRow.desc }}</p>
      </div>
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
.bm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.bm-head-main {
  min-width: 0;
}
.bm-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.bm-head h3 {
  margin: 0;
  font-size: var(--fs-card);
  color: var(--strong);
  letter-spacing: 2px;
}
.bm-here {
  padding: 1px 8px;
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--jade) 42%, transparent);
  border-radius: 999px;
}
.bm-meta {
  margin: 2px 0 0;
  font-size: var(--fs-aux);
  color: var(--muted);
}
.bm-map-btn {
  flex: none;
}
/* 淡墨州画布 + 宣纸柔光遮罩，保证节点印记在桌面与移动端均清晰可读 */
.bm-canvas-wrap {
  position: relative;
  overflow: hidden;
  padding: 12px;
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
  opacity: 0.34;
}
.bm-canvas :deep(img) {
  object-position: center center;
}
.bm-canvas-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 45%,
    color-mix(in srgb, var(--paper) 45%, transparent),
    color-mix(in srgb, var(--paper) 78%, transparent)
  );
}
.bm-nodes {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  grid-auto-rows: 1fr;
  gap: 12px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bm-node {
  position: relative;
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  padding: 10px;
  min-height: 104px;
  border: 1px solid color-mix(in srgb, var(--jade) 24%, var(--edge));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(4px);
}
.bm-node.has-next::after {
  content: '';
  position: absolute;
  top: 50%;
  right: -18px;
  width: 18px;
  border-top: 1.5px dashed color-mix(in srgb, var(--jade) 55%, transparent);
  pointer-events: none;
}
.bm-node-seal {
  position: relative;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  overflow: hidden;
  border: 1.5px solid color-mix(in srgb, var(--jade) 55%, transparent);
  background: var(--paper2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--jade) 10%, transparent);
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
  font-size: 20px;
  line-height: 1;
}
.bm-node-index {
  position: absolute;
  right: -2px;
  bottom: -2px;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--jade-deep);
  color: var(--paper);
  font-size: 10px;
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
  gap: 6px;
  margin: 0;
  font-size: 13.5px;
  color: var(--strong);
}
.bm-node-name {
  min-width: 0;
}
.bm-node-kind {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--jade-deep);
  font-size: 11px;
  letter-spacing: 1px;
}
.bm-node-desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.45;
}
.bm-node-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding-top: 8px;
}
.bm-chips-block {
  display: grid;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper2) 65%, transparent);
}
.bm-chips-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
}
.bm-chips-title {
  margin: 0;
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--jade-deep);
}
.bm-region-desc {
  margin: 0;
  max-width: 60ch;
  font-size: 12px;
  color: var(--muted);
}
.bm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.bm-chip {
  border-radius: 999px;
  padding: 5px 12px;
}
@media (max-width: 720px) {
  .bm-canvas-wrap {
    padding: 8px;
  }
  .bm-nodes {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }
  .bm-node.has-next::after {
    top: auto;
    right: auto;
    bottom: -10px;
    left: 34px;
    width: 0;
    height: 10px;
    border-top: 0;
    border-left: 1.5px dashed color-mix(in srgb, var(--jade) 55%, transparent);
  }
}
</style>
