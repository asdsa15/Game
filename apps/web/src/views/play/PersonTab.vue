<script setup lang="ts">
/**
 * 人物页（左画右卷双舱）：放大左舱水墨肖像画框，右舱将双进度条并排、道基收为四列横带，
 * 正魔规则说明改为点击展开，压缩常规高度以贴合单屏浏览。纯展示，不读 store。
 */
import { computed, ref } from 'vue';
import { resolveUiStage } from '../../ui-art';
import PlanBArt from '../../components/PlanBArt.vue';
import ShenxingMortalCard from '../../components/ShenxingMortalCard.vue';
import PastShadowCard from '../../components/PastShadowCard.vue';
import BodyRootDrawer from '../../components/BodyRootDrawer.vue';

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

const showDaoTip = ref(false);
const showBodyRoot = ref(false);

function pairRatio(pair: readonly (number | string)[]): number {
  const now = Number(String(pair[0] ?? 0).replace(/,/g, ''));
  const max = Number(String(pair[1] ?? 0).replace(/,/g, ''));
  if (!Number.isFinite(now) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, now / max));
}

const bannerUrl = computed(() => resolveUiStage('ui_stage_portrait_scroll'));
/** 缺立绘（神道 / 身份未定）时的挂轴底框与题签。 */
const portraitScroll = bannerUrl;
const xiuweiRatio = computed(() => pairRatio(props.xiuwei));
const lifeRatio = computed(() => pairRatio(props.life));
</script>

<template>
  <section class="tab-page person-page">
    <div class="play-split person-split">
      <aside class="play-split-stage person-stage" :aria-label="`${name} · ${realmName}`">
        <div class="play-stage-top person-stage-top">
          <span v-if="lingqiName" class="play-frosted person-stage-pill">
            灵气 · {{ lingqiName }}
          </span>
          <span class="play-frosted person-stage-pill tnum">灵石 · {{ stones }}</span>
        </div>
        <div class="person-stage-center">
          <div class="person-portrait" :aria-label="`${name} · ${realmName}`">
            <PlanBArt
              v-if="portraitArtKey"
              :art-key="portraitArtKey"
              :label="`${name} · ${realmName}`"
              shape="portrait"
              eager
            />
            <div v-else class="person-portrait-fallback" data-testid="person-portrait-fallback">
              <img
                v-if="portraitScroll"
                class="person-portrait-scroll"
                :src="portraitScroll"
                alt=""
                aria-hidden="true"
              />
              <div class="person-portrait-tag">
                <b>{{ name }}</b>
                <span>{{ realmName }}</span>
                <span v-if="pathHint" class="person-path-tag">{{ pathHint }}</span>
              </div>
            </div>
          </div>
          <span v-if="pathHint && portraitArtKey" class="play-frosted person-path-tag">{{
            pathHint
          }}</span>
        </div>
        <div class="play-stage-bottom person-stage-foot">
          <h2 class="person-name">{{ name }}</h2>
          <div class="person-capsules">
            <span class="wd-badge gold">{{ realmName }}</span>
            <span class="wd-badge jade">{{ cultivationLabel }}</span>
            <span class="wd-badge" :class="alignmentTone">{{ alignmentText }}</span>
          </div>
          <p class="person-gongfa" :title="gongfaText">主修 · {{ gongfaText }}</p>
        </div>
      </aside>

      <div class="play-split-pane person-pane">
        <section class="play-card person-meters-card" aria-label="当前修炼进度">
          <div class="person-meters-grid" :class="{ 'is-single': life.length < 2 }">
            <div class="person-meter">
              <div class="person-meter-head">
                <span>修为</span>
                <b class="tnum is-jade">{{ xiuwei[0] }} / {{ xiuwei[1] }}</b>
              </div>
              <i class="wd-bar jade person-bar" aria-hidden="true">
                <i class="wd-bar-fill" :style="{ '--bar-value': xiuweiRatio }"></i>
              </i>
            </div>
            <div v-if="life.length >= 2" class="person-meter">
              <div class="person-meter-head">
                <span>寿元</span>
                <b class="tnum is-gold">{{ life[0] }} / {{ life[1] }}</b>
              </div>
              <i class="wd-bar gold person-bar" aria-hidden="true">
                <i class="wd-bar-fill" :style="{ '--bar-value': lifeRatio }"></i>
              </i>
            </div>
          </div>
        </section>

        <section class="play-card person-attrs-card" aria-label="人物核心属性">
          <div class="play-kicker">
            <h3>核心属性</h3>
            <span class="note">身骨与根基</span>
          </div>
          <dl class="combat-grid">
            <div class="combat-chip tone-cinnabar">
              <dt>气血</dt>
              <dd :title="String(hpMax)">{{ hpMax }}</dd>
            </div>
            <div class="combat-chip tone-spirit">
              <dt>真元</dt>
              <dd :title="String(mpMax)">{{ mpMax }}</dd>
            </div>
            <div class="combat-chip tone-gold">
              <dt>淬体</dt>
              <dd :title="`${quench} 阶`">{{ quench }} 阶</dd>
            </div>
            <div class="combat-chip tone-spirit">
              <dt>体质</dt>
              <dd>
                <button
                  type="button"
                  class="combat-chip-link"
                  data-testid="person-body-toggle"
                  :aria-expanded="showBodyRoot"
                  :title="bodyName"
                  @click="showBodyRoot = !showBodyRoot"
                >
                  {{ bodyName }} ▾
                </button>
              </dd>
            </div>
            <div class="combat-chip tone-jade">
              <dt>灵根</dt>
              <dd>
                <button
                  type="button"
                  class="combat-chip-link"
                  data-testid="person-root-toggle"
                  :aria-expanded="showBodyRoot"
                  :title="rootName"
                  @click="showBodyRoot = !showBodyRoot"
                >
                  {{ rootName }} ▾
                </button>
              </dd>
            </div>
            <div class="combat-chip tone-gold">
              <dt>声望</dt>
              <dd :title="fame">{{ fame }}</dd>
            </div>
          </dl>
        </section>

        <BodyRootDrawer v-if="showBodyRoot" @close="showBodyRoot = false" />

        <section class="play-card person-dao-card" aria-label="道基与正魔">
          <div class="play-kicker">
            <h3>道基与正魔</h3>
            <div class="dao-head-right">
              <span class="wd-badge" :class="alignmentTone">{{ alignmentText }}</span>
              <button
                type="button"
                class="dao-tip-btn"
                :aria-expanded="showDaoTip"
                aria-label="切换正魔轴规则说明"
                @click="showDaoTip = !showDaoTip"
              >
                {{ showDaoTip ? '收起' : '说明' }}
              </button>
            </div>
          </div>
          <dl class="facts-grid">
            <div class="fact-row">
              <dt>功法</dt>
              <dd :title="gongfaText">{{ gongfaText }}</dd>
            </div>
            <div class="fact-row">
              <dt>五行</dt>
              <dd :title="elementText">{{ elementText }}</dd>
            </div>
            <div class="fact-row">
              <dt>功德</dt>
              <dd class="tnum is-jade">{{ Math.round(merit) }}</dd>
            </div>
            <div class="fact-row">
              <dt>业障</dt>
              <dd class="tnum is-cinnabar">{{ Math.round(karma) }}</dd>
            </div>
          </dl>
          <div class="alignment-axis" aria-label="正魔双向对抗轴">
            <div class="alignment-axis-labels">
              <span class="alignment-side is-zheng tnum">正道 {{ Math.round(merit) }}</span>
              <span class="alignment-center-label">中立</span>
              <span class="alignment-side is-mo tnum">魔道 {{ Math.round(karma) }}</span>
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
            <p v-if="showDaoTip || endingGate" class="note alignment-note">
              {{
                endingGate
                  ? '誓·决之门已开：此世结局将由轴向裁定。'
                  : '轴至 ±100 入道；至 ±300 且功德或业障满 300，可得正道誓或魔道决。'
              }}
            </p>
          </div>
        </section>

        <ShenxingMortalCard />
        <PastShadowCard />
      </div>
    </div>
  </section>
</template>

<style scoped>
.person-page .person-split {
  grid-template-columns: minmax(280px, 40fr) minmax(0, 60fr);
  align-items: stretch;
}
.person-stage {
  display: flex;
  flex-direction: column;
  min-height: 360px;
  justify-content: flex-start;
  background: linear-gradient(180deg, #18211d 0%, #202c26 62%, #141b18 100%);
}
.person-stage-scrim {
  display: none;
}
.person-stage-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
}
.person-stage-pill {
  padding: 2px 9px;
  font-size: 11px;
  line-height: 1.5;
}
.person-stage-center {
  position: relative;
  z-index: 1;
  flex: 1;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 8px;
  padding: 10px 16px 6px;
}
.person-portrait {
  position: relative;
  width: 100%;
  max-width: 100%;
  aspect-ratio: 2 / 3;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 62%, #fff6df);
  border-radius: var(--radius-card);
  background: var(--paper2);
  box-shadow: 0 14px 32px rgba(15, 20, 17, 0.42);
}
.person-portrait :deep(.plan-b-art),
.person-portrait :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.person-portrait :deep(.plan-b-art.is-portrait) {
  width: 100%;
  height: 100%;
}
.person-portrait :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 20%;
}
.person-portrait-fallback {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background: linear-gradient(180deg, #26332c, #18211d);
}
.person-portrait-tag {
  position: relative;
  z-index: 1;
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 8px 12px;
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  color: var(--strong);
  text-align: center;
}
.person-portrait-tag b {
  font-family: var(--font-title);
  font-size: 17px;
  letter-spacing: 2px;
}
.person-portrait-tag span {
  font-size: 11.5px;
  color: var(--muted);
}
.person-portrait-tag .person-path-tag {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--gold) 45%, var(--edge-faint));
  border-radius: 999px;
  background: transparent;
  color: var(--jade-deep);
  font-size: 11px;
}
.person-path-tag {
  padding: 2px 10px;
  font-size: 11px;
  letter-spacing: 0.5px;
}
.person-stage-foot {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding-top: 12px;
  padding-bottom: 14px;
  text-align: center;
}
.person-name {
  margin: 0;
  color: #f7f2e7;
  font-family: var(--font-title);
  font-size: 25px;
  font-weight: 600;
  letter-spacing: 4px;
  line-height: 1.15;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.person-capsules {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
}
.person-capsules .wd-badge {
  background: color-mix(in srgb, var(--paper) 90%, transparent);
  backdrop-filter: blur(6px);
}
.person-gongfa {
  max-width: 100%;
  margin: 0;
  overflow: hidden;
  color: rgba(247, 242, 231, 0.88);
  font-size: 12px;
  letter-spacing: 0.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.person-meters-card {
  padding: 10px 13px;
}
.person-meters-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.person-meters-grid.is-single {
  grid-template-columns: minmax(0, 1fr);
}
.person-attrs-card,
.person-dao-card {
  display: grid;
  gap: 8px;
  padding: 10px 13px;
}
.person-meter {
  display: grid;
  gap: 4px;
}
.person-meter-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  color: var(--muted);
}
.person-meter-head b.is-jade,
.fact-row dd.is-jade {
  color: var(--jade-deep);
}
.person-meter-head b.is-gold {
  color: color-mix(in srgb, var(--gold) 76%, var(--strong));
}
.fact-row dd.is-cinnabar {
  color: var(--cinnabar);
}
.person-bar {
  height: 7px;
}
.combat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin: 0;
}
.combat-chip {
  --tone: var(--jade-deep);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding: 5px 10px;
  border: 1px solid color-mix(in srgb, var(--tone) 26%, var(--edge-faint));
  border-radius: 999px;
  background: color-mix(in srgb, var(--tone) 7%, var(--paper));
}
.combat-chip-link {
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.combat-chip-link:hover {
  text-decoration: underline;
}
.combat-chip.tone-jade {
  --tone: var(--jade-deep);
}
.combat-chip.tone-spirit {
  --tone: var(--spirit);
}
.combat-chip.tone-gold {
  --tone: color-mix(in srgb, var(--gold) 76%, var(--strong));
}
.combat-chip.tone-cinnabar {
  --tone: var(--cinnabar);
}
.combat-chip dt {
  flex: none;
  color: var(--muted);
  font-size: 11px;
}
.combat-chip dd {
  margin: 0;
  overflow: hidden;
  color: var(--tone);
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dao-head-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.dao-tip-btn {
  padding: 1px 7px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--muted);
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
}
.dao-tip-btn:hover {
  border-color: var(--edge);
  color: var(--strong);
}
.facts-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
}
.fact-row {
  display: grid;
  gap: 1px;
  min-width: 0;
  padding: 5px 9px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.fact-row dt {
  color: var(--muted);
  font-size: 10.5px;
}
.fact-row dd {
  margin: 0;
  overflow: hidden;
  color: var(--strong);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.alignment-axis {
  display: grid;
  gap: 5px;
  padding-top: 7px;
  border-top: 1px dashed var(--edge-faint);
}
.alignment-axis-labels {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
}
.alignment-center-label {
  color: var(--muted);
  font-size: 10.5px;
}
.alignment-axis-track {
  position: relative;
  height: 8px;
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
.alignment-side.is-zheng {
  color: var(--jade-deep);
}
.alignment-side.is-mo {
  color: var(--cinnabar);
}
.alignment-note {
  margin: 2px 0 0;
  padding: 4px 8px;
  border-radius: var(--radius-soft);
  background: var(--paper2);
  font-size: 11px;
}
/* 挂轴底框：绝对定位在肖像区底层，肖像压其上，文字不叠图。 */
.person-portrait-scroll {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 0.72;
  pointer-events: none;
  z-index: 0;
}
@media (max-width: 880px) {
  .person-page .person-split {
    grid-template-columns: minmax(0, 1fr);
  }
  .person-stage {
    display: grid;
    grid-template-columns: minmax(0, 46%) minmax(0, 1fr);
    grid-template-areas:
      'top top'
      'center foot';
    align-items: center;
    min-height: 0;
  }
  .person-stage-top {
    grid-area: top;
  }
  .person-stage-center {
    grid-area: center;
    padding: 6px 6px 10px 10px;
  }
  .person-stage-foot {
    grid-area: foot;
    justify-items: start;
    padding: 6px 12px 10px 4px;
    text-align: left;
  }
  .person-portrait {
    aspect-ratio: 4 / 5;
  }
  .person-portrait :deep(img) {
    object-position: 50% 16%;
  }
  .person-capsules {
    justify-content: flex-start;
  }
  .person-name {
    font-size: 21px;
    letter-spacing: 2px;
  }
}
@media (max-width: 600px) {
  .person-meters-grid,
  .combat-grid,
  .facts-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
