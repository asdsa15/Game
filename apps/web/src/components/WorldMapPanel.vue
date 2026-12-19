<script setup lang="ts">
/**
 * 世界舆图（方案 B · F4 方案 a：行事页内嵌弹层，不动 21 个子页签）。
 *
 * 只做呈现与入口聚合：
 * - 州 / 地点 / 路线全部读内容表（`LOCATIONS` / `ROUTES` / `REGIONS`），视图不写规则；
 * - 地点动作只映射到既有 core 命令（`do_xing` / `do_rest` / `do_meetnp` / `do_ruinsearch` / `start-combat`）；
 * - 迁州走既有 `do_travel`，境界门槛仍由 core 判定，这里只把它的 notice 显示出来。
 *
 * 所有交互用 `data-testid`（AGENTS.md 六、：禁止用可见文案做定位）。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, seasonOf, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from './SceneImage.vue';
import SeasonWeather from './SeasonWeather.vue';
import { SCENE_ASSETS, regionSceneKey, type SceneAssetKey } from '../scene-assets';

const emit = defineEmits<{ close: [] }>();

interface LocationAction {
  id: string;
  label: string;
  kind: string;
}
interface LocationRow {
  id: string;
  name: string;
  kind: string;
  region: string;
  desc: string;
  art: string;
  actions: LocationAction[];
}
interface RouteRow {
  id: string;
  from: string;
  to: string;
  days: number;
  needRealm: number;
  desc: string;
}
interface RegionRow {
  id: string;
  name: string;
  danger: number;
  suggest: string;
  desc: string;
}

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const rows = <T,>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);

const regions = computed(() => rows<RegionRow>('REGIONS'));
const locations = computed(() => rows<LocationRow>('LOCATIONS'));
const routes = computed(() => rows<RouteRow>('ROUTES'));
const realms = computed(() => rows<{ name: string }>('XIAN_REALMS'));
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const cultivation = computed(() => record(game.state?.domains.cultivate));
const realmIndex = computed(() => num(cultivation.value.xRealm));
const realmName = computed(() => String(realms.value[realmIndex.value]?.name ?? '凡人'));

/** 当前所在州：`state.place` 由 core 维护，这里只读。 */
const currentRegion = computed(() => {
  const place = String(legacy.value.place ?? '');
  return regions.value.some((row) => row.id === place) ? place : 'qingyue';
});
const seasonName = computed(() => (game.state ? seasonOf(game.state.meta) : '春'));
const selected = ref(currentRegion.value);
const travelNotice = ref('');
const selectedRegionScene = computed<SceneAssetKey | null>(() => regionSceneKey(selected.value));
const regionHasHotspot = (regionId: string): boolean =>
  locations.value.some(
    (row) =>
      row.region === regionId &&
      (row.kind === 'dungeon_gate' || row.kind === 'ruin' || row.kind === 'spirit_land'),
  );

/** 舆图节点坐标（纯表现层：与内容表无关，换图只改这里）。 */
const REGION_POINTS: Record<string, { x: number; y: number }> = {
  beiyuan: { x: 44, y: 16 },
  qingyue: { x: 76, y: 41 },
  zhongzhou: { x: 50, y: 48 },
  xisha: { x: 20, y: 55 },
  nanyue: { x: 52, y: 79 },
};
const KIND_LABELS: Record<string, string> = {
  sect: '宗门',
  market: '坊市',
  village: '村落',
  cave: '洞府',
  dungeon_gate: '秘境',
  ruin: '遗迹',
  danger: '险地',
  spirit_land: '灵地',
};

const regionOf = (locationId: string): string =>
  locations.value.find((row) => row.id === locationId)?.region ?? '';
const regionName = (id: string): string => regions.value.find((row) => row.id === id)?.name ?? id;
const regionRow = computed(
  () => regions.value.find((row) => row.id === selected.value) ?? regions.value[0],
);
const regionPlaces = computed(() => locations.value.filter((row) => row.region === selected.value));
const regionRoutes = computed(() =>
  routes.value.filter(
    (row) => regionOf(row.from) === selected.value && regionOf(row.to) === selected.value,
  ),
);
/** 一端在本州的路线：跨州官道，与舆图连线对应。 */
const outboundRoutes = computed(() =>
  routes.value.filter((row) => {
    const from = regionOf(row.from);
    const to = regionOf(row.to);
    return from !== to && (from === selected.value || to === selected.value);
  }),
);
const crossRoutes = computed(() =>
  routes.value.filter((row) => regionOf(row.from) !== regionOf(row.to)),
);

/** 州际连线：同一组州只画一条，按最短行程定粗细。 */
const links = computed(() => {
  const byPair = new Map<string, { a: string; b: string; days: number; needRealm: number }>();
  for (const route of crossRoutes.value) {
    const a = regionOf(route.from);
    const b = regionOf(route.to);
    if (!REGION_POINTS[a] || !REGION_POINTS[b]) continue;
    const key = [a, b].sort().join('|');
    const previous = byPair.get(key);
    if (!previous || num(route.days) < previous.days) {
      byPair.set(key, { a, b, days: num(route.days), needRealm: num(route.needRealm) });
    }
  }
  return [...byPair.values()].map((link) => ({
    ...link,
    from: REGION_POINTS[link.a]!,
    to: REGION_POINTS[link.b]!,
  }));
});

const sceneKeyOf = (art: string): SceneAssetKey | null =>
  Object.hasOwn(SCENE_ASSETS, art) ? (art as SceneAssetKey) : null;

function selectRegion(id: string): void {
  selected.value = id;
  travelNotice.value = '';
}

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}

const travelBlocked = computed(() => selected.value === currentRegion.value);

function travel(): void {
  if (travelBlocked.value || game.phase !== 'play') return;
  const before = currentRegion.value;
  travelNotice.value = '';
  game.dispatch('world-action', { name: 'do_travel', args: [selected.value] });
  if (currentRegion.value !== before) {
    travelNotice.value = `已迁往${regionName(selected.value)}`;
    emit('close');
    return;
  }
  travelNotice.value = game.notice || '未能前往，请先查验境界';
}

/** 地点动作 → 既有命令；动完即收起舆图，让玩家看到结算与提示。 */
function run(action: LocationAction): void {
  if (game.phase !== 'play') return;
  if (action.kind === 'combat') {
    game.dispatch('start-combat');
    emit('close');
    return;
  }
  const command =
    action.kind === 'explore'
      ? { name: 'do_xing', args: ['wild'] }
      : action.kind === 'market'
        ? { name: 'do_xing', args: ['market'] }
        : action.kind === 'rest'
          ? { name: 'do_rest', args: [1] }
          : action.kind === 'meet'
            ? { name: 'do_meetnp', args: [] }
            : action.kind === 'ruinsearch'
              ? { name: 'do_ruinsearch', args: [] }
              : null;
  if (!command) return;
  game.dispatch('world-action', command);
  emit('close');
}

const routeLabel = (route: RouteRow): string => {
  const from = locations.value.find((row) => row.id === route.from)?.name ?? route.from;
  const to = locations.value.find((row) => row.id === route.to)?.name ?? route.to;
  return `${from} → ${to}`;
};
const routeLocked = (route: RouteRow): boolean => num(route.needRealm) > realmIndex.value;
const strokeWidth = (days: number): number => Math.min(3, 0.8 + days / 12);
</script>

<template>
  <div class="world-map" data-testid="world-map">
    <figure class="map-figure">
      <SceneImage asset-key="front_world_map" alt="九州舆图" eager />
      <SeasonWeather :season="seasonName" ambient class="map-particles" />
      <svg class="map-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line
          v-for="link in links"
          :key="`${link.a}-${link.b}`"
          :x1="link.from.x"
          :y1="link.from.y"
          :x2="link.to.x"
          :y2="link.to.y"
          :class="{
            locked: link.needRealm > realmIndex,
            active:
              link.needRealm <= realmIndex &&
              (link.a === currentRegion || link.b === currentRegion) &&
              (link.a === selected || link.b === selected),
          }"
          :stroke-width="strokeWidth(link.days)"
          vector-effect="non-scaling-stroke"
        />
      </svg>
      <button
        v-for="region in regions"
        :key="region.id"
        class="map-node"
        :class="{ on: region.id === selected, current: region.id === currentRegion }"
        :style="{
          left: `${REGION_POINTS[region.id]?.x ?? 50}%`,
          top: `${REGION_POINTS[region.id]?.y ?? 50}%`,
        }"
        type="button"
        :data-testid="`map-node-${region.id}`"
        :aria-pressed="region.id === selected"
        @click="selectRegion(region.id)"
      >
        <span v-if="region.id === currentRegion" class="map-pulse" aria-hidden="true"></span>
        <i
          v-if="regionHasHotspot(region.id)"
          class="node-beacon"
          title="此州有秘境、遗迹或灵地"
          aria-hidden="true"
        ></i>
        <b>{{ region.name }}</b>
        <span v-if="region.id === currentRegion" class="node-tag">所在</span>
        <span v-else class="node-tag muted">危 {{ region.danger }}</span>
      </button>
    </figure>

    <section v-if="regionRow" class="map-region" :data-testid="`map-region-${regionRow.id}`">
      <div v-if="selectedRegionScene" class="region-banner" aria-hidden="true">
        <SceneImage :asset-key="selectedRegionScene" :alt="`${regionRow.name}风物`" eager />
        <span class="region-banner-scrim"></span>
        <span class="region-banner-tag">{{ seasonName }}季 · {{ regionRow.name }}</span>
      </div>
      <header class="region-head">
        <div>
          <h3>{{ regionRow.name }}</h3>
          <p class="region-meta">
            危险度 {{ regionRow.danger }} · 建议 {{ regionRow.suggest }} · 当前 {{ realmName }}
          </p>
        </div>
        <button
          class="btn sm"
          type="button"
          data-testid="map-travel"
          :disabled="travelBlocked || game.phase !== 'play'"
          @click="travel"
        >
          {{ travelBlocked ? '已在此州' : `迁往${regionRow.name}` }}
        </button>
      </header>
      <p class="region-desc">{{ regionRow.desc }}</p>
      <p v-if="travelNotice" class="region-notice" role="status">{{ travelNotice }}</p>

      <div class="place-grid">
        <article
          v-for="place in regionPlaces"
          :key="place.id"
          class="place-card"
          :data-testid="`map-place-${place.id}`"
        >
          <SceneImage
            v-if="sceneKeyOf(place.art)"
            class="place-art"
            :asset-key="sceneKeyOf(place.art)!"
          />
          <div class="place-body">
            <h4>
              {{ place.name }}<span class="kind">{{ KIND_LABELS[place.kind] ?? place.kind }}</span>
            </h4>
            <p>{{ place.desc }}</p>
            <div class="place-actions">
              <button
                v-for="action in place.actions"
                :key="action.id"
                class="btn ghost sm"
                type="button"
                :data-testid="`map-act-${place.id}-${action.id}`"
                :disabled="game.phase !== 'play'"
                @click="run(action)"
              >
                {{ action.label }}
              </button>
            </div>
          </div>
        </article>
      </div>

      <div class="route-block">
        <h4 class="route-title">州内道路</h4>
        <ul v-if="regionRoutes.length" class="route-list">
          <li
            v-for="route in regionRoutes"
            :key="route.id"
            :class="{ locked: routeLocked(route) }"
            :data-testid="`map-route-${route.id}`"
          >
            <span class="route-name">{{ routeLabel(route) }}</span>
            <span class="route-meta"
              >{{ route.days }} 日 · 建议 {{ realms[route.needRealm]?.name }}</span
            >
            <span class="route-desc">{{ route.desc }}</span>
          </li>
        </ul>
        <p v-else class="route-empty">此州暂无已成形的道路。</p>

        <h4 class="route-title">州际官道</h4>
        <ul v-if="outboundRoutes.length" class="route-list">
          <li
            v-for="route in outboundRoutes"
            :key="route.id"
            :class="{ locked: routeLocked(route) }"
            :data-testid="`map-route-${route.id}`"
          >
            <span class="route-name">{{ routeLabel(route) }}</span>
            <span class="route-meta"
              >{{ route.days }} 日 · 建议 {{ realms[route.needRealm]?.name }}</span
            >
            <span class="route-desc">{{ route.desc }}</span>
          </li>
        </ul>
        <p v-else class="route-empty">此州无跨州官道，只能绕行。</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.world-map {
  display: grid;
  gap: 14px;
}
.map-figure {
  position: relative;
  margin: 0;
  border-radius: var(--radius-card);
  overflow: hidden;
  border: 1px solid var(--edge);
  background: var(--paper2);
}
.map-links {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
@keyframes map-route-flow {
  from {
    stroke-dashoffset: 18;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes map-node-pulse {
  0% {
    opacity: 0.72;
    transform: scale(0.95);
  }
  100% {
    opacity: 0;
    transform: scale(1.45);
  }
}

.map-particles {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.map-links line {
  stroke: var(--jade-deep);
  opacity: 0.58;
  stroke-dasharray: 5 4;
  animation: map-route-flow 2.8s linear infinite;
}
.map-links line.active {
  stroke: var(--gold-bright, #e6c67e);
  opacity: 0.92;
}
.map-links line.locked {
  stroke: var(--muted);
  opacity: 0.35;
  animation: none;
}
.map-node {
  z-index: 2;
  position: absolute;
  transform: translate(-50%, -50%);
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 5px 9px;
  font: inherit;
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--ink);
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  border: 1px solid var(--edge);
  border-radius: 999px;
  cursor: pointer;
  box-shadow: var(--shadow);
}
.map-node b {
  font-weight: 600;
  white-space: nowrap;
}
.map-node.on {
  border-color: var(--jade-deep);
  color: var(--jade-deep);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--jade) 35%, transparent);
}
.map-node.current {
  background: color-mix(in srgb, var(--gold) 18%, var(--paper));
}
.map-pulse {
  position: absolute;
  inset: -4px;
  border: 1.5px solid var(--gold-bright, #e6c67e);
  border-radius: 999px;
  pointer-events: none;
  animation: map-node-pulse 2.2s ease-out infinite;
}
.node-beacon {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--jade);
  box-shadow: 0 0 0 2px var(--paper);
}
.region-banner {
  position: relative;
  height: 76px;
  border-radius: var(--radius-soft);
  overflow: hidden;
  border: 1px solid var(--edge-faint);
}
.region-banner :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.region-banner :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 44%;
}
.region-banner-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(14, 20, 17, 0.72), rgba(14, 20, 17, 0.14));
}
.region-banner-tag {
  position: absolute;
  left: 12px;
  bottom: 8px;
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 2px;
  color: #fff6e6;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
}
@media (prefers-reduced-motion: reduce) {
  .map-links line,
  .map-pulse {
    animation: none;
  }
}
.node-tag {
  font-size: 10px;
  letter-spacing: 2px;
  color: var(--cinnabar);
}
.node-tag.muted {
  color: var(--muted);
}
.map-region {
  display: grid;
  gap: 10px;
}
.region-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.region-head h3 {
  margin: 0;
  font-size: var(--fs-card);
  color: var(--strong);
  letter-spacing: 2px;
}
.region-meta {
  margin: 4px 0 0;
  font-size: var(--fs-aux);
  color: var(--muted);
}
.region-desc {
  margin: 0;
  font-size: var(--fs-body);
  color: var(--ink);
}
.region-notice {
  margin: 0;
  font-size: var(--fs-aux);
  color: var(--cinnabar);
}
.place-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.place-card {
  display: grid;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--edge);
  border-radius: var(--r-card);
  background: var(--panel-surface, var(--paper));
}
.place-art {
  aspect-ratio: 16 / 7 !important;
  border-radius: var(--radius-soft);
}
.place-body h4 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 0;
  font-size: 14px;
  color: var(--jade-deep);
}
.place-body h4 .kind {
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 2px;
  color: var(--muted);
}
.place-body p {
  margin: 4px 0 0;
  font-size: var(--fs-aux);
  line-height: 1.5;
  color: var(--muted);
}
.place-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.route-block {
  border-top: 1px dashed var(--edge);
  padding-top: 8px;
}
.route-title {
  margin: 0 0 6px;
  font-size: var(--fs-aux);
  letter-spacing: 3px;
  color: var(--muted);
}
.route-title + .route-list + .route-title,
.route-title + .route-empty + .route-title {
  margin-top: 12px;
}
.route-list {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.route-list li {
  display: grid;
  grid-template-columns: minmax(140px, 1.2fr) auto minmax(0, 1fr);
  gap: 8px;
  align-items: baseline;
  font-size: var(--fs-aux);
  color: var(--ink);
}
.route-list li.locked {
  color: var(--muted);
  opacity: 0.6;
}
.route-name {
  font-weight: 600;
}
.route-meta {
  color: var(--jade-deep);
  white-space: nowrap;
}
.route-desc {
  color: var(--muted);
}
.route-empty {
  margin: 0;
  font-size: var(--fs-aux);
  color: var(--muted);
}
@media (max-width: 720px) {
  .place-grid {
    grid-template-columns: 1fr;
  }
  .route-list li {
    grid-template-columns: 1fr;
    gap: 2px;
  }
  /* 窄屏地图只有 360 宽，节点按桌面字号会互相顶到，收小一档。 */
  .map-node {
    font-size: 10px;
    padding: 3px 6px;
    letter-spacing: 0;
  }
  .node-tag {
    font-size: 9px;
    letter-spacing: 1px;
  }
}
</style>
