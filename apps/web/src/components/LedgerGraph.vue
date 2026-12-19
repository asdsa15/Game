<script setup lang="ts">
/**
 * 恩怨簿（v1.2 F1，纯展示批）：从 `npcs` + `worldLedger` 只读生成关系网。
 * 零 RNG、零新存档字段、零新命令；边只来自真实因果明细，缺失时显示「暂无往来」。
 * 桌面端渲染 SVG 关系图（点节点看人物与真实往来，点连线看经过）；窄屏降级为列表。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { ledgerEntriesForActor, ledgerGraphView, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';

const emit = defineEmits<{ 'open-social': [] }>();

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const graph = computed(() => ledgerGraphView(legacy.value, CONTENT));
const selectedNodeId = ref('');
const selectedEdgeId = ref('');

const selectedNode = computed(
  () => graph.value.nodes.find((node) => node.id === selectedNodeId.value) ?? null,
);
const selectedEdge = computed(
  () => graph.value.edges.find((edge) => edge.id === selectedEdgeId.value) ?? null,
);

const nodeEntries = computed(() =>
  selectedNodeId.value
    ? ledgerEntriesForActor(legacy.value, selectedNodeId.value).map(
        (entry) => `${entry.year}年${entry.month}月 · ${entry.summary}`,
      )
    : [],
);

interface Placed {
  id: string;
  name: string;
  x: number;
  y: number;
  memorial: boolean;
  isSelf: boolean;
}

const placed = computed<Record<string, Placed>>(() => {
  const out: Record<string, Placed> = {
    self: {
      id: 'self',
      name: graph.value.self.name,
      x: 320,
      y: 200,
      memorial: false,
      isSelf: true,
    },
  };
  const nodes = graph.value.nodes;
  const count = Math.max(1, nodes.length);
  const radiusX = 230;
  const radiusY = 140;
  const startAngle = -Math.PI / 2 + (nodes.length === 2 ? Math.PI / 4 : 0);
  nodes.forEach((node, index) => {
    const angle = (Math.PI * 2 * index) / count + startAngle;
    out[node.id] = {
      id: node.id,
      name: node.name,
      x: 320 + Math.cos(angle) * radiusX,
      y: 200 + Math.sin(angle) * radiusY,
      memorial: node.memorial,
      isSelf: false,
    };
  });
  return out;
});

function edgePoints(
  from: string,
  to: string,
): { x1: number; y1: number; x2: number; y2: number } | null {
  const a = placed.value[from];
  const b = placed.value[to];
  if (!a || !b) return null;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

const edgeLines = computed(() =>
  graph.value.edges.flatMap((edge) => {
    const points = edgePoints(edge.from, edge.to);
    return points ? [{ edge, points }] : [];
  }),
);
const nodeList = computed(() => Object.values(placed.value));

function pickNode(id: string): void {
  selectedNodeId.value = selectedNodeId.value === id ? '' : id;
  selectedEdgeId.value = '';
}
function pickEdge(id: string): void {
  selectedEdgeId.value = selectedEdgeId.value === id ? '' : id;
  selectedNodeId.value = '';
}
</script>

<template>
  <section class="ledger-graph" data-testid="ledger-graph" aria-label="恩怨簿">
    <header class="lg-head">
      <div>
        <h3>恩怨簿</h3>
        <p>只记真实发生过的往来；点人物看旧事，点连线看过经过。</p>
      </div>
      <button type="button" class="btn ghost sm" @click="emit('open-social')">故人名册</button>
    </header>

    <p v-if="graph.empty" class="lg-empty">暂无往来</p>

    <template v-else>
      <div class="lg-stage">
        <svg class="lg-svg" viewBox="0 0 640 400" role="img" aria-label="恩怨关系网">
          <g class="lg-edges">
            <template v-for="line in edgeLines" :key="`hit-${line.edge.id}`">
              <line
                class="lg-edge-hit"
                :x1="line.points.x1"
                :y1="line.points.y1"
                :x2="line.points.x2"
                :y2="line.points.y2"
                @click="pickEdge(line.edge.id)"
              />
              <line
                class="lg-edge"
                :class="[`is-${line.edge.kind}`, { 'is-active': selectedEdgeId === line.edge.id }]"
                :data-testid="`ledger-edge-${line.edge.id}`"
                :x1="line.points.x1"
                :y1="line.points.y1"
                :x2="line.points.x2"
                :y2="line.points.y2"
                @click="pickEdge(line.edge.id)"
              />
            </template>
          </g>
          <g class="lg-nodes">
            <g
              v-for="node in nodeList"
              :key="node.id"
              class="lg-node"
              :class="{
                'is-self': node.isSelf,
                'is-memorial': node.memorial,
                'is-active': selectedNodeId === node.id,
              }"
              :data-testid="`ledger-node-${node.id}`"
              :transform="`translate(${node.x}, ${node.y})`"
              role="button"
              tabindex="0"
              @click="pickNode(node.id)"
              @keydown.enter="pickNode(node.id)"
            >
              <circle r="20" />
              <text y="4" text-anchor="middle">{{ node.name.slice(0, 1) }}</text>
              <text y="36" text-anchor="middle" class="lg-node-name">{{ node.name }}</text>
            </g>
          </g>
        </svg>

        <aside class="lg-detail" aria-live="polite">
          <template v-if="selectedNode">
            <div class="lg-detail-head">
              <span class="lg-avatar">
                <PlanBArt
                  :art-key="`npc_${selectedNode.id}`"
                  :label="selectedNode.name"
                  size="sm"
                />
              </span>
              <div>
                <b>{{ selectedNode.name }}</b>
                <small>
                  {{ selectedNode.memorial ? '已故 · 仅作追忆' : selectedNode.role }} · 好感
                  {{ selectedNode.fav }}
                </small>
              </div>
            </div>
            <p v-if="selectedNode.memorial" class="lg-note">此人已坐化，不可再发起新交互。</p>
            <ul v-if="nodeEntries.length" class="lg-entries">
              <li v-for="(line, index) in nodeEntries" :key="index">{{ line }}</li>
            </ul>
            <p v-else class="lg-note">暂无往来</p>
          </template>
          <template v-else-if="selectedEdge">
            <b>{{ selectedEdge.label }}</b>
            <p class="lg-note">
              {{ selectedEdge.lastYear }}年{{ selectedEdge.lastMonth }}月 · 共
              {{ selectedEdge.count }} 次
            </p>
            <p class="lg-entry-summary">{{ selectedEdge.summary }}</p>
          </template>
          <template v-else>
            <b>人物 {{ graph.nodes.length }} · 往来 {{ graph.edges.length }}</b>
            <p class="lg-note">点击图中的人物或连线查看真实经过。</p>
          </template>
        </aside>
      </div>

      <ul class="lg-list" aria-label="恩怨列表">
        <li v-for="edge in graph.edges" :key="`list-${edge.id}`">
          <b>{{ edge.label }}</b>
          <span>{{ edge.summary }}</span>
        </li>
        <li v-if="!graph.edges.length" class="lg-note">暂无往来</li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.ledger-graph {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
}
.lg-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.lg-head h3 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 2px;
}
.lg-head p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.lg-empty {
  margin: 0;
  padding: 14px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  color: var(--muted);
  font-size: 12.5px;
  text-align: center;
}
.lg-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 220px;
  gap: 10px;
  align-items: start;
}
.lg-svg {
  width: 100%;
  height: auto;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 55%, transparent);
}
.lg-edge-hit {
  stroke: transparent;
  stroke-width: 14;
  pointer-events: stroke;
  cursor: pointer;
}
.lg-edge {
  stroke: color-mix(in srgb, var(--muted) 55%, transparent);
  stroke-width: 2;
  pointer-events: stroke;
  cursor: pointer;
}
.lg-edge.is-trade {
  stroke: var(--gold);
}
.lg-edge.is-aid {
  stroke: var(--jade);
}
.lg-edge.is-broken {
  stroke: var(--cinnabar, #a33);
  stroke-dasharray: 5 4;
}
.lg-edge.is-competition {
  stroke: color-mix(in srgb, var(--gold) 55%, var(--jade));
}
.lg-edge.is-active {
  stroke-width: 4;
}
.lg-node {
  cursor: pointer;
}
.lg-node circle {
  fill: var(--paper2);
  stroke: var(--edge);
  stroke-width: 1.5;
}
.lg-node.is-self circle {
  fill: color-mix(in srgb, var(--gold) 22%, var(--panel-surface));
  stroke: var(--gold);
}
.lg-node.is-memorial circle {
  fill: color-mix(in srgb, var(--muted) 18%, var(--panel-surface));
  stroke-dasharray: 3 3;
}
.lg-node.is-active circle {
  stroke: var(--gold);
  stroke-width: 3;
}
.lg-node text {
  fill: var(--strong);
  font-size: 14px;
  pointer-events: none;
}
.lg-node .lg-node-name {
  fill: var(--ink);
  font-size: 11px;
}
.lg-detail {
  display: grid;
  gap: 6px;
  padding: 10px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 55%, transparent);
  font-size: 12px;
  line-height: 1.6;
}
.lg-detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lg-avatar {
  flex: none;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: 50%;
}
.lg-detail b {
  color: var(--strong);
}
.lg-detail small {
  display: block;
  color: var(--muted);
  font-size: 11px;
}
.lg-note {
  margin: 0;
  color: var(--muted);
}
.lg-entries {
  margin: 0;
  padding-left: 16px;
  color: var(--ink);
}
.lg-entry-summary {
  margin: 0;
  color: var(--ink);
}
.lg-list {
  display: none;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.lg-list li {
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  font-size: 12px;
}
.lg-list b {
  color: var(--strong);
}
.lg-list span {
  color: var(--muted);
}
@media (max-width: 760px) {
  .lg-stage {
    display: none;
  }
  .lg-list {
    display: grid;
  }
}
</style>
