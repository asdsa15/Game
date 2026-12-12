<script setup lang="ts">
/**
 * 神性·人间（Feat-3）：把高神性对人间经营的侵蚀系数显式摆到人物卡上。
 *
 * 只读 core 的纯函数 `shenxingMortalOf`，不复制任何公式；
 * 仙道之身不显示此卡，神道/双修才出现，避免给纯仙道玩家增加噪音。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { shenxingMortalOf, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const path = computed(() => String(legacy.value.cultivation ?? 'xian'));
const visible = computed(() => path.value !== 'xian');
const mortal = computed(() => shenxingMortalOf(legacy.value, CONTENT));
const pct = computed(() => Math.round(mortal.value.mul * 100));
const rows = computed(() => [
  { id: 'temper', label: '祭炼', value: mortal.value.temper },
  { id: 'train', label: '训练', value: mortal.value.train },
  { id: 'clan', label: '家族', value: mortal.value.clan },
  { id: 'sect', label: '宗门', value: mortal.value.sect },
]);
</script>

<template>
  <section
    v-if="visible"
    class="mortal-card"
    data-testid="shenxing-mortal"
    :aria-label="`神性人间修正 · ${mortal.name}`"
  >
    <header class="mortal-head">
      <div>
        <span class="eyebrow">神性·人间</span>
        <h3>{{ mortal.name }}（{{ mortal.tier + 1 }} 档）</h3>
      </div>
      <b class="mortal-pct">{{ pct }}%</b>
    </header>
    <dl class="mortal-grid">
      <div v-for="row in rows" :key="row.id">
        <dt>{{ row.label }}</dt>
        <dd :class="{ eroded: row.value < 0.999 }">{{ Math.round(row.value * 100) }}%</dd>
      </div>
    </dl>
    <p class="mortal-note">{{ mortal.note }}</p>
  </section>
</template>

<style scoped>
.mortal-card {
  display: grid;
  gap: 8px;
  margin-top: 12px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--gold) 35%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 5%, var(--panel-surface));
}
.mortal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.mortal-head h3 {
  margin: 2px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 2px;
}
.mortal-pct {
  color: var(--gold);
  font-family: var(--font-title);
  font-size: 24px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.mortal-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
}
.mortal-grid div {
  display: grid;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.mortal-grid dt {
  color: var(--muted);
  font-size: 11px;
}
.mortal-grid dd {
  margin: 0;
  color: var(--jade);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.mortal-grid dd.eroded {
  color: var(--cinnabar);
}
.mortal-note {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
@media (max-width: 640px) {
  .mortal-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
