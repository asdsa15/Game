<script setup lang="ts">
/**
 * 主界面动态洞府 / 神庙实景画卷（第一阶段）：
 * - 实景随仙道洞府 / 神道柱位与节气自动切换，叠加呼吸景深与 24 粒节气微尘；
 * - 中央呈现主角立绘、五行灵韵修为光环、修炼/闭关/静养时的聚灵波纹与飘字反馈；
 * - 下缘呈现主战灵兽与至交故人同框，顶部挂载「天时 × 灵脉」联动灵签。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { cultivateProgressOf, warBeast } from '@wendao/core';
import SceneImage from '../../components/SceneImage.vue';
import PlanBArt from '../../components/PlanBArt.vue';
import SeasonWeather from '../../components/SeasonWeather.vue';
import FxSprite from '../../components/FxSprite.vue';
import {
  beastEvolSceneKey,
  beastSceneKey,
  fixedSceneKey,
  pillarSceneKey,
  sceneKey,
  type SceneAssetKey,
} from '../../scene-assets';
import { spiritArtKey } from '../../plan-b-art';
import type { UiFxEvent } from '../../ui-art';
import { usePlayContext } from './play-context';

interface StageFloat {
  id: number;
  text: string;
  tone: 'gold' | 'jade' | 'spirit';
}

const props = defineProps<{
  realmName: string;
  xiuwei: readonly (string | number)[];
  breakReady: boolean;
  breakNeed: number;
  breakGap: string | number;
  xiuweiNow: number;
  xiuweiRatio: string | number;
  cultivation: string;
  secludeOpen?: boolean;
}>();

defineEmits<{
  'open-map': [];
  'open-encounter': [];
  'open-seclude': [];
}>();

const {
  game,
  cultivate,
  legacy,
  portraitArtKey,
  currentSeason,
  railLingqiName,
  railNpcs,
  caveAlert,
  selectTab,
  num,
} = usePlayContext();
/** B8：舞台上的破境状态也必须读真实资格，不能只看修为是否到顶。 */
const cultivationProgress = computed(() =>
  game.state ? cultivateProgressOf(game.state, CONTENT) : null,
);
const actualBreakReady = computed(() => cultivationProgress.value?.breakReady === true);
const actualBreakLabel = computed(() => cultivationProgress.value?.statusText || '修行进度待查');

// 洞府行事舞台：宽屏取横版原画，窄屏 / 竖屏（390px 冒烟与手机竖持）取竖版；
// 福地升阶 dongtian 与旧灵机洞府图保留为回落。神道分支不取本组图（pillarSceneKey 优先）。
const NARROW_STAGE_MQ = '(max-width: 900px), (orientation: portrait)';
const narrowStageMql =
  typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_STAGE_MQ) : null;
const isNarrowStage = ref(narrowStageMql?.matches ?? false);
const onNarrowStageChange = (event: MediaQueryListEvent): void => {
  isNarrowStage.value = event.matches;
};
narrowStageMql?.addEventListener('change', onNarrowStageChange);
onBeforeUnmount(() => {
  narrowStageMql?.removeEventListener('change', onNarrowStageChange);
});

const stageSceneKey = computed<SceneAssetKey>(() => {
  if (props.cultivation === 'shen') {
    return (
      pillarSceneKey(cultivate.value?.pillar) ??
      sceneKey('dongtian') ??
      fixedSceneKey('dongfu') ??
      'wild'
    );
  }
  return (
    sceneKey(isNarrowStage.value ? 'front_scene_dongfu_stage_vert' : 'front_scene_dongfu_stage') ??
    sceneKey('dongtian') ??
    fixedSceneKey('dongfu') ??
    'wild'
  );
});

const seasonTone = computed(() => {
  if (currentSeason.value === '春') return 'spring';
  if (currentSeason.value === '夏') return 'summer';
  if (currentSeason.value === '秋') return 'autumn';
  if (currentSeason.value === '冬') return 'winter';
  return 'spring';
});

const primaryElement = computed(() => String(cultivate.value?.rootEls?.[0] ?? ''));
const elementAuraMap: Record<string, string> = {
  metal: '#e7c67b',
  wood: '#62b38a',
  water: '#63a8c9',
  fire: '#df785c',
  earth: '#c89b62',
  thunder: '#9d8ad6',
  ice: '#89c4dc',
};
const auraColor = computed(() => elementAuraMap[primaryElement.value] ?? '#e6c67e');

const ratioPct = computed(() => {
  if (actualBreakReady.value) return 100;
  if (Number.isFinite(props.breakNeed) && props.breakNeed > 0) {
    return Math.max(0, Math.min(100, (props.xiuweiNow / props.breakNeed) * 100));
  }
  const raw = Number.parseFloat(String(props.xiuweiRatio ?? 0));
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
});

const activeBeast = computed(() => {
  const beast = warBeast(legacy.value);
  if (!beast) return null;
  const evol = Number(beast.evol ?? 1);
  const scene = (evol >= 2 ? beastEvolSceneKey(beast.id, evol) : null) ?? beastSceneKey(beast.id);
  return {
    name: String(beast.name ?? '灵兽'),
    evol,
    bond: Math.round(num(beast.bond)),
    scene,
    artKey: spiritArtKey(String(beast.id ?? '')),
  };
});

const leadNpc = computed(() => railNpcs.value[0] ?? null);

const isPulsing = ref(false);
const stageFx = ref<{ key: number; event: UiFxEvent } | null>(null);
const floats = ref<StageFloat[]>([]);
let seq = 0;
let pulseTimer = 0;
const floatTimers = new Map<number, number>();

function triggerPulse(event: UiFxEvent): void {
  isPulsing.value = false;
  window.clearTimeout(pulseTimer);
  requestAnimationFrame(() => {
    isPulsing.value = true;
    stageFx.value = { key: ++seq, event };
    pulseTimer = window.setTimeout(() => {
      isPulsing.value = false;
    }, 1050);
  });
}

function pushFloat(text: string, tone: StageFloat['tone']): void {
  const id = ++seq;
  floats.value = [...floats.value, { id, text, tone }].slice(-4);
  const timer = window.setTimeout(() => {
    floats.value = floats.value.filter((item) => item.id !== id);
    floatTimers.delete(id);
  }, 1250);
  floatTimers.set(id, timer);
}

watch(
  () =>
    [
      num(cultivate.value?.xiuwei),
      num(legacy.value.hp),
      num(legacy.value.mp),
      num(cultivate.value?.xianghuo),
      num(cultivate.value?.age),
      actualBreakReady.value,
    ] as const,
  (curr, prev) => {
    if (!prev) return;
    const dx = Math.round(curr[0] - prev[0]);
    const dhp = Math.round(curr[1] - prev[1]);
    const dmp = Math.round(curr[2] - prev[2]);
    const dxh = Math.round(curr[3] - prev[3]);
    const dage = Math.round(curr[4] - prev[4]);
    const justReady = curr[5] && !prev[5];

    if (justReady) {
      triggerPulse('fx_breakthrough');
      pushFloat('境满 · 可破境', 'gold');
      return;
    }
    if (dx > 0) {
      triggerPulse('fx_spirit_activate');
      pushFloat(`修为 +${dx.toLocaleString('zh-CN')}`, 'gold');
    } else if (dxh > 0) {
      triggerPulse('fx_spirit_activate');
      pushFloat(`香火 +${dxh.toLocaleString('zh-CN')}`, 'gold');
    } else if (dhp > 0) {
      triggerPulse('fx_heal');
      pushFloat(`气血 +${dhp.toLocaleString('zh-CN')}`, 'jade');
    } else if (dmp > 0) {
      triggerPulse('fx_spirit_activate');
      pushFloat(`灵力 +${dmp.toLocaleString('zh-CN')}`, 'spirit');
    }
    if (dage > 0 && dx > 0) {
      pushFloat(`岁月 +${dage} 载`, 'spirit');
    }
  },
);

onBeforeUnmount(() => {
  window.clearTimeout(pulseTimer);
  for (const timer of floatTimers.values()) window.clearTimeout(timer);
  floatTimers.clear();
});
</script>

<template>
  <aside
    class="play-split-stage sanctuary-stage"
    :class="[`is-${seasonTone}`, { 'is-pulsing': isPulsing, 'has-alert': !!caveAlert }]"
    :style="{ '--aura-color': auraColor }"
    aria-label="洞府动态画卷"
  >
    <SceneImage
      :asset-key="stageSceneKey"
      :alt="cultivation === 'shen' ? '神庙香火实景' : '洞府灵山实景'"
      class="play-stage-bg sanctuary-bg"
      eager
    />
    <div class="play-stage-scrim sanctuary-scrim" aria-hidden="true"></div>
    <SeasonWeather :season="currentSeason || '春'" ambient class="sanctuary-particles" />
    <FxSprite v-if="stageFx" :key="stageFx.key" :event="stageFx.event" class="sanctuary-fx" />

    <div class="play-stage-top sanctuary-top">
      <div class="sanctuary-env">
        <span class="play-frosted sanctuary-chip">
          <SeasonWeather :season="currentSeason || '春'" />
        </span>
        <button
          type="button"
          class="play-frosted sanctuary-chip sanctuary-chip--btn"
          data-testid="sanctuary-cave"
          :title="caveAlert || '查看洞府与灵脉加成'"
          @click="selectTab('cave')"
        >
          <i v-if="caveAlert" class="sanctuary-dot is-danger" aria-hidden="true"></i>
          灵脉 · {{ railLingqiName }}
        </button>
      </div>
      <span class="play-frosted sanctuary-pct tnum">{{ Math.round(ratioPct) }}%</span>
    </div>

    <div class="sanctuary-center">
      <button
        type="button"
        class="sanctuary-orb"
        :class="{ 'is-ready': actualBreakReady, 'is-pulsing': isPulsing }"
        :style="{ '--ac-pct': `${ratioPct}%` }"
        data-testid="sanctuary-cultivate"
        :aria-expanded="secludeOpen === true"
        aria-label="修行台 · 展开闭关年数"
        @click="$emit('open-seclude')"
      >
        <span class="sanctuary-wave" aria-hidden="true"></span>
        <span class="sanctuary-wave is-delay" aria-hidden="true"></span>
        <span class="sanctuary-orb-inner">
          <span v-if="portraitArtKey" class="sanctuary-avatar">
            <PlanBArt :art-key="portraitArtKey" :label="realmName" size="sm" />
          </span>
          <span class="sanctuary-realm">{{ realmName }}</span>
          <strong class="sanctuary-val tnum">{{ xiuwei[0] }} / {{ xiuwei[1] }}</strong>
          <span
            class="sanctuary-gap"
            :class="{ 'is-ready': actualBreakReady }"
            :title="cultivationProgress?.statusHint || actualBreakLabel"
            data-testid="sanctuary-break-status"
          >
            {{ actualBreakLabel }}
          </span>
        </span>
      </button>
      <span class="sanctuary-hint">修行台 · 点此闭关</span>

      <div class="sanctuary-floats" aria-hidden="true">
        <span
          v-for="item in floats"
          :key="item.id"
          class="sanctuary-float"
          :class="`is-${item.tone}`"
        >
          {{ item.text }}
        </span>
      </div>
    </div>

    <div class="play-stage-bottom sanctuary-foot">
      <div v-if="activeBeast || leadNpc" class="sanctuary-companions">
        <span
          v-if="activeBeast"
          class="sanctuary-mate"
          :title="`主战灵兽 ${activeBeast.name} · 第 ${activeBeast.evol} 阶 · 亲密 ${activeBeast.bond}`"
        >
          <span class="sanctuary-mate-art">
            <SceneImage
              v-if="activeBeast.scene"
              :asset-key="activeBeast.scene"
              :alt="activeBeast.name"
            />
            <PlanBArt v-else :art-key="activeBeast.artKey" :label="activeBeast.name" size="sm" />
          </span>
          <span class="sanctuary-mate-copy">
            <b>{{ activeBeast.name }}</b>
            <small>主战 · 第 {{ activeBeast.evol }} 阶</small>
          </span>
        </span>
        <button
          v-if="leadNpc"
          type="button"
          class="sanctuary-mate is-clickable"
          :title="`至交 ${leadNpc.name} · 好感 ${leadNpc.fav}`"
          @click="selectTab('relations')"
        >
          <span class="sanctuary-mate-art">
            <PlanBArt :art-key="leadNpc.artKey" :label="leadNpc.name" size="sm" />
          </span>
          <span class="sanctuary-mate-copy">
            <b>{{ leadNpc.name }}</b>
            <small>好感 {{ leadNpc.fav }}</small>
          </span>
        </button>
      </div>

      <div class="sanctuary-heading">
        <h2>{{ cultivation === 'shen' ? '香火神庭' : '洞府修行' }}</h2>
        <p>尘世诸事，各占一旬。</p>
      </div>

      <div class="sanctuary-links">
        <button
          class="play-frosted sanctuary-link"
          type="button"
          data-testid="link-world-map"
          @click="$emit('open-map')"
        >
          世界舆图 · 五州形胜 →
        </button>
        <button
          class="play-frosted sanctuary-link"
          type="button"
          data-testid="link-encounter"
          @click="$emit('open-encounter')"
        >
          奇遇事件 · 眼前机缘 →
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
@keyframes sanctuary-drift {
  0% {
    transform: scale(1.02) translate3d(0, 0, 0);
  }
  100% {
    transform: scale(1.09) translate3d(-1.6%, -1.2%, 0);
  }
}

@keyframes sanctuary-wave {
  0% {
    opacity: 0.72;
    transform: scale(1.22);
  }
  100% {
    opacity: 0;
    transform: scale(0.92);
  }
}

@keyframes sanctuary-float-up {
  0% {
    opacity: 0;
    transform: translateY(10px) scale(0.92);
  }
  18% {
    opacity: 1;
    transform: translateY(0) scale(1.03);
  }
  100% {
    opacity: 0;
    transform: translateY(-34px) scale(0.96);
  }
}

.sanctuary-stage {
  min-height: 290px;
  background: #17201c;
  overflow: hidden;
}
.sanctuary-stage.has-alert {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--cinnabar) 56%, transparent);
}
.sanctuary-bg {
  border: 0;
  border-radius: 0;
}
.sanctuary-bg :deep(img) {
  animation: sanctuary-drift 20s ease-in-out infinite alternate;
  will-change: transform;
}
.sanctuary-scrim {
  background: linear-gradient(
    180deg,
    rgba(12, 18, 16, 0.5) 0%,
    rgba(12, 18, 16, 0.16) 36%,
    rgba(12, 18, 16, 0.36) 62%,
    rgba(12, 18, 16, 0.88) 100%
  );
}
.sanctuary-particles {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.sanctuary-stage.is-spring .sanctuary-particles {
  color: #8ee0ba;
}
.sanctuary-stage.is-summer .sanctuary-particles {
  color: #f0cf82;
}
.sanctuary-stage.is-autumn .sanctuary-particles {
  color: #e4a367;
}
.sanctuary-stage.is-winter .sanctuary-particles {
  color: #d9edf7;
}
.sanctuary-fx {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}
.sanctuary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.sanctuary-env {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}
.sanctuary-chip,
.sanctuary-pct {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.sanctuary-chip :deep(.season-weather) {
  gap: 3px;
  color: inherit;
  font-size: 11px;
}
.sanctuary-chip :deep(.season-weather__season) {
  width: 15px;
  height: 15px;
}
.sanctuary-chip :deep(.season-weather__weather) {
  display: none;
}
.sanctuary-chip--btn {
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 140ms ease;
}
.sanctuary-chip--btn:hover {
  border-color: var(--gold);
}
.sanctuary-dot.is-danger {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cinnabar);
}
.sanctuary-center {
  position: relative;
  z-index: 2;
  display: grid;
  place-items: center;
  padding: 6px 12px;
}
.sanctuary-orb {
  position: relative;
  display: grid;
  place-items: center;
  width: 170px;
  height: 170px;
  padding: 5px;
  border: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  appearance: none;
  border-radius: 50%;
  background: conic-gradient(
    from -90deg,
    var(--aura-color, #e6c67e) 0%,
    var(--jade, #4b8f7a) var(--ac-pct, 0%),
    rgba(255, 246, 230, 0.2) var(--ac-pct, 0%) 100%
  );
  box-shadow:
    0 0 24px color-mix(in srgb, var(--aura-color, #e6c67e) 26%, transparent),
    0 10px 26px rgba(8, 12, 10, 0.42);
  transition: box-shadow 260ms ease;
}
.sanctuary-orb.is-ready {
  box-shadow:
    0 0 0 4px rgba(230, 198, 126, 0.34),
    0 0 32px rgba(230, 198, 126, 0.42),
    0 10px 28px rgba(8, 12, 10, 0.45);
}
.sanctuary-orb:focus-visible {
  outline: 2px solid var(--gold-bright, #e6c67e);
  outline-offset: 4px;
}
.sanctuary-hint {
  margin-top: 4px;
  color: rgba(255, 246, 230, 0.78);
  font-size: 10.5px;
  letter-spacing: 1px;
}
.sanctuary-wave {
  position: absolute;
  inset: -8px;
  border: 1.5px solid var(--aura-color, #e6c67e);
  border-radius: 50%;
  opacity: 0;
  pointer-events: none;
}
.sanctuary-orb.is-pulsing .sanctuary-wave {
  animation: sanctuary-wave 0.9s ease-out forwards;
}
.sanctuary-orb.is-pulsing .sanctuary-wave.is-delay {
  animation-delay: 180ms;
}
.sanctuary-orb-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 100%;
  height: 100%;
  padding: 10px;
  border: 1px solid rgba(255, 246, 230, 0.24);
  border-radius: 50%;
  background: rgba(14, 21, 18, 0.76);
  backdrop-filter: blur(8px);
  color: #fff6e6;
  text-align: center;
}
.sanctuary-avatar {
  width: 44px;
  height: 44px;
  margin-bottom: 2px;
  border-radius: 50%;
  overflow: hidden;
  border: 1.5px solid color-mix(in srgb, var(--aura-color, #e6c67e) 72%, #fff);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.sanctuary-avatar :deep(.plan-b-art) {
  width: 100%;
  height: 100%;
}
.sanctuary-realm {
  color: #efd49a;
  font-family: var(--font-title);
  font-size: 12.5px;
  letter-spacing: 1px;
  line-height: 1.25;
}
.sanctuary-val {
  color: #fffaf0;
  font-size: 17px;
  font-weight: 600;
  line-height: 1.2;
}
.sanctuary-gap {
  color: rgba(255, 246, 230, 0.76);
  font-size: 10.5px;
}
.sanctuary-gap.is-ready {
  color: #f3d592;
  font-weight: 600;
}
.sanctuary-floats {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}
.sanctuary-float {
  position: absolute;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #fffaf0;
  background: rgba(16, 22, 19, 0.82);
  border: 1px solid rgba(255, 244, 216, 0.36);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.65);
  animation: sanctuary-float-up 1.2s ease-out forwards;
}
.sanctuary-float.is-gold {
  color: #ffe29e;
  border-color: rgba(242, 206, 128, 0.62);
}
.sanctuary-float.is-jade {
  color: #9ff0cc;
  border-color: rgba(122, 218, 178, 0.62);
}
.sanctuary-float.is-spirit {
  color: #b7e2ff;
  border-color: rgba(146, 204, 244, 0.56);
}
.sanctuary-foot {
  display: grid;
  gap: 7px;
  padding: 10px 14px 13px;
}
.sanctuary-companions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.sanctuary-mate {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 3px 8px 3px 4px;
  border: 1px solid rgba(255, 246, 230, 0.24);
  border-radius: 999px;
  background: rgba(16, 24, 20, 0.64);
  backdrop-filter: blur(6px);
  color: #fff6e6;
  font: inherit;
  text-align: left;
}
.sanctuary-mate.is-clickable {
  cursor: pointer;
  transition: border-color 140ms ease;
}
.sanctuary-mate.is-clickable:hover {
  border-color: var(--gold-bright, #e6c67e);
}
.sanctuary-mate-art {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  border: 1px solid rgba(255, 246, 230, 0.32);
}
.sanctuary-mate-art :deep(.scene-image),
.sanctuary-mate-art :deep(.plan-b-art) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.sanctuary-mate-copy {
  display: grid;
  line-height: 1.15;
}
.sanctuary-mate-copy b {
  font-size: 11px;
  font-weight: 600;
  color: #fffaf0;
}
.sanctuary-mate-copy small {
  font-size: 9.5px;
  color: rgba(255, 246, 230, 0.72);
}
.sanctuary-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.sanctuary-heading h2 {
  margin: 0;
  color: #fff6e6;
  font-family: var(--font-title);
  font-size: 18px;
  font-weight: 500;
  letter-spacing: 3px;
}
.sanctuary-heading p {
  margin: 0;
  color: rgba(255, 246, 230, 0.8);
  font-size: 11.5px;
}
.sanctuary-links {
  display: grid;
  gap: 6px;
}
.sanctuary-link {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-width: 240px;
  justify-self: center;
  min-height: 32px;
  padding: 4px 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}
.sanctuary-link:hover {
  border-color: var(--gold);
  background: color-mix(in srgb, var(--paper) 96%, transparent);
}
@media (max-width: 879px) {
  .sanctuary-orb {
    width: 146px;
    height: 146px;
  }
  .sanctuary-avatar {
    width: 34px;
    height: 34px;
  }
  .sanctuary-val {
    font-size: 15px;
  }
  .sanctuary-links {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 520px) {
  .sanctuary-links {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sanctuary-bg :deep(img),
  .sanctuary-orb.is-pulsing .sanctuary-wave,
  .sanctuary-float {
    animation: none;
  }
  .sanctuary-link,
  .sanctuary-chip--btn,
  .sanctuary-mate.is-clickable {
    transition: none;
  }
}
</style>
