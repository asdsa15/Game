<script setup lang="ts">
/** 人事页（原 PlayView 内联页签）。 */
import TabScene from './TabScene.vue';
import RelationsPanel from '../../components/RelationsPanel.vue';

defineProps<{ banner?: string | null }>();
defineEmits<{ 'open-social': [] }>();
</script>

<template>
  <section class="tab-page relations-tab">
    <TabScene :banner="banner" fallback-key="sect" alt="宗门大殿" label="人事" />
    <div class="page-links">
      <button
        class="page-link"
        type="button"
        data-testid="link-social"
        @click="$emit('open-social')"
      >
        故人名册 · 牵绊与旧约 →
      </button>
    </div>
    <RelationsPanel />
  </section>
</template>
