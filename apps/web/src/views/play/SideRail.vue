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
  goalText: string;
  goalCta: string;
  canFollow: boolean;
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
  follow: [];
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
        <!-- P5（规格书 §5.3）：右栏顺序＝当前目标 → 摘要 → 关系 → 异常；
             气血/灵力只在顶栏一处，不再重复。 -->
        <div class="rail-block rail-goal">
          <div class="rail-block-head"><h3>当前目标</h3></div>
          <p class="rail-goal-text wd-goal-glow">{{ goalText }}</p>
          <button
            v-if="canFollow"
            class="btn ghost sm goal-cta"
            type="button"
            @click="$emit('follow')"
          >
            {{ goalCta }}<i aria-hidden="true">→</i>
          </button>
        </div>
        <div class="rail-block">
          <div class="rail-block-head"><h3>摘要</h3></div>
          <dl class="status-list">
            <dt>修为</dt>
            <dd data-testid="status-xiuwei">{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
            <dt>灵气</dt>
            <dd data-testid="status-lingqi">{{ lingqiName }}</dd>
            <dt>声望</dt>
            <dd data-testid="status-fame">{{ fame }}</dd>
            <dt>寿元</dt>
            <dd data-testid="status-life">{{ life[0] }} / {{ life[1] }}</dd>
            <dt>灵石</dt>
            <dd data-testid="status-stones">{{ stones }}</dd>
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
          <p v-if="!npcs.length" class="note"><b>故人未至</b><br />多行世事，自会相识。</p>
          <p v-for="n in npcs" :key="n.id" class="relation" :title="`npc.id: ${n.id}`">
            <!-- P3：NPC 头像小圆（plan-b npcs 19 张）。 -->
            <PlanBArt :art-key="n.artKey" :label="n.name" size="sm" class="relation-avatar" />
            {{ n.name }} <span>好感 {{ n.fav }}</span>
          </p>
        </div>
        <div class="rail-block">
          <div class="rail-block-head"><h3>异常</h3></div>
          <p v-if="tribName" class="danger">天劫临身：{{ tribName }}</p>
          <p v-if="hasPrep" class="note">破境准备已备</p>
          <p v-if="caveAlert" class="danger">
            <BrushStroke tone="cinnabar" class="alert-brush" />
            {{ caveAlert }}
          </p>
          <button v-if="caveAlert" class="btn ghost sm" type="button" @click="$emit('expansion')">
            查看福地
          </button>
          <p v-if="!tribName && !hasPrep && !caveAlert" class="note">气机平稳，无异状。</p>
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
/* P5 右栏首块：当前目标 + 唯一「前往」（规格书 §5.3）；wd-goal-glow 为 B 线动效挂钩。 */
.rail-goal {
  gap: 6px;
}
.rail-goal-text {
  margin: 0;
  color: var(--strong);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.55;
}
.rail-goal .goal-cta {
  justify-self: start;
}
.goal-cta i {
  margin-left: 3px;
  font-style: normal;
}
.rail-block .status-list {
  margin-bottom: 0;
}
.status-list {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
  margin: 0;
  font-size: 13px;
}
.status-list dt {
  color: var(--muted);
}
.status-list dd {
  margin: 0;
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
.alert-brush {
  width: 120px;
  margin-bottom: 2px;
  opacity: 0.55;
}
</style>
