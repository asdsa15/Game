<script setup lang="ts">
/** 人事页（恩怨与名册 + 师徒道统双舱）：左舱恩怨关系与名册，右舱师徒、道统与再遇。 */
import RelationsPanel from '../../components/RelationsPanel.vue';
import LedgerGraph from '../../components/LedgerGraph.vue';

defineProps<{ banner?: string | null }>();
defineEmits<{ 'open-social': [] }>();
</script>

<template>
  <section class="tab-page relations-tab">
    <div class="play-split rel-split">
      <aside class="play-split-stage rel-stage" aria-label="人事总览">
        <div class="rel-stage-top">
          <span class="play-frosted rel-pill">恩怨关系与名册</span>
          <button
            class="btn ghost sm rel-social-btn"
            type="button"
            data-testid="link-social"
            @click="$emit('open-social')"
          >
            故人名册 →
          </button>
        </div>
        <LedgerGraph @open-social="$emit('open-social')" />
      </aside>

      <div class="play-split-pane rel-pane">
        <RelationsPanel embedded @open-social="$emit('open-social')" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.relations-tab .rel-split {
  grid-template-columns: minmax(0, 44fr) minmax(0, 56fr);
  align-items: start;
}
.rel-stage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 240px;
  padding: 10px;
  background: var(--paper2);
}
.rel-stage-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.rel-pill {
  display: inline-block;
  padding: 2px 10px;
  font-size: 11px;
}
.rel-social-btn {
  min-height: 30px;
  border-radius: 999px;
}
.rel-stage :deep(.ledger-graph) {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.rel-stage :deep(.lg-head) {
  display: none;
}
.rel-stage :deep(.lg-list) {
  max-height: 160px;
  overflow-y: auto;
}
@media (max-width: 880px) {
  .relations-tab .rel-split {
    grid-template-columns: minmax(0, 1fr);
  }
  .rel-stage {
    position: static;
    max-height: none;
  }
}
</style>
