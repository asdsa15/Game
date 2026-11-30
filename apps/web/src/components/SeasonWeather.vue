<script setup lang="ts">
import { computed } from 'vue';
import { SEASON_ICON, WEATHER_ICONS, type Batch9SvgName } from '../batch9-art';
import SvgOrnament from './SvgOrnament.vue';

const props = withDefaults(defineProps<{ season?: string }>(), { season: '春' });
const seasonIcon = computed<Batch9SvgName>(
  () => SEASON_ICON[props.season as keyof typeof SEASON_ICON] ?? SEASON_ICON.春,
);
const weatherLabels = ['晴', '雨', '雪', '风'] as const;
</script>

<template>
  <span class="season-weather" :aria-label="`${season}季，天象：晴雨雪风`">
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
</style>
