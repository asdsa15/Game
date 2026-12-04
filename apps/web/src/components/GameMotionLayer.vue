<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { MOTION_DURATION, type MotionCue, type MotionVariant } from '../motion-model';
import type { UiFxEvent } from '../ui-art';
import { useGame } from '../stores/game';
import FxSprite from './FxSprite.vue';
import InkBloom from './InkBloom.vue';
import LightMotion from './LightMotion.vue';

const props = defineProps<{ cue: MotionCue | null }>();
const emit = defineEmits<{ finished: [id: number] }>();

/* 契约 §3.4：全站 FX 帧序列接线——cue 变体映射到 ui-art 八事件帧（缺帧组件自熄，不白屏）。 */
const CUE_FX: Partial<Record<MotionVariant, UiFxEvent>> = {
  'break-success': 'fx_breakthrough',
  'break-fail': 'fx_tribulation',
  victory: 'fx_ascend',
  'natal-tier-1': 'fx_spirit_activate',
  'natal-tier-2': 'fx_spirit_activate',
  'natal-tier-3': 'fx_spirit_activate',
  'natal-tier-4': 'fx_spirit_activate',
};

const game = useGame();
const visible = ref(false);
const cueFx = computed(() => (props.cue ? (CUE_FX[props.cue.variant] ?? null) : null));
const reducedMotion = ref(
  typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
);
let timer: ReturnType<typeof setTimeout> | undefined;
let media: MediaQueryList | null = null;

/* §8.3 入世序列：本会话首次成局才播（PlayView 在创角页也会挂载本组件，
   不能用组件挂载当触发时机）、总计 ≤1s、点任意处或回车/空格/Esc 跳过；reduce 下不播。 */
const ENTER_SEQ_FLAG = 'wendao.enter-seq.v1';
const ENTER_SEQ_DURATION = 840;
const introVisible = ref(false);
let introTimer: ReturnType<typeof setTimeout> | undefined;

function endIntro(): void {
  if (introTimer !== undefined) clearTimeout(introTimer);
  introTimer = undefined;
  introVisible.value = false;
}

watch(
  () => game.hasGame,
  (has, previous) => {
    if (!has || previous === true) return;
    try {
      if (sessionStorage.getItem(ENTER_SEQ_FLAG) === '1') return;
      sessionStorage.setItem(ENTER_SEQ_FLAG, '1');
    } catch {
      // 存储不可用（隐私模式等）时直接跳过序列，不阻塞游戏。
      return;
    }
    if (reducedMotion.value || introVisible.value) return;
    introVisible.value = true;
    introTimer = setTimeout(endIntro, ENTER_SEQ_DURATION);
  },
  { immediate: true },
);

function clearTimer(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function finish(id: number): void {
  clearTimer();
  visible.value = false;
  emit('finished', id);
}

function skip(): void {
  if (props.cue) finish(props.cue.id);
}

function onKeydown(event: KeyboardEvent): void {
  if (
    introVisible.value &&
    (event.key === 'Escape' || event.key === 'Enter' || event.code === 'Space')
  ) {
    event.preventDefault();
    endIntro();
    return;
  }
  if (event.key === 'Escape' && visible.value) {
    event.preventDefault();
    skip();
  }
}

function onMotionPreference(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches;
}

watch(
  () => props.cue?.id,
  (id) => {
    clearTimer();
    if (!id || !props.cue) {
      visible.value = false;
      return;
    }
    visible.value = true;
    const duration = reducedMotion.value ? 700 : MOTION_DURATION[props.cue.variant];
    timer = setTimeout(() => finish(id), duration);
  },
  { immediate: true },
);

onMounted(() => {
  media =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  reducedMotion.value = media?.matches ?? false;
  media?.addEventListener('change', onMotionPreference);
  window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
  clearTimer();
  endIntro();
  media?.removeEventListener('change', onMotionPreference);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="introVisible" class="game-intro" role="status" aria-label="入世" @click="endIntro">
      <div class="game-intro__veil">
        <InkBloom />
        <b class="game-intro__title">问道长生</b>
        <small class="game-intro__hint">山河入卷 · 此一世始</small>
      </div>
      <span class="game-intro__skip" aria-hidden="true">点任意处跳过</span>
    </div>
    <div
      v-if="visible && cue"
      class="game-motion-layer"
      :class="`game-motion-layer--${cue.variant}`"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div :key="cue.id" class="game-motion-layer__cue">
        <FxSprite v-if="cueFx" :key="`fx-${cue.id}`" :event="cueFx" class="game-motion-layer__fx" />
        <LightMotion :variant="cue.variant" class="game-motion-layer__glyph" />
        <b class="game-motion-layer__label">{{ cue.label }}</b>
        <span v-if="cue.detail" class="game-motion-layer__detail">{{ cue.detail }}</span>
      </div>
      <button type="button" class="game-motion-layer__skip" data-testid="motion-skip" @click="skip">
        跳过动效
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.game-intro {
  position: fixed;
  inset: 0;
  z-index: 1300;
  display: grid;
  place-items: center;
  padding: 24px;
  overflow: hidden;
  background: var(--paper);
  cursor: pointer;
}
.game-intro::before {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--ink-wash), var(--paper-grain);
  background-size: var(--paper-grain-size);
}
.game-intro__veil {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 10px;
  text-align: center;
  /* 复用 A 线全站过场淡入（styles.css 全局 keyframes） */
  animation: wd-cutscene-in 760ms ease-in-out both;
}
.game-intro__title {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: clamp(34px, 8vw, 56px);
  letter-spacing: clamp(8px, 2vw, 18px);
  text-indent: clamp(8px, 2vw, 18px);
}
.game-intro__hint {
  color: var(--muted);
  font-size: 13px;
  letter-spacing: 4px;
}
.game-intro__skip {
  position: absolute;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  padding: 5px 13px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-surface) 88%, transparent);
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 2px;
}

.game-motion-layer {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: grid;
  place-items: center;
  overflow: hidden;
  padding: 24px;
  background: radial-gradient(circle at center, rgba(250, 246, 238, 0.76), transparent 48%);
  pointer-events: none;
}

.game-motion-layer__cue {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 8px;
  width: min(100%, 360px);
  min-width: 0;
  color: var(--jade-deep);
  text-align: center;
  text-shadow: 0 1px 8px var(--paper);
}

.game-motion-layer--break-fail .game-motion-layer__cue,
.game-motion-layer--defeat .game-motion-layer__cue {
  color: var(--cinnabar);
}

.game-motion-layer--combo .game-motion-layer__cue,
.game-motion-layer--victory .game-motion-layer__cue {
  color: var(--gold);
}

.game-motion-layer__glyph {
  --motion-size: clamp(92px, 24vw, 148px);
}

.game-motion-layer__fx {
  z-index: -1;
  --fx-width: clamp(220px, 52vw, 380px);
  --fx-height: auto;
}

@media (prefers-reduced-motion: reduce) {
  .game-motion-layer__fx {
    --fx-width: clamp(160px, 40vw, 280px);
  }
}

.game-motion-layer--combo .game-motion-layer__glyph {
  --motion-size: clamp(150px, 46vw, 230px);
}

.game-motion-layer__label {
  font-size: clamp(22px, 6vw, 32px);
  line-height: 1.3;
  letter-spacing: 6px;
  overflow-wrap: anywhere;
}

.game-motion-layer__detail {
  max-width: 100%;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 2px;
  overflow-wrap: anywhere;
}

.game-motion-layer__skip {
  position: absolute;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  min-height: 36px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  padding: 5px 13px;
  background: rgba(255, 253, 248, 0.94);
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  pointer-events: auto;
}

.game-motion-layer__skip:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .game-motion-layer {
    background: rgba(250, 246, 238, 0.5);
  }
  .game-intro__veil {
    animation: none;
  }
}
</style>
