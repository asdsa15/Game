<script setup lang="ts">
/**
 * 右栏「道况」（从 PlayView.vue 拆出，纯展示）。
 *
 * 目标 / 摘要 / 关系 / 异常四段；所有数值由父层算好后传入，
 * 组件只负责排版与三个跳转意图，不读 store、不复制规则。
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
  artKey: string | null;
}

const props = defineProps<{
  portraitArtKey?: string | null;
  realmName: string;
  season: string;
  xiuwei: readonly (string | number)[];
  lingqiName: string;
  fame: string;
  life: readonly (string | number)[];
  stones: string;
  npcs: RailNpc[];
  relationLimit: number;
  tribName: string;
  hasPrep: boolean;
  caveAlert: string;
}>();

/** S46 环图百分比：conic-gradient 纯 CSS，不引图表库。 */
function pct(pair: readonly (string | number)[]): number {
  const max = Number(pair[1]) || 0;
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round(((Number(pair[0]) || 0) / max) * 100)));
}
const xiuweiPct = computed(() => pct(props.xiuwei));
const lifePct = computed(() => pct(props.life));

/**
 * S56（B3）语义图标：替换方案 §三借位表——寿元/灵气/声望/灵石四处。
 * 键缺失回 null 时模板回退原借位 SVG，不白屏（ui-art 取图口契约）。
 */
const lifeIcon = resolveUiIcon('icon_life');
const lingqiIcon = resolveUiIcon('icon_lingqi');
const fameIcon = resolveUiIcon('icon_fame');
const stoneIcon = resolveUiIcon('icon_stone');

defineEmits<{
  relations: [];
  expansion: [];
}>();
</script>

<template>
  <aside class="right-col">
    <!-- 三卡合一（方案 §2.2）：状态 / 关系 / 异常 收进一张卡，靠分隔线分段，省两套 head 与 padding。 -->
    <section class="panel status-panel">
      <!-- S58：面板右上角回纹角饰（现有 batch9 SVG）。 -->
      <SvgOrnament name="corner_cloud" class="rail-corner" />
      <div class="panel-head status-head">
        <h2>道况</h2>
        <SeasonWeather :season="season" />
      </div>
      <div class="panel-body rail-body">
        <!-- L2：目标统一由 GoalBar 承载（顶栏 + 内容区顶部），右栏不再重复第三处；
             气血/灵力同理只在顶栏一处。 -->
        <div class="rail-block">
          <div class="rail-block-head"><h3>摘要</h3></div>
          <!-- S6 道况摘要：dl→2 列 stat-cell 宫格；修为/寿元挂细条。保留全部 status-* testid。 -->
          <dl class="status-grid">
            <div class="stat-cell stat-cell--wide tone-jade">
              <span
                class="stat-ring"
                :style="{ '--p': xiuweiPct }"
                role="img"
                :aria-label="`修为进度 ${xiuweiPct}%`"
              >
                <!-- S55：环心＝当前境界立绘裁圆（借用原 head 的 realm-mark）。 -->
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
                <!-- S57：百分比退为读数脚注，不再占环心。 -->
                <small class="ring-pct">{{ xiuweiPct }}%</small>
              </div>
            </div>
            <div class="stat-cell stat-cell--wide tone-gold">
              <span
                class="stat-ring"
                :style="{ '--p': lifePct }"
                role="img"
                :aria-label="`寿元进度 ${lifePct}%`"
              >
                <!-- S56 落地：寿元语义图 icon_life（B3 美术锚点替换借位），缺图回退 weather_sun。 -->
                <img v-if="lifeIcon" :src="lifeIcon" alt="" class="ring-img" />
                <SvgOrnament v-else name="weather_sun" class="ring-icon" />
              </span>
              <div class="stat-readout">
                <dt>寿元</dt>
                <dd data-testid="status-life">{{ life[0] }} / {{ life[1] }}</dd>
                <small class="ring-pct">{{ lifePct }}%</small>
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
            <div class="stat-cell tone-gold">
              <dt class="has-icon">
                <img v-if="stoneIcon" :src="stoneIcon" alt="" class="stat-icon stat-icon--img" />
                <SvgOrnament v-else name="divider_dots" class="stat-icon" />灵石
              </dt>
              <dd data-testid="status-stones">{{ stones }}</dd>
            </div>
          </dl>
        </div>
        <!-- S58：段间用云纹饰线替代 1px 直线。 -->
        <SvgOrnament name="divider_cloud" class="rail-divider" />
        <div class="rail-block">
          <div class="rail-block-head">
            <h3>关系</h3>
            <button
              v-if="npcs.length > 0"
              class="rail-link"
              type="button"
              @click="$emit('relations')"
            >
              {{ npcs.length >= relationLimit ? '入人事' : '查看全部' }}
            </button>
          </div>
          <!-- S53：空态接统一 EmptyState + 现有 ui_empty_relation 图；CTA 走既有导航目标。 -->
          <div v-if="!npcs.length" class="relation-empty">
            <EmptyState copy-key="empty.renshi" art="ui_empty_relation" compact />
          </div>
          <p v-for="n in npcs" :key="n.id" class="relation" :title="`npc.id: ${n.id}`">
            <!-- P3：NPC 头像小圆（plan-b npcs 19 张）。 -->
            <PlanBArt :art-key="n.artKey" :label="n.name" size="sm" class="relation-avatar" />
            {{ n.name }} <span>好感 {{ n.fav }}</span>
          </p>
        </div>
        <SvgOrnament name="divider_cloud" class="rail-divider" />
        <div class="rail-block">
          <div class="rail-block-head"><h3>异常</h3></div>
          <!-- S17 异常块：badge-dot + 文案，caveAlert 保留现有 ghost sm 按钮。 -->
          <p v-if="tribName" class="alert-line">
            <i class="badge-dot danger"></i>天劫临身：{{ tribName }}
          </p>
          <p v-if="hasPrep" class="alert-line"><i class="badge-dot ok"></i>破境准备已备</p>
          <p v-if="caveAlert" class="alert-line">
            <PlanBArt art-key="cave_grade_lower" label="洞府" size="sm" class="cave-thumb" />
            <i class="badge-dot danger"></i>
            <BrushStroke tone="cinnabar" class="alert-brush" />
            {{ caveAlert }}
          </p>
          <button v-if="caveAlert" class="btn ghost sm" type="button" @click="$emit('expansion')">
            查看福地
          </button>
          <p v-if="!tribName && !hasPrep && !caveAlert" class="note alert-calm">
            <SvgOrnament name="divider_cloud" class="alert-divider" />
            <i class="badge-dot ok"></i>气机平稳，无异状。
          </p>
        </div>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.status-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.status-panel {
  position: relative;
}
.rail-corner {
  position: absolute;
  top: 2px;
  right: 4px;
  width: 22px;
  height: 22px;
  opacity: 0.5;
}
.status-head h2 {
  margin-right: auto;
}
.status-head :deep(.season-weather__season) {
  width: 24px;
  height: 24px;
}
.status-head :deep(.season-weather__weather .svg-ornament) {
  width: 18px;
  height: 18px;
}
.status-panel .panel-body {
  padding: 12px;
}
/* 三卡合一后的段：段间用细线分隔，不再各自起一张卡。 */
.rail-body {
  display: grid;
  gap: 10px;
  padding: 10px 12px 12px;
}
.rail-block {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.rail-block + .rail-block {
  padding-top: 0;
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
.rail-block .status-grid {
  margin-bottom: 0;
}
/* S6 摘要宫格：6 列栅格——修为/寿元跨满行挂细条，灵气/声望/灵石三枚一行，
   消除旧 2 列半宽格的横向白空；20261206 紧凑化 gap 8→6。 */
.status-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
}
.stat-cell--wide {
  grid-column: 1 / -1;
  /* S55/S57：环左 / 名值读数右，环跨三行；百分比退为脚注。 */
  grid-template-columns: 48px minmax(0, 1fr);
  grid-template-rows: auto auto auto;
  align-items: center;
}
.stat-cell:not(.stat-cell--wide) {
  grid-column: span 2;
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
/* 环心美术：境界立绘 38px 裁圆，或借位 SVG 24px（S55/S56 降级）。 */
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
/* S56 寿元环心位图：38px 裁圆与境界立绘同构（C8 环心美术）。 */
.ring-img {
  position: relative;
  z-index: 1;
  width: 38px;
  height: 38px;
  border: 1px solid var(--edge-faint);
  border-radius: 50%;
  overflow: hidden;
  object-fit: cover;
}
.stat-readout {
  grid-column: 2;
  min-width: 0;
  /* C8：名左 / 百分比右 同行，数值跨满第二行——右半不再空。 */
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
/* S56 位图语义图标：与 SVG 同尺寸，小圆角保器物质感。 */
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
/* P3：NPC 头像小圆（24px，缺图回退首字）。 */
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
/* S17 异常块：badge-dot + 文案一行排布。 */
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
/* S28 空态：关系段空态 + 行内小按钮。 */
.relation-empty {
  display: grid;
  gap: 8px;
}
/* EmptyState 自带 sm CTA，这里收敛到 xs 行内尺寸（S53）。 */
.relation-empty :deep(.wd-empty-cta) {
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
  display: grid;
  gap: 2px;
}
.alert-divider {
  width: 100%;
  height: 14px;
  opacity: 0.5;
}
.alert-divider :deep(svg) {
  width: 100%;
  height: 14px;
}
</style>
