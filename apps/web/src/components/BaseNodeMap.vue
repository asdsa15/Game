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
import SceneImage from './SceneImage.vue';
import { locationSceneKey, type SceneAssetKey } from '../scene-assets';
import {
  actionChips,
  buildNodes,
  commandOf,
  placesOfRegion,
  type LocationRow,
  type RouteRow,
} from '../base-node-map';

const game = useGame();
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
      <div>
        <span class="eyebrow">据点</span>
        <h3 data-testid="base-node-map-region">
          {{ regionRow?.name ?? currentRegion }}
          <span class="bm-here" data-testid="base-node-map-here">你在此处</span>
        </h3>
        <p class="bm-meta">
          危险度 {{ regionRow?.danger ?? 0 }} · 建议 {{ regionRow?.suggest ?? '—' }} ·
          {{ places.length }} 处可去
        </p>
        <!-- S50：描述收进头行副行，限 60ch，不再独占一条横向空 band。 -->
        <p v-if="regionRow?.desc" class="bm-region-desc">{{ regionRow.desc }}</p>
      </div>
    </header>

    <ol class="bm-nodes" data-testid="base-node-list">
      <li
        v-for="(node, index) in nodes"
        :key="node.id"
        class="bm-node"
        :data-testid="`base-node-${node.id}`"
      >
        <span class="bm-node-index" aria-hidden="true">{{ index + 1 }}</span>
        <div class="bm-node-art">
          <SceneImage v-if="artOf(node)" :asset-key="artOf(node)!" :alt="node.name" />
        </div>
        <div class="bm-node-body">
          <h4>
            {{ node.name
            }}<span class="bm-node-kind">{{ kindLabels[node.kind] ?? node.kind }}</span>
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
        <span v-if="node.next.length" class="bm-node-link" aria-hidden="true">→</span>
      </li>
    </ol>

    <div class="bm-chips-block">
      <h4 class="bm-chips-title">此处可做</h4>
      <div v-if="availableChips.length" class="bm-chips" data-testid="base-node-actions">
        <button
          v-for="chip in availableChips"
          :key="chip.kind"
          class="wd-chip"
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
  gap: 6px;
  padding: 0 0 8px;
}
.bm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.bm-head h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: var(--fs-card);
  color: var(--strong);
  letter-spacing: 2px;
}
.bm-here {
  padding: 1px 7px;
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--cinnabar);
  border: 1px solid color-mix(in srgb, var(--cinnabar) 45%, transparent);
  border-radius: 999px;
}
.bm-meta,
.bm-region-desc {
  margin: 0;
  font-size: var(--fs-aux);
  color: var(--muted);
}
.bm-region-desc {
  max-width: 60ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bm-nodes {
  display: grid;
  /* G1：auto-fill 340 上限，1917 下并排 4 张而非 2 张 675 宽卡。 */
  grid-template-columns: repeat(auto-fill, minmax(240px, 340px));
  justify-content: start;
  grid-auto-rows: 1fr;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bm-node {
  position: relative;
  display: grid;
  grid-template-columns: 20px 76px minmax(0, 1fr);
  align-items: stretch;
  gap: 8px;
  padding: 8px;
  min-height: 108px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper2) 60%, transparent);
}
.bm-node-index {
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--muted);
  text-align: center;
  padding-top: 2px;
}
.bm-node-art {
  height: 100%;
  min-height: 76px;
  border-radius: calc(var(--radius-card) - 2px);
  overflow: hidden;
  border: 1px solid var(--edge-faint);
}
.bm-node-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bm-node-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.bm-node-body h4 {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  color: var(--strong);
}
.bm-node-kind {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 10%, transparent);
  color: var(--jade-deep);
  font-size: 11px;
  letter-spacing: 1px;
}
.bm-node-desc {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.5;
}
.bm-node-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding-top: 6px;
}
.bm-node-link {
  position: absolute;
  right: -1px;
  bottom: -9px;
  font-size: 12px;
  color: var(--jade-deep);
}
.bm-chips-block {
  display: grid;
  gap: 6px;
}
.bm-chips-title {
  margin: 0;
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--muted);
}
.bm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
@media (max-width: 720px) {
  .bm-node {
    grid-template-columns: 20px minmax(0, 1fr);
  }
  .bm-node-art {
    display: none;
  }
}
/* S45/G1：多列化已并入 .bm-nodes 基础 auto-fill；≥1440 仅隐藏纵向连接箭头。 */
@media (min-width: 1440px) {
  .bm-node-link {
    display: none;
  }
}
</style>
