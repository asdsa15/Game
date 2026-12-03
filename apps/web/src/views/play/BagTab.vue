<script setup lang="ts">
/** 行囊页（原 PlayView 内联页签）。 */
import PageHeader from '../../components/ui/PageHeader.vue';
import BagPanel from '../../components/modals/BagPanel.vue';
</script>

<template>
  <section class="tab-page bag-tab" data-testid="bag-tab">
    <PageHeader title="行囊" note="丹药、材料与符箓，随行随用。" banner="ui_banner_xingnang" />
    <BagPanel />
  </section>
</template>
