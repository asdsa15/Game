<script setup lang="ts">
/** 通用「缩略陈列 + 聚焦详卡」双栏架：左区高密度点选，右区固定展卷看详情与大图。 */
withDefaults(
  defineProps<{
    asideWidth?: string;
    maxHeight?: string;
  }>(),
  { asideWidth: '276px', maxHeight: '320px' },
);
</script>

<template>
  <div class="md-frame" :style="{ '--md-aside': asideWidth, '--md-max-h': maxHeight }">
    <div class="md-list">
      <slot name="list" />
    </div>
    <aside class="md-detail">
      <slot name="detail" />
    </aside>
  </div>
</template>

<style scoped>
.md-frame {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--md-aside);
  gap: 10px;
  align-items: start;
  min-width: 0;
}
.md-list {
  min-width: 0;
  max-height: var(--md-max-h);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.md-detail {
  position: relative;
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 12px 13px;
  border: 1px solid color-mix(in srgb, var(--gold) 36%, var(--edge));
  border-top: 2.5px solid var(--jade-deep, var(--jade));
  border-radius: var(--radius-soft);
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--paper2) 72%, var(--panel-surface)),
    var(--panel-surface)
  );
  box-shadow: var(--shadow-1);
}
@media (max-width: 760px) {
  .md-frame {
    grid-template-columns: minmax(0, 1fr);
  }
  .md-list {
    max-height: 220px;
  }
}
</style>
