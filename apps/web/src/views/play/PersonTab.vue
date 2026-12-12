<script setup lang="ts">
/**
 * 人物页（从 PlayView 拆出）：角色名片 + 道基 + 正魔轴。
 * 纯展示：数值与文案均由父层算好传入，不读 store。
 */
import PageHeader from '../../components/ui/PageHeader.vue';
import SectionCard from '../../components/ui/SectionCard.vue';
import PlanBArt from '../../components/PlanBArt.vue';
import SceneImage from '../../components/SceneImage.vue';
import ShenxingMortalCard from '../../components/ShenxingMortalCard.vue';

defineProps<{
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
</script>

<template>
  <section class="tab-page person-page">
    <PageHeader title="人物" note="道基在身，山河入卷。" banner="ui_banner_renwu" />
    <!-- P5 角色名片（规格书 §6.5）：左立绘 / 中身份胶囊 / 右核心属性，约 200–220px。
         立绘沿用现有 realmArtKey 主角体系。 -->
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
      </div>
      <dl class="person-stats">
        <div>
          <dt>修为</dt>
          <dd>{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
        </div>
        <div>
          <dt>寿元</dt>
          <dd>{{ life[0] }} / {{ life[1] }}</dd>
        </div>
        <div>
          <dt>灵气</dt>
          <dd>{{ lingqiName }}</dd>
        </div>
        <div>
          <dt>灵石</dt>
          <dd>{{ stones }}</dd>
        </div>
        <div>
          <dt>声望</dt>
          <dd>{{ fame }}</dd>
        </div>
        <div>
          <dt>体质</dt>
          <dd>{{ bodyName }}</dd>
        </div>
      </dl>
    </section>
    <!-- L7：战斗属性宫格（截图 4 范式）——气血/真元/淬体等真实战斗数值。 -->
    <section class="combat-grid" aria-label="战斗属性">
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
        <dt>修为</dt>
        <dd>{{ xiuwei[0] }} / {{ xiuwei[1] }}</dd>
      </div>
      <div class="combat-chip tone-gold">
        <dt>寿元</dt>
        <dd>{{ life[0] }} / {{ life[1] }}</dd>
      </div>
      <div class="combat-chip tone-spirit">
        <dt>灵气</dt>
        <dd>{{ lingqiName }}</dd>
      </div>
    </section>
    <ShenxingMortalCard />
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
    <!-- §5 / 方案 A §4.3：正魔轴双进度（±100 入道，±300 且功德/业障满 300 触发誓·决结局）。 -->
    <SectionCard title="正魔轴" :hint="alignmentText">
      <div class="alignment-track" aria-label="正魔轴双进度">
        <div class="alignment-row">
          <span class="alignment-side is-zheng">正道 {{ Math.round(merit) }}</span>
          <div
            class="wd-bar zheng"
            role="progressbar"
            aria-label="正道进度"
            aria-valuemin="0"
            aria-valuemax="300"
            :aria-valuenow="Math.min(300, Math.round(merit))"
          >
            <i class="wd-bar-fill" :style="{ '--bar-value': ratioZheng }"></i>
          </div>
        </div>
        <div class="alignment-row">
          <span class="alignment-side is-mo">魔道 {{ Math.round(karma) }}</span>
          <div
            class="wd-bar mo"
            role="progressbar"
            aria-label="魔道进度"
            aria-valuemin="0"
            aria-valuemax="300"
            :aria-valuenow="Math.min(300, Math.round(karma))"
          >
            <i class="wd-bar-fill" :style="{ '--bar-value': ratioMo }"></i>
          </div>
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
/* P5 角色名片（规格书 §6.5）：左立绘 / 中身份胶囊 / 右核心属性，整卡约 200–220px。 */
.person-card {
  display: grid;
  grid-template-columns: 128px minmax(0, 1fr) minmax(160px, auto);
  gap: 18px;
  align-items: center;
  min-height: 200px;
  padding: 14px 16px;
  margin-bottom: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--jade) 6%, var(--panel-surface)),
    var(--panel-surface) 55%,
    color-mix(in srgb, var(--gold) 6%, var(--panel-surface))
  );
  box-shadow: var(--shadow-1);
}
.person-portrait {
  width: 128px;
  height: 176px;
  overflow: hidden;
  border: 1px solid var(--gold-dim);
  border-radius: 6px;
  background: var(--paper2);
}
.person-portrait :deep(.plan-b-art),
.person-portrait :deep(.scene-image) {
  width: 100%;
  height: 100%;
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
.person-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 16px;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.person-stats > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 4px;
  border-bottom: 1px dotted var(--edge-faint);
}
.person-stats dt {
  color: var(--muted);
  font-size: 12px;
}
.person-stats dd {
  margin: 0;
  color: var(--strong);
  font-size: 13px;
}
@media (max-width: 1080px) {
  .person-card {
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 14px;
    min-height: 0;
  }
  .person-portrait {
    width: 96px;
    height: 132px;
  }
  .person-stats {
    grid-column: 1 / -1;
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
/* §5：正魔轴双进度（P5：填充迁 .wd-bar 契约结构，颜色走 .zheng/.mo 变体）。 */
.alignment-track {
  display: grid;
  gap: 8px;
}
.alignment-row {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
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
.alignment-row .wd-bar {
  height: 8px;
}
.alignment-note {
  margin: 2px 0 0;
}
</style>
