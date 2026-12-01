<script setup lang="ts">
defineProps<{
  title: string;
  hint?: string;
}>();
</script>

<template>
  <section class="wd-section">
    <header class="wd-section-head">
      <div class="wd-section-heading">
        <h2>{{ title }}</h2>
        <span v-if="hint" class="wd-section-hint">{{ hint }}</span>
      </div>
      <div class="wd-section-head-right">
        <slot name="head-right" />
      </div>
    </header>
    <div class="wd-section-body">
      <slot />
    </div>
  </section>
</template>
