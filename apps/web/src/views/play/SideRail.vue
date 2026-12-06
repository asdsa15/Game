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
import CappedProgress from '../../components/ui/CappedProgress.vue';

interface RailNpc {
  id: string;
  name: string;
  fav: string;
  artKey: string | null;
}

defineProps<{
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

defineEmits<{
  relations: [];
  expansion: [];
}>();
</script>

<template>
  <aside class="right-col">
    <!-- 三卡合一（方案 §2.2）：状态 / 关系 / 异常 收进一张卡，靠分隔线分段，省两套 head 与 padding。 -->
    <section class="panel status-panel">
      <div class="panel-head status-head">
        <!-- P3：当前境界小徽记（32px，境界立绘裁圆）。 -->
        <PlanBArt
          v-if="portraitArtKey"
          :art-key="portraitArtKey"
          :label="realmName"
          size="sm"
          class="realm-mark"
        />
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
            <div class="stat-cell stat-cell--wide">
              <dt>修为</dt>
              <dd data-testid="status-xiuwei">{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
              <CappedProgress
                class="stat-bar"
                :value="Number(xiuwei[0]) || 0"
                :max="Number(xiuwei[1]) || 0"
                tone="jade"
                aria-label="修为进度"
              />
            </div>
            <div class="stat-cell">
              <dt>灵气</dt>
              <dd data-testid="status-lingqi">{{ lingqiName }}</dd>
            </div>
            <div class="stat-cell">
              <dt>声望</dt>
              <dd data-testid="status-fame">{{ fame }}</dd>
            </div>
            <div class="stat-cell stat-cell--wide">
              <dt>寿元</dt>
              <dd data-testid="status-life">{{ life[0] }} / {{ life[1] }}</dd>
              <CappedProgress
                class="stat-bar"
                :value="Number(life[0]) || 0"
                :max="Number(life[1]) || 0"
                tone="gold"
                aria-label="寿元进度"
              />
            </div>
            <div class="stat-cell">
              <dt>灵石</dt>
              <dd data-testid="status-stones">{{ stones }}</dd>
            </div>
          </dl>
        </div>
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
          <!-- S28 空态：保留原 slot 文案（不虚构 copy 键），加行内 .btn.xs 去历练。 -->
          <div v-if="!npcs.length" class="relation-empty">
            <p class="note"><b>故人未至</b><br />多行世事，自会相识。</p>
            <button class="btn ghost xs rail-empty-cta" type="button" @click="$emit('expansion')">
              去历练
            </button>
          </div>
          <p v-for="n in npcs" :key="n.id" class="relation" :title="`npc.id: ${n.id}`">
            <!-- P3：NPC 头像小圆（plan-b npcs 19 张）。 -->
            <PlanBArt :art-key="n.artKey" :label="n.name" size="sm" class="relation-avatar" />
            {{ n.name }} <span>好感 {{ n.fav }}</span>
          </p>
        </div>
        <div class="rail-block">
          <div class="rail-block-head"><h3>异常</h3></div>
          <!-- S17 异常块：badge-dot + 文案，caveAlert 保留现有 ghost sm 按钮。 -->
          <p v-if="tribName" class="alert-line">
            <i class="badge-dot danger"></i>天劫临身：{{ tribName }}
          </p>
          <p v-if="hasPrep" class="alert-line"><i class="badge-dot ok"></i>破境准备已备</p>
          <p v-if="caveAlert" class="alert-line">
            <i class="badge-dot danger"></i>
            <BrushStroke tone="cinnabar" class="alert-brush" />
            {{ caveAlert }}
          </p>
          <button v-if="caveAlert" class="btn ghost sm" type="button" @click="$emit('expansion')">
            查看福地
          </button>
          <p v-if="!tribName && !hasPrep && !caveAlert" class="note">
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
/* P3：境界徽记（32px 圆形，取当前境界立绘）。 */
.realm-mark.plan-b-art,
.realm-mark :deep(.plan-b-art) {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  border: 1px solid var(--edge);
}
.status-head h2 {
  margin-right: auto;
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
  padding-top: 9px;
  border-top: 1px solid var(--edge-faint);
}
.rail-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.rail-block-head h3 {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 2px;
  color: var(--muted);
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
/* S6 摘要宫格：2 列，修为/寿元跨两列（stat-cell--wide）以容纳细条。 */
.status-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}
.stat-cell--wide {
  grid-column: 1 / -1;
}
.stat-bar {
  grid-column: 1 / -1;
  margin-top: 2px;
}
/* 复用 CappedProgress 只取进度条，隐藏其自带 head（数值已在 dd 大字呈现）。 */
.stat-bar :deep(.wd-progress-head) {
  display: none;
}
.stat-bar :deep(.wd-progress) {
  margin: 0;
}
.stat-bar :deep(.wd-bar) {
  height: 5px;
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
.rail-empty-cta {
  justify-self: start;
}
</style>
