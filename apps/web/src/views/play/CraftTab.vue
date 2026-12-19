<script setup lang="ts">
/** 炼艺 / 坊市页：合并顶行切换与术法入口，视觉主舞台下沉至各自双舱左栏。 */
import GamePanels from '../../components/GamePanels.vue';

defineProps<{ banner?: string | null }>();
defineEmits<{ 'open-arts': [] }>();
</script>

<template>
  <section class="tab-page craft-tab">
    <GamePanels :only="['market', 'craft']">
      <template #toolbar>
        <button class="page-link" type="button" data-testid="link-arts" @click="$emit('open-arts')">
          术法神通 · 查看所学与装配 →
        </button>
      </template>
    </GamePanels>
  </section>
</template>
