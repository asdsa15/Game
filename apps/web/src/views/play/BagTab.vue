<script setup lang="ts">
/** 行囊页：复用 BagPanel，显式开启桌面左画右卷双舱。 */
import BagPanel from '../../components/modals/BagPanel.vue';
</script>

<template>
  <section class="tab-page bag-tab" data-testid="bag-tab">
    <BagPanel split />
  </section>
</template>
