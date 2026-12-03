<script setup lang="ts">
/**
 * 战斗 FX 帧序列（契约 §3.4）：ui-art 注册表的 fx_* 九帧按序播放一遍后自熄。
 * reduced-motion 只显示峰值静态帧；缺帧/加载失败直接不渲染，不白屏不阻塞。
 * 父组件用 :key 变更触发重放，class 控制落位与尺寸。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { UI_FX_SHEETS, loadUiFxFrames, type UiFxEvent } from '../ui-art';

const props = defineProps<{ event: UiFxEvent }>();
const emit = defineEmits<{ done: [] }>();

const FRAME_MS = 90;
const STATIC_MS = 620;

const visible = ref(false);
const src = ref<string | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;

function finish(): void {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  visible.value = false;
  src.value = null;
  if (!disposed) emit('done');
}

onMounted(async () => {
  const sheet = UI_FX_SHEETS[props.event];
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = await loadUiFxFrames(props.event);
  if (disposed) return;
  if (!frames.length) {
    finish();
    return;
  }
  visible.value = true;
  if (reduced) {
    src.value = frames[Math.min(sheet.peakFrame, frames.length) - 1];
    timer = setTimeout(finish, STATIC_MS);
    return;
  }
  let index = 0;
  const step = (): void => {
    src.value = frames[index];
    index += 1;
    if (index >= frames.length) {
      finish();
      return;
    }
    timer = setTimeout(step, FRAME_MS);
  };
  step();
});

onBeforeUnmount(() => {
  disposed = true;
  finish();
});
</script>

<template>
  <span v-if="visible && src" class="wd-fx-sprite" aria-hidden="true">
    <img :src="src" alt="" draggable="false" />
  </span>
</template>

<style scoped>
.wd-fx-sprite {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.wd-fx-sprite img {
  width: var(--fx-width, 100%);
  height: var(--fx-height, 100%);
  object-fit: contain;
}
</style>
