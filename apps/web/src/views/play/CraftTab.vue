<script setup lang="ts">
/** 坊市页（原 PlayView 内联页签）。 */
import TabScene from './TabScene.vue';
import GamePanels from '../../components/GamePanels.vue';

defineProps<{ banner?: string | null }>();
defineEmits<{ 'open-arts': [] }>();
</script>

<template>
  <section class="tab-page craft-tab">
    <TabScene :banner="banner" fallback-key="market" alt="修真坊市" label="坊市" />
    <div class="page-links">
      <button class="page-link" type="button" data-testid="link-arts" @click="$emit('open-arts')">
        术法神通 · 查看所学与装配 →
      </button>
    </div>
    <GamePanels :only="['market', 'craft']" />
  </section>
</template>
