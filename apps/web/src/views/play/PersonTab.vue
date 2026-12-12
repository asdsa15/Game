<script setup lang="ts">
/**
 * 人物页（从 PlayView 拆出）：角色名片 + 道基 + 正魔轴。
 * 纯展示：数值与文案均由父层算好传入，不读 store。
 */
import { computed } from 'vue';
import PageHeader from '../../components/ui/PageHeader.vue';
import SectionCard from '../../components/ui/SectionCard.vue';
import PlanBArt from '../../components/PlanBArt.vue';
import SceneImage from '../../components/SceneImage.vue';
import ShenxingMortalCard from '../../components/ShenxingMortalCard.vue';
import PastShadowCard from '../../components/PastShadowCard.vue';

const props = defineProps<{
  name: string;
  realmName: string;
  cultivationLabel: string;
  alignmentText: string;
  alignmentTone: 'jade' | 'cinnabar' | 'ink';
  rootName: string;
  bodyName: string;
  xiuwei: readonly (number | string)[];
  life: readonly (number | string)[];
  lingqiName: string;
  stones: string;
  fame: string;
  merit: number;
  karma: number;
  gongfaText: string;
  elementText: string;
  pathHint: string;
  portraitArtKey?: string | null;
  ratioZheng: number;
  ratioMo: number;
  endingGate: boolean;
  hpMax: number;
  mpMax: number;
  quench: number;
}>();

const xiuweiRatio = computed(() => {
  const now = Number(String(props.xiuwei[0] ?? 0).replace(/,/g, ''));
  const max = Number(String(props.xiuwei[1] ?? 0).replace(/,/g, ''));
  if (!Number.isFinite(now) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, now / max));
});
</script>

<template>
  <section class="tab-page person-page">
    <PageHeader title="人物" note="道基在身，山河入卷。" banner="ui_banner_renwu" />
    <section class="person-card" :aria-label="`${name} · ${realmName}`">
      <div class="person-portrait">
        <PlanBArt
          v-if="portraitArtKey"
          :art-key="portraitArtKey"
          :label="`${name} · ${realmName}`"
          shape="portrait"
          eager
        />
        <SceneImage v-else asset-key="front_character_protagonist" alt="坚韧散修" eager />
      </div>
      <div class="person-identity">
        <h2>{{ name }}</h2>
        <div class="person-capsules">
          <span class="wd-badge gold">{{ realmName }}</span>
          <span class="wd-badge jade">{{ cultivationLabel }}</span>
          <span class="wd-badge" :class="alignmentTone">{{ alignmentText }}</span>
        </div>
        <p class="person-line">{{ rootName }} · {{ bodyName }}</p>
        <div class="person-xiuwei">
          <div class="person-xiuwei-head">
            <span>当前修为</span>
            <b class="tnum">{{ xiuwei[0] }} / {{ xiuwei[1] }}</b>
          </div>
          <i class="wd-bar jade" aria-hidden="true">
            <i class="wd-bar-fill" :style="{ '--bar-value': xiuweiRatio }"></i>
          </i>
        </div>
      </div>
    </section>
    <!-- 去重后的 3 列属性宫格：气血/真元/淬体/灵根/体质/声望，不再与顶栏重复寿元/灵石 -->
    <section class="combat-grid" aria-label="人物核心属性">
      <div class="combat-chip tone-cinnabar">
        <dt>气血</dt>
        <dd>{{ hpMax }}</dd>
      </div>
      <div class="combat-chip tone-spirit">
        <dt>真元</dt>
        <dd>{{ mpMax }}</dd>
      </div>
      <div class="combat-chip tone-gold">
        <dt>淬体</dt>
        <dd>{{ quench }} 阶</dd>
      </div>
      <div class="combat-chip tone-jade">
        <dt>灵根</dt>
        <dd>{{ rootName }}</dd>
      </div>
      <div class="combat-chip tone-spirit">
        <dt>体质</dt>
        <dd>{{ bodyName }}</dd>
      </div>
      <div class="combat-chip tone-gold">
        <dt>声望</dt>
        <dd>{{ fame }}</dd>
      </div>
    </section>
    <ShenxingMortalCard />
    <PastShadowCard />
    <SectionCard title="道基" :hint="pathHint">
      <dl class="facts-grid">
        <dt>主修功法</dt>
        <dd>{{ gongfaText }}</dd>
        <dt>灵根</dt>
        <dd>{{ rootName }}</dd>
        <dt>五行</dt>
        <dd>{{ elementText }}</dd>
        <dt>功德 / 业障</dt>
        <dd>{{ Math.round(merit) }} / {{ Math.round(karma) }}</dd>
      </dl>
    </SectionCard>
    <!-- 单条双向正魔对抗轴（±100 入道，±300 且功德/业障满 300 触发誓·决结局）。 -->
    <SectionCard title="正魔轴" :hint="alignmentText">
      <div class="alignment-axis" aria-label="正魔双向对抗轴">
        <div class="alignment-axis-labels">
          <span class="alignment-side is-zheng">正道 {{ Math.round(merit) }}</span>
          <span class="alignment-center-label">中立</span>
          <span class="alignment-side is-mo">魔道 {{ Math.round(karma) }}</span>
        </div>
        <div class="alignment-axis-track">
          <div
            class="alignment-fill-zheng"
            role="progressbar"
            aria-label="正道进度"
            aria-valuemin="0"
            aria-valuemax="300"
            :aria-valuenow="Math.min(300, Math.round(merit))"
            :style="{ width: `${ratioZheng * 50}%` }"
          />
          <span class="alignment-axis-tick" aria-hidden="true" />
          <div
            class="alignment-fill-mo"
            role="progressbar"
            aria-label="魔道进度"
            aria-valuemin="0"
            aria-valuemax="300"
            :aria-valuenow="Math.min(300, Math.round(karma))"
            :style="{ width: `${ratioMo * 50}%` }"
          />
        </div>
        <p class="note alignment-note">
          {{
            endingGate
              ? '誓·决之门已开：此世结局将由轴向裁定。'
              : '轴至 ±100 入道；至 ±300 且功德或业障满 300，可得正道誓或魔道决。'
          }}
        </p>
      </div>
    </SectionCard>
  </section>
</template>

<style scoped>
.person-card {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  gap: 18px;
  align-items: center;
  padding: 16px;
  margin-bottom: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: radial-gradient(
    circle at 18% 45%,
    color-mix(in srgb, var(--jade) 10%, var(--panel-surface)),
    var(--panel-surface) 60%,
    color-mix(in srgb, var(--gold) 7%, var(--panel-surface))
  );
  box-shadow: var(--shadow-1);
}
.person-portrait {
  width: 108px;
  height: 108px;
  overflow: hidden;
  border: 2px solid var(--gold-dim);
  border-radius: 50%;
  background: var(--paper2);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--jade) 14%, transparent);
}
.person-portrait :deep(.plan-b-art),
.person-portrait :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
}
.person-portrait :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.person-identity {
  min-width: 0;
}
.person-identity h2 {
  margin: 0 0 8px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 3px;
  line-height: 1.2;
}
.person-capsules {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.person-line {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.person-xiuwei {
  display: grid;
  gap: 4px;
  margin-top: 10px;
}
.person-xiuwei-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--muted);
}
.person-xiuwei-head b {
  color: var(--jade-deep);
}
.person-xiuwei .wd-bar {
  height: 6px;
}
/* L7：战斗属性宫格（截图 4）：6 宫格 chips，关键数值放大。 */
.combat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}
.combat-chip {
  --tone: var(--jade-deep);
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--tone) 26%, var(--edge-faint));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--tone) 7%, var(--panel-surface));
}
.combat-chip.tone-jade {
  --tone: var(--jade-deep);
}
.combat-chip.tone-spirit {
  --tone: var(--spirit);
}
.combat-chip.tone-gold {
  --tone: var(--gold);
}
.combat-chip.tone-cinnabar {
  --tone: var(--cinnabar);
}
.combat-chip dt {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.combat-chip dd {
  margin: 0;
  color: var(--tone);
  font-family: var(--font-body);
  font-size: var(--fs-stat);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 1080px) {
  .person-card {
    grid-template-columns: 92px minmax(0, 1fr);
    gap: 14px;
  }
  .person-portrait {
    width: 92px;
    height: 92px;
  }
}
@media (max-width: 680px) {
  .combat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.facts-grid {
  display: grid;
  grid-template-columns: 100px 1fr;
  gap: 10px;
  margin: 0;
}
.facts-grid dt {
  color: var(--muted);
}
.facts-grid dd {
  margin: 0;
}
/* 单条双向正魔对抗轴 */
.alignment-axis {
  display: grid;
  gap: 8px;
}
.alignment-axis-labels {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
}
.alignment-center-label {
  color: var(--muted);
  font-size: 11px;
}
.alignment-axis-track {
  position: relative;
  height: 10px;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
}
.alignment-fill-zheng {
  position: absolute;
  top: 0;
  right: 50%;
  bottom: 0;
  background: var(--jade, #3f7d5c);
}
.alignment-fill-mo {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  background: var(--cinnabar);
}
.alignment-axis-tick {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 2px;
  transform: translateX(-50%);
  background: var(--strong);
}
.alignment-side {
  font-size: 12px;
  letter-spacing: 1px;
}
.alignment-side.is-zheng {
  color: var(--jade, #3f7d5c);
}
.alignment-side.is-mo {
  color: var(--cinnabar);
}
.alignment-note {
  margin: 2px 0 0;
}
</style>
