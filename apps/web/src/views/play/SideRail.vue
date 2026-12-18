<script setup lang="ts">
/**
 * 右栏「道况」动态雷达（UI-1 重构）。
 *
 * 删掉与顶栏/人物页重复的寿元环与灵石格，只保留 3 块高价值动态信息：
 * ① 修为与道途环（纯仙道只显修为环，神道/双修附带神道指示）；
 * ② 近期异动与预兆雷达（天劫 / 福地灾兆 / 破境准备 / 可领委托）；
 * ③ 近期故人动态。
 * 窄桌面（721–1360px）作为右侧滑出抽屉展示，宽屏（≥1361px）常驻展开。
 */
import PlanBArt from '../../components/PlanBArt.vue';
import BrushStroke from '../../components/BrushStroke.vue';
import SeasonWeather from '../../components/SeasonWeather.vue';
import EmptyState from '../../components/ui/EmptyState.vue';
import SvgOrnament from '../../components/SvgOrnament.vue';
import { resolveUiIcon } from '../../ui-art';
import { computed } from 'vue';

interface RailNpc {
  id: string;
  name: string;
  fav: string;
  life?: string;
  artKey: string | null;
}

const props = defineProps<{
  portraitArtKey?: string | null;
  realmName: string;
  season: string;
  xiuwei: readonly (string | number)[];
  lingqiName: string;
  fame: string;
  npcs: RailNpc[];
  relationLimit: number;
  tribName: string;
  hasPrep: boolean;
  caveAlert: string;
  claimableCount?: number;
  cultivationPath?: string;
  drawerOpen?: boolean;
}>();

/** S46 环图百分比：conic-gradient 纯 CSS，不引图表库。 */
function pct(pair: readonly (string | number)[]): number {
  const max = Number(pair[1]) || 0;
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round(((Number(pair[0]) || 0) / max) * 100)));
}
const xiuweiPct = computed(() => pct(props.xiuwei));
const pathTag = computed(() =>
  props.cultivationPath === 'both' ? '仙神双修' : props.cultivationPath === 'shen' ? '神道' : '',
);

const lingqiIcon = resolveUiIcon('icon_lingqi');
const fameIcon = resolveUiIcon('icon_fame');

defineEmits<{
  relations: [];
  expansion: [];
  close: [];
}>();
</script>

<template>
  <aside class="right-col" :class="{ 'is-open': drawerOpen }" aria-label="道况">
    <section class="panel status-panel">
      <SvgOrnament name="corner_cloud" class="rail-corner" />
      <div class="panel-head status-head">
        <h2>道况</h2>
        <SeasonWeather :season="season" />
        <button class="rail-close" type="button" aria-label="收起道况" @click="$emit('close')">
          ×
        </button>
      </div>
      <div class="panel-body rail-body">
        <div class="rail-block">
          <div class="rail-block-head">
            <h3>修为与道途</h3>
            <span v-if="pathTag" class="rail-path-badge">{{ pathTag }}</span>
          </div>
          <dl class="status-grid">
            <div class="stat-cell stat-cell--wide tone-jade">
              <span
                class="stat-ring"
                :style="{ '--p': xiuweiPct }"
                role="img"
                :aria-label="`修为进度 ${xiuweiPct}%`"
              >
                <PlanBArt
                  v-if="portraitArtKey"
                  :art-key="portraitArtKey"
                  :label="realmName"
                  size="sm"
                  class="ring-art"
                />
                <SvgOrnament v-else name="corner_hui" class="ring-icon" />
              </span>
              <div class="stat-readout">
                <dt>修为</dt>
                <dd data-testid="status-xiuwei">{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
                <small class="ring-pct">{{ xiuweiPct }}%</small>
              </div>
            </div>
            <div class="stat-cell tone-spirit">
              <dt class="has-icon">
                <img v-if="lingqiIcon" :src="lingqiIcon" alt="" class="stat-icon stat-icon--img" />
                <SvgOrnament v-else name="season_spring" class="stat-icon" />灵气
              </dt>
              <dd data-testid="status-lingqi">{{ lingqiName }}</dd>
            </div>
            <div class="stat-cell tone-azur">
              <dt class="has-icon">
                <img v-if="fameIcon" :src="fameIcon" alt="" class="stat-icon stat-icon--img" />
                <SvgOrnament v-else name="corner_hui" class="stat-icon" />声望
              </dt>
              <dd data-testid="status-fame">{{ fame }}</dd>
            </div>
          </dl>
        </div>

        <SvgOrnament name="divider_cloud" class="rail-divider" />

        <div class="rail-block">
          <div class="rail-block-head"><h3>异动与预兆</h3></div>
          <p v-if="tribName" class="alert-line">
            <i class="badge-dot danger"></i>天劫临身：{{ tribName }}
          </p>
          <p v-if="hasPrep" class="alert-line"><i class="badge-dot ok"></i>破境准备已备</p>
          <p v-if="(claimableCount ?? 0) > 0" class="alert-line">
            <i class="badge-dot ok"></i>有 {{ claimableCount }} 项委托待领
          </p>
          <p v-if="caveAlert" class="alert-line">
            <PlanBArt art-key="cave_grade_lower" label="洞府" size="sm" class="cave-thumb" />
            <i class="badge-dot danger"></i>
            <BrushStroke tone="cinnabar" class="alert-brush" />
            {{ caveAlert }}
          </p>
          <button
            v-if="caveAlert"
            class="btn ghost sm"
            type="button"
            data-testid="rail-cave"
            @click="$emit('expansion')"
          >
            查看福地
          </button>
          <p
            v-if="!tribName && !hasPrep && !caveAlert && !(claimableCount && claimableCount > 0)"
            class="note alert-calm"
          >
            <i class="badge-dot ok"></i>气机平稳，无异状。
          </p>
        </div>

        <SvgOrnament name="divider_cloud" class="rail-divider" />

        <div class="rail-block">
          <div class="rail-block-head">
            <h3>故人动态</h3>
            <button
              v-if="npcs.length > 0"
              class="rail-link"
              type="button"
              @click="$emit('relations')"
            >
              {{ npcs.length >= relationLimit ? '入人事' : '查看全部' }}
            </button>
          </div>
          <div v-if="!npcs.length" class="relation-empty">
            <EmptyState copy-key="empty.renshi" art="ui_empty_relation" compact />
          </div>
          <p v-for="n in npcs" :key="n.id" class="relation" :title="`npc.id: ${n.id}`">
            <PlanBArt :art-key="n.artKey" :label="n.name" size="sm" class="relation-avatar" />
            {{ n.name }} <span v-if="n.life" class="relation-life">{{ n.life }}</span>
            <span>好感 {{ n.fav }}</span>
          </p>
        </div>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.status-head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-inline: 10px;
  overflow: hidden;
}
.status-panel {
  position: relative;
  overflow: hidden;
}
.rail-corner {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 0;
  width: 18px;
  height: 18px;
  opacity: 0.2;
  pointer-events: none;
}
.status-head h2 {
  margin-right: auto;
}
.rail-close {
  display: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--edge-faint);
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.rail-close:hover {
  color: var(--strong);
  border-color: var(--edge);
}
@media (min-width: 721px) and (max-width: 1360px) {
  .rail-close {
    display: inline-flex;
  }
}
.status-head :deep(.season-weather) {
  gap: 3px;
  font-size: 11px;
}
.status-head :deep(.season-weather__season) {
  width: 18px;
  height: 18px;
}
.status-head :deep(.season-weather__weather) {
  gap: 1px;
  margin-left: 2px;
}
.status-head :deep(.season-weather__weather .svg-ornament) {
  width: 13px;
  height: 13px;
}
.rail-body {
  display: grid;
  gap: 8px;
  padding: 8px 10px 10px;
}
.rail-block {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.rail-divider {
  width: 100%;
  height: 14px;
  opacity: 0.55;
}
.rail-divider :deep(svg) {
  width: 100%;
  height: 14px;
}
.rail-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.rail-block-head h3 {
  margin: 0;
  padding-left: 8px;
  border-left: 3px solid var(--jade);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--jade-deep);
}
.rail-path-badge {
  padding: 1px 7px;
  border: 1px solid color-mix(in srgb, var(--gold) 45%, transparent);
  border-radius: 999px;
  color: var(--gold);
  font-size: 11px;
}
.rail-link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--jade-deep);
  cursor: pointer;
}
.rail-link:hover {
  color: var(--strong);
}
.status-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
}
.stat-cell--wide {
  grid-column: 1 / -1;
  grid-template-columns: 48px minmax(0, 1fr);
  grid-template-rows: auto auto auto;
  align-items: center;
}
.stat-ring {
  position: relative;
  grid-column: 1;
  grid-row: 1 / 4;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: conic-gradient(
    var(--tone) calc(var(--p) * 1%),
    color-mix(in srgb, var(--tone) 16%, transparent) 0
  );
}
.stat-ring::before {
  content: '';
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: var(--panel-surface);
}
.ring-art {
  position: relative;
  z-index: 1;
  width: 38px;
  height: 38px;
  border: 1px solid var(--edge-faint);
  border-radius: 50%;
  overflow: hidden;
}
.ring-art :deep(.plan-b-art),
.ring-art.plan-b-art {
  width: 100%;
  height: 100%;
}
.ring-icon {
  position: relative;
  z-index: 1;
  width: 24px;
  height: 24px;
  color: var(--tone);
}
.stat-readout {
  grid-column: 2;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  align-items: baseline;
}
.stat-readout dt {
  grid-column: 1;
  grid-row: 1;
}
.stat-readout .ring-pct {
  grid-column: 2;
  grid-row: 1;
}
.stat-readout dd {
  grid-column: 1 / -1;
  grid-row: 2;
}
.stat-cell--wide dt,
.stat-cell--wide dd {
  grid-column: auto;
  grid-row: auto;
}
.ring-pct {
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.stat-icon {
  width: 20px;
  height: 20px;
  color: var(--tone);
}
.stat-icon--img {
  border-radius: 4px;
  object-fit: cover;
}
.stat-cell dt.has-icon::before {
  display: none;
}
.relation {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0;
  font-size: 13px;
}
.relation-avatar {
  flex: none;
}
.relation-avatar :deep(.plan-b-art),
.relation-avatar.plan-b-art {
  width: 24px;
  height: 24px;
}
.relation span {
  margin-left: auto;
  color: var(--muted);
  font-size: 12px;
}
.relation-life {
  margin-left: 0;
  padding: 0 5px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.5;
}
.alert-line {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 2px 0;
  font-size: 13px;
}
.alert-line .badge-dot {
  color: var(--cinnabar);
}
.alert-line .badge-dot.ok {
  color: var(--jade);
}
.alert-brush {
  width: 90px;
  margin-bottom: 2px;
  opacity: 0.55;
}
.note .badge-dot {
  margin-right: 6px;
  color: var(--jade);
}
.relation-empty {
  display: grid;
  gap: 6px;
}
.relation-empty :deep(.wd-empty) {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  align-items: center;
  gap: 4px 8px;
  padding: 8px;
  text-align: left;
}
.relation-empty :deep(.wd-empty-art) {
  grid-row: 1 / span 2;
  width: 44px;
}
.relation-empty :deep(.wd-empty-text) {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
}
.relation-empty :deep(.wd-empty-cta) {
  justify-self: start;
  min-height: 24px;
  padding: 2px 10px;
  font-size: var(--fs-caption);
}
.cave-thumb {
  flex: none;
  width: 40px;
  height: 40px;
  border: 1px solid var(--edge-faint);
  border-radius: 6px;
  overflow: hidden;
}
.cave-thumb :deep(.plan-b-art),
.cave-thumb.plan-b-art {
  width: 100%;
  height: 100%;
}
.alert-calm {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 2px 0;
}
</style>
