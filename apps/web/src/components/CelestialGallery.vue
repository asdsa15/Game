<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent } from '@wendao/content';
import { celestialArtKey } from '../plan-b-art';
import PlanBArt from './PlanBArt.vue';

const CONTENT = runtimeContent;
const sections = computed(() => {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  return [
    {
      id: 'tian',
      title: '天将十位',
      note: '甲乙丙丁戊己庚辛壬癸，各有道印气象。',
      rows: (Array.isArray(CONTENT.TIANJIANG) ? CONTENT.TIANJIANG : []).map((name, index) => ({
        id: `tian-${index}`,
        name: text(name),
        artKey: celestialArtKey('tian', index),
      })),
    },
    {
      id: 'di',
      title: '地煞十二位',
      note: '子丑寅卯辰巳午未申酉戌亥，周而复始。',
      rows: (Array.isArray(CONTENT.DIZHA) ? CONTENT.DIZHA : []).map((name, index) => ({
        id: `di-${index}`,
        name: text(name),
        artKey: celestialArtKey('di', index),
      })),
    },
  ];
});
</script>

<template>
  <section class="celestial-gallery" aria-label="天将地煞图鉴">
    <header>
      <h3>天将地煞</h3>
      <p>道印与星煞立绘，按内容表顺序陈列。</p>
    </header>
    <section v-for="group in sections" :key="group.id" class="cg-group" :aria-label="group.title">
      <div class="cg-heading">
        <h4>{{ group.title }}</h4>
        <span>{{ group.note }}</span>
      </div>
      <div class="cg-grid">
        <article v-for="row in group.rows" :key="row.id" class="cg-card">
          <PlanBArt :art-key="row.artKey" :label="row.name" shape="portrait" />
          <b>{{ row.name }}</b>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.celestial-gallery {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--edge-faint);
}
.celestial-gallery h3,
.celestial-gallery h4 {
  margin: 0;
  font-family: var(--font-title);
  color: var(--gold-dim);
}
.celestial-gallery header p,
.cg-heading span {
  margin: 3px 0 0;
  color: var(--ink-muted);
  font-size: 12px;
}
.cg-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}
.cg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 10px;
}
.cg-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  text-align: center;
}
.cg-card b {
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .cg-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
