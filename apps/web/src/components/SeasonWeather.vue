<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { SEASON_ICON, WEATHER_ICONS, type Batch9SvgName } from '../batch9-art';
import SvgOrnament from './SvgOrnament.vue';

const props = withDefaults(defineProps<{ season?: string; ambient?: boolean }>(), {
  season: '春',
  ambient: false,
});
const seasonIcon = computed<Batch9SvgName>(
  () => SEASON_ICON[props.season as keyof typeof SEASON_ICON] ?? SEASON_ICON.春,
);
const weatherLabels = ['晴', '雨', '雪', '风'] as const;

// 环境粒子：确定性布点（不随渲染抖动），共 24 粒 ≤30 上限；只动 transform/opacity。
const motes = computed(() =>
  Array.from({ length: 24 }, (_, index) => ({
    left: `${(index * 37 + 13) % 100}%`,
    top: `${(index * 61 + 7) % 100}%`,
    '--wd-mote-size': `${3 + (index % 3)}px`,
    '--wd-mote-duration': `${9 + (index % 7)}s`,
    '--wd-mote-delay': `-${(index * 331) % 9000}ms`,
    '--wd-mote-opacity': (0.14 + (index % 5) * 0.04).toFixed(2),
  })),
);
const paused = ref(false);
function onVisibility(): void {
  paused.value = document.hidden;
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility);
  onVisibility();
});
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisibility));
</script>

<template>
  <span
    v-if="ambient"
    class="wd-particles season-weather--ambient"
    :class="{ 'is-paused': paused }"
    aria-hidden="true"
  >
    <i v-for="(mote, index) in motes" :key="index" :style="mote"></i>
  </span>
  <span v-else class="season-weather" :aria-label="`${season}季，天象：晴雨雪风`">
    <SvgOrnament :name="seasonIcon" class="season-weather__season" />
    <span>{{ season }}季</span>
    <span class="season-weather__weather" aria-hidden="true">
      <span v-for="(name, index) in WEATHER_ICONS" :key="name" :title="weatherLabels[index]">
        <SvgOrnament :name="name" />
      </span>
    </span>
  </span>
</template>

<style scoped>
.season-weather {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink-muted);
  font-size: 12px;
  white-space: nowrap;
}
.season-weather__season {
  width: 20px;
  height: 20px;
}
.season-weather__weather {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: 4px;
  opacity: 0.72;
}
.season-weather__weather > span {
  display: inline-flex;
}
.season-weather__weather :deep(.svg-ornament) {
  width: 15px;
  height: 15px;
}
.season-weather--ambient {
  color: var(--gold);
}
</style>
