<script setup lang="ts">
/**
 * 据点节点图（P1 视觉标杆：左水墨地标舆图 56% + 右素笺实景详情卡 44%）：
 * 与 `WorldMapPanel.vue` 分工不变：跨州迁徙仅经舆图弹层，「你在此处」只标在州级。
 */
import { computed, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  WORLD_ACTIONS,
  getQuestInfo,
  localNewsOf,
  smallMattersFor,
  toLegacyView,
  worldFocusView,
  worldLedgerView,
} from '@wendao/core';
import { useGame } from '../stores/game';
import { useModals } from '../stores/modals';
import SceneImage from './SceneImage.vue';
import LandmarkPin from './LandmarkPin.vue';
import RegionLinkageCard from './RegionLinkageCard.vue';
import {
  locationSceneKey,
  mapCanvasSceneKey,
  regionSceneKey,
  sceneKey,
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
const canvasKey = computed<SceneAssetKey>(
  () => mapCanvasSceneKey(currentRegion.value) ?? 'dongtian',
);
const regionRow = computed(
  () => regions.value.find((row) => row.id === currentRegion.value) ?? null,
);
const places = computed(() => placesOfRegion(locations.value, currentRegion.value));
const nodes = computed(() => buildNodes(places.value, routes.value));
const chips = computed(() => actionChips(places.value));

const selectedId = ref('');
watch(
  nodes,
  (list) => {
    if (!list.some((n) => n.id === selectedId.value)) {
      selectedId.value = list[0]?.id ?? '';
    }
  },
  { immediate: true },
);
watch(currentRegion, () => {
  selectedId.value = '';
});

const selectedNode = computed(
  () => nodes.value.find((n) => n.id === selectedId.value) ?? nodes.value[0] ?? null,
);

const selectedSceneKey = computed<SceneAssetKey>(() => {
  if (selectedNode.value) {
    const k = locationSceneKey(selectedNode.value);
    if (k) return k;
  }
  return regionSceneKey(currentRegion.value) ?? 'dongtian';
});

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

/** 预设古印坐标（百分比），使节点自然分布在水墨州域底图上且不重叠（最多 10 处）。 */
const PIN_SLOTS: readonly { x: number; y: number }[] = [
  { x: 18, y: 26 },
  { x: 42, y: 22 },
  { x: 66, y: 26 },
  { x: 85, y: 38 },
  { x: 26, y: 52 },
  { x: 50, y: 48 },
  { x: 74, y: 54 },
  { x: 16, y: 78 },
  { x: 40, y: 76 },
  { x: 64, y: 80 },
  { x: 86, y: 76 },
];

function pinPos(index: number): { x: number; y: number } {
  return PIN_SLOTS[index % PIN_SLOTS.length]!;
}

/**
 * 事件徽点：只显示内容层**真实存在**的委托（叙事禁虚构）。
 *
 * 旧实现把 P2/P3 的「北原断剑 / 归墟水患」写死在组件里，内容层并无对应
 * 委托，玩家会看到永远做不完的假任务。改为按委托 giver 匹配地点，
 * 未领取的委托才挂徽点。
 */
const pendingQuests = computed(() => {
  if (!game.state) return [];
  return getQuestInfo(game.state, CONTENT).filter((quest) => !quest.claimed);
});

const focusMarkers = computed(() => (game.state ? worldFocusView(legacy.value).markers : []));
const regionLedger = computed(() => {
  if (!game.state) return { lines: [] as string[], lastYear: 0, lastMonth: 0 };
  return (
    worldLedgerView(legacy.value).regions[currentRegion.value] ?? {
      lines: [],
      lastYear: 0,
      lastMonth: 0,
    }
  );
});
const nodeMarkers = computed(() =>
  focusMarkers.value.filter((marker) => marker.region === currentRegion.value),
);
const localNews = computed(() =>
  game.state && selectedNode.value
    ? localNewsOf(legacy.value, CONTENT, selectedNode.value.id)
    : null,
);
const smallMatters = computed(() =>
  game.state && selectedNode.value
    ? smallMattersFor(legacy.value, CONTENT, selectedNode.value.id)
    : [],
);

function runSmallMatter(matterId: string, optionId: string): void {
  if (!canAct.value) return;
  if (!(WORLD_ACTIONS as readonly string[]).includes('do_smallmatter')) return;
  game.dispatch('world-action', { name: 'do_smallmatter', args: [matterId, optionId] });
}
const selectedMarkers = computed(() =>
  nodeMarkers.value.filter(
    (marker) => !selectedNode.value || marker.place === selectedNode.value.id,
  ),
);

interface NodeTodo {
  id: string;
  title: string;
  source: 'quest' | 'marker';
}

function todosOf(node: { id: string; name: string }): NodeTodo[] {
  const quests = pendingQuests.value
    .filter((quest) => quest.giver && (quest.giver === node.name || quest.giver === node.id))
    .map((quest) => ({
      id: `quest:${quest.id}`,
      title: quest.name,
      source: 'quest' as const,
    }));
  const markers = nodeMarkers.value
    .filter((item) => item.place === node.id)
    .map((item) => ({
      id: `marker:${item.kind}:${item.place}`,
      title: item.title,
      source: 'marker' as const,
    }));
  return [...quests, ...markers];
}

const selectedTodos = computed(() =>
  selectedNode.value ? todosOf(selectedNode.value) : ([] as NodeTodo[]),
);

function eventBadgeOf(node: { id: string; name: string }): string | null {
  const todos = todosOf(node);
  if (!todos.length) return null;
  return todos.length === 1 ? todos[0]!.title : `${todos.length} 项待办`;
}

const canAct = computed(() => game.phase === 'play');

function runKind(kind: string): void {
  if (!canAct.value) return;
  const command = commandOf(kind);
  if (!command) return;
  if (!(WORLD_ACTIONS as readonly string[]).includes(command.name)) return;
  game.dispatch('world-action', command);
}

const availableChips = computed(() =>
  chips.value.filter((chip) => {
    const command = commandOf(chip.kind);
    return !!command && (WORLD_ACTIONS as readonly string[]).includes(command.name);
  }),
);

const detailActions = computed(() => {
  const nodeActs = (selectedNode.value?.actions ?? []).filter((act) => {
    const cmd = commandOf(act.kind);
    return !!cmd && (WORLD_ACTIONS as readonly string[]).includes(cmd.name);
  });
  return nodeActs.length ? nodeActs : availableChips.value.slice(0, 3);
});
</script>

<template>
  <section class="base-map" aria-label="据点节点图" data-testid="base-node-map">
    <header class="bm-head">
      <div class="bm-head-left">
        <span class="bm-eyebrow">州域据点</span>
        <h3 data-testid="base-node-map-region">{{ regionRow?.name ?? currentRegion }}</h3>
        <span class="bm-here" data-testid="base-node-map-here">
          你在：{{ regionRow?.name ?? currentRegion }}
        </span>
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

    <div class="bm-split">
      <div class="bm-map-pane">
        <SceneImage :asset-key="canvasKey" alt="" class="bm-canvas" aria-hidden="true" eager />
        <div class="bm-canvas-veil" aria-hidden="true" />
        <ol class="bm-pin-list" data-testid="base-node-list">
          <li v-for="(node, index) in nodes" :key="node.id" class="bm-pin-item">
            <LandmarkPin
              :id="node.id"
              :name="node.name"
              :kind="node.kind"
              :selected="selectedNode?.id === node.id"
              :x="pinPos(index).x"
              :y="pinPos(index).y"
              :event-badge="eventBadgeOf(node)"
              @select="selectedId = $event"
            />
          </li>
        </ol>
      </div>

      <article v-if="selectedNode" class="bm-detail-card" aria-label="地点实景详情">
        <div class="bm-scene-frame" :key="selectedNode.id">
          <SceneImage :asset-key="selectedSceneKey" :alt="selectedNode.name" eager />
        </div>
        <div class="bm-detail-body">
          <div class="bm-detail-head">
            <h4>{{ selectedNode.name }}</h4>
            <span class="bm-node-kind">{{
              kindLabels[selectedNode.kind] ?? selectedNode.kind
            }}</span>
          </div>
          <p class="bm-detail-meta">
            <span>{{ regionRow?.name ?? currentRegion }}</span>
            <span>危险度 {{ regionRow?.danger ?? 0 }}</span>
            <span>建议 {{ regionRow?.suggest ?? '—' }}</span>
          </p>
          <p class="bm-detail-desc">{{ selectedNode.desc }}</p>
          <div class="bm-chips-block">
            <span class="bm-chips-title">此处可做</span>
            <div v-if="detailActions.length" class="bm-chips" data-testid="base-node-actions">
              <button
                v-for="act in detailActions"
                :key="act.id"
                class="wd-chip bm-chip"
                type="button"
                :data-testid="`base-act-${act.kind}`"
                :disabled="!canAct"
                @click="runKind(act.kind)"
              >
                {{ act.label }}
              </button>
            </div>
            <span v-else class="note">此处暂无可做的动作。</span>
          </div>
          <p v-if="selectedTodos.length === 1" class="bm-todo-single" data-testid="base-todo-list">
            <span>待办</span>{{ selectedTodos[0]!.title }}
          </p>
          <details
            v-else-if="selectedTodos.length > 1"
            class="bm-todo-multi"
            data-testid="base-todo-list"
          >
            <summary>待办 {{ selectedTodos.length }} 项</summary>
            <ul>
              <li v-for="todo in selectedTodos" :key="todo.id">{{ todo.title }}</li>
            </ul>
          </details>
          <p v-if="localNews" class="bm-local-news" data-testid="base-local-news">
            <span>地方消息</span>{{ localNews.text }}
          </p>
          <section
            v-if="smallMatters.length"
            class="bm-small-matters"
            aria-label="此处小事"
            data-testid="base-small-matters"
          >
            <article
              v-for="matter in smallMatters"
              :key="matter.id"
              class="bm-matter"
              :data-testid="`small-matter-${matter.id}`"
            >
              <header>
                <b>{{ matter.title }}</b>
                <span v-if="matter.done" class="wd-badge ink">今年已了</span>
              </header>
              <SceneImage
                v-if="matter.art && sceneKey(matter.art)"
                :asset-key="sceneKey(matter.art)!"
                :alt="matter.title"
                class="bm-matter-art"
              />
              <p>{{ matter.desc }}</p>
              <div class="bm-matter-options">
                <button
                  v-for="option in matter.options"
                  :key="option.id"
                  type="button"
                  class="wd-chip bm-chip"
                  :disabled="!option.available"
                  :title="option.reason || option.hint"
                  :data-testid="`small-matter-${matter.id}-${option.id}`"
                  @click="runSmallMatter(matter.id, option.id)"
                >
                  {{ option.label }}
                </button>
              </div>
            </article>
          </section>
          <div
            v-if="selectedMarkers.length || regionLedger.lines.length"
            class="bm-world-note"
            data-testid="base-world-note"
          >
            <span class="bm-chips-title">州域异动</span>
            <p
              v-for="marker in selectedMarkers"
              :key="marker.kind + marker.place"
              class="bm-world-line is-live"
              :title="marker.note"
            >
              <b>{{ marker.title }}</b> · {{ marker.note }}
            </p>
            <p
              v-if="regionLedger.lines.length"
              class="bm-world-line"
              :title="regionLedger.lines[regionLedger.lines.length - 1]"
            >
              近闻：{{ regionLedger.lines[regionLedger.lines.length - 1] }}
            </p>
          </div>
          <RegionLinkageCard :region="currentRegion" />
        </div>
      </article>
    </div>
    <details class="bm-directory" data-testid="base-node-directory">
      <summary>地名录 · {{ nodes.length }} 处</summary>
      <div class="bm-directory-list">
        <button
          v-for="node in nodes"
          :key="node.id"
          type="button"
          class="wd-chip bm-chip"
          :class="{ on: selectedNode?.id === node.id }"
          :aria-pressed="selectedNode?.id === node.id"
          :data-testid="`base-dir-${node.id}`"
          @click="selectedId = node.id"
        >
          {{ node.name }}
        </button>
      </div>
    </details>
  </section>
</template>

<style scoped>
.base-map {
  display: grid;
  gap: 0;
}
.bm-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--edge-faint);
  background: color-mix(in srgb, var(--paper2) 64%, transparent);
}
.bm-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.bm-eyebrow {
  font-size: 11px;
  letter-spacing: 1.5px;
  color: var(--jade-deep);
  font-weight: 600;
}
.bm-head h3 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 19px;
  color: var(--strong);
  letter-spacing: 2px;
}
.bm-here {
  padding: 2px 9px;
  font-size: 11px;
  color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper));
  border: 1px solid color-mix(in srgb, var(--jade) 36%, transparent);
  border-radius: 999px;
}
.bm-meta-pill {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--edge-faint);
  background: var(--paper);
  color: var(--muted);
  font-size: 11px;
}
.bm-map-btn {
  min-height: 28px;
  padding: 3px 12px;
  border-radius: 999px;
}
.bm-split {
  display: grid;
  grid-template-columns: minmax(0, 64fr) minmax(0, 36fr);
  min-height: 332px;
}
.bm-map-pane {
  position: relative;
  min-height: 332px;
  overflow: hidden;
  border-right: 1px solid var(--edge-faint);
  background: var(--paper2);
}
.bm-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  opacity: 0.56;
}
.bm-canvas :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bm-canvas-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 45%,
    color-mix(in srgb, var(--paper) 18%, transparent),
    color-mix(in srgb, var(--paper) 58%, transparent)
  );
}
.bm-pin-list {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  min-height: 332px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bm-pin-item {
  list-style: none;
}
.bm-detail-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  background: var(--paper);
}
.bm-scene-frame {
  width: 100%;
  aspect-ratio: 16 / 6;
  max-height: 120px;
  overflow: hidden;
  border-radius: var(--radius-card);
  border: 1px solid var(--edge-faint);
  background: var(--paper2);
  animation: bm-scene-in 180ms ease;
}
@keyframes bm-scene-in {
  from {
    opacity: 0;
    transform: translateX(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
.bm-scene-frame :deep(.scene-image),
.bm-scene-frame :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bm-detail-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
}
.bm-detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bm-detail-head h4 {
  margin: 0;
  font-size: 16px;
  color: var(--strong);
}
.bm-node-kind {
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--jade-deep);
  font-size: 11px;
}
.bm-detail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin: 0;
  color: var(--muted);
  font-size: 11px;
}
.bm-detail-meta span {
  padding: 1px 7px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
}
.bm-todo-single {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 6px 9px;
  border-left: 2px solid var(--cinnabar);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar) 6%, var(--paper2));
  color: var(--ink);
  font-size: 12px;
}
.bm-todo-single span {
  color: var(--cinnabar);
  font-weight: 600;
}
.bm-todo-multi {
  padding: 6px 9px;
  border-left: 2px solid var(--cinnabar);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar) 6%, var(--paper2));
  color: var(--ink);
  font-size: 12px;
}
.bm-todo-multi summary {
  cursor: pointer;
  color: var(--cinnabar);
  font-weight: 600;
}
.bm-todo-multi ul {
  display: grid;
  gap: 2px;
  margin: 4px 0 0;
  padding-left: 18px;
}
.bm-detail-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--muted);
}
.bm-chips-block {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: 0;
  padding-top: 8px;
  border-top: 1px solid var(--edge-faint);
}
.bm-chips-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--jade-deep);
}
.bm-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bm-chip {
  min-height: 28px;
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 12px;
}
.bm-local-news {
  margin: 0;
  padding: 7px 10px;
  border-left: 2px solid var(--jade);
  background: color-mix(in srgb, var(--jade) 7%, var(--paper2));
  color: var(--ink);
  font-size: 12px;
  line-height: 1.6;
}
.bm-local-news span {
  margin-right: 6px;
  color: var(--jade-deep, var(--jade));
  font-weight: 600;
}
.bm-small-matters {
  display: grid;
  gap: 8px;
}
.bm-matter {
  display: grid;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 5%, var(--paper2));
}
.bm-matter :deep(.bm-matter-art) {
  width: 100%;
  aspect-ratio: 16 / 6;
  max-height: 72px;
  border-radius: var(--radius-soft);
  overflow: hidden;
}
.bm-matter header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
.bm-matter p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.55;
}
.bm-matter-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bm-world-note {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px dashed color-mix(in srgb, var(--gold) 42%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 7%, var(--paper2));
}
.bm-world-line {
  margin: 0;
  color: var(--ink);
  font-size: 12px;
  line-height: 1.55;
}
.bm-world-line.is-live b {
  color: var(--strong);
}
.bm-directory {
  padding: 6px 14px;
  border-top: 1px solid var(--edge-faint);
  background: color-mix(in srgb, var(--paper2) 56%, transparent);
  font-size: 12px;
}
.bm-directory summary {
  cursor: pointer;
  color: var(--jade-deep);
  font-weight: 600;
}
.bm-directory-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
@media (max-width: 820px) {
  .bm-split {
    grid-template-columns: minmax(0, 1fr);
  }
  .bm-scene-frame {
    aspect-ratio: 16 / 8;
    max-height: 180px;
  }
  .bm-map-pane {
    min-height: 250px;
    border-right: 0;
    border-bottom: 1px solid var(--edge-faint);
  }
  .bm-pin-list {
    min-height: 250px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .bm-scene-frame {
    animation: none;
  }
}
</style>
