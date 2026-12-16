<script setup lang="ts">
defineProps<{ limit: number; equipped: string[] }>();
const requirements: Record<number, string> = {
  5: '首胜历练关卡',
  6: '完成洗髓、入外门或通关常境',
};
</script>

<template>
  <section class="loadout" aria-label="自由招式格" data-testid="skill-loadout">
    <div class="loadout-heading">
      <b
        >自由招式格 <span class="tnum">{{ equipped.length }} / {{ limit }}</span></b
      >
      <span class="muted">直取随普攻，道基功法可按 D 施展</span>
    </div>
    <ol class="loadout-slots">
      <li v-for="slot in Math.max(6, equipped.length)" :key="slot">
        <b>第 {{ slot }} 格</b>
        <span v-if="equipped[slot - 1]">{{ equipped[slot - 1] }}</span>
        <span v-else>{{ slot <= limit ? '空位' : requirements[slot] }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.loadout {
  display: grid;
  gap: 6px;
}
.loadout-heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 12px;
}
.loadout-slots {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 98px), 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.loadout-slots li {
  display: grid;
  align-content: start;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
  font-size: 12px;
  overflow-wrap: anywhere;
}
</style>
