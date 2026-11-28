<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { MOTION_DURATION, type MotionCue } from '../motion-model';
import LightMotion from './LightMotion.vue';

const props = defineProps<{ cue: MotionCue | null }>();
const emit = defineEmits<{ finished: [id: number] }>();

const visible = ref(false);
const reducedMotion = ref(
  typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
);
let timer: ReturnType<typeof setTimeout> | undefined;
let media: MediaQueryList | null = null;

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
  media?.removeEventListener('change', onMotionPreference);
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible && cue"
      class="game-motion-layer"
      :class="`game-motion-layer--${cue.variant}`"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <div :key="cue.id" class="game-motion-layer__cue">
        <LightMotion :variant="cue.variant" class="game-motion-layer__glyph" />
        <b class="game-motion-layer__label">{{ cue.label }}</b>
        <span v-if="cue.detail" class="game-motion-layer__detail">{{ cue.detail }}</span>
      </div>
      <button type="button" class="game-motion-layer__skip" @click="skip">跳过动效</button>
    </div>
  </Teleport>
</template>

<style scoped>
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
}
</style>
