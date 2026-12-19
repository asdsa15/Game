<script setup lang="ts">
/**
 * 福地四方（美术接线批，2026-12-10）。
 *
 * cave 域没有方位字段，所以这里只做「四望」视觉，不参与任何规则判定：
 * 四向取自 CAVE_CARDINAL 的固定枚举，经 `caveCardinalSceneKey()` 取已入库的横幅图。
 * 需要一个方位字段才能做的「按方位展示开辟进度」不在本组件范围。
 */
import SceneImage from '../../components/SceneImage.vue';
import { caveCardinalSceneKey, type SceneAssetKey } from '../../scene-assets';

const DIRECTIONS = ['east', 'south', 'west', 'north'] as const;
type Direction = (typeof DIRECTIONS)[number];

const LABELS: Record<Direction, string> = {
  east: '东',
  south: '南',
  west: '西',
  north: '北',
};

const artKey = (dir: Direction): SceneAssetKey => caveCardinalSceneKey(dir) ?? 'front_cave_center';
</script>

<template>
  <section class="cave-directions" aria-label="福地四方">
    <div class="cave-directions__head">
      <h3>福地 · 四方与中枢</h3>
      <p>四望与中枢罗盘合为一域；只作方位展示，不参与规则判定。</p>
    </div>
    <div class="cave-directions__grid cave-directions__grid--five">
      <figure class="cave-directions__cell cave-directions__cell--center">
        <SceneImage asset-key="front_cave_compass" alt="洞天福地中枢罗盘" />
        <figcaption>中枢 · 罗盘</figcaption>
      </figure>
      <figure v-for="dir in DIRECTIONS" :key="dir" class="cave-directions__cell">
        <SceneImage :asset-key="artKey(dir)" :alt="`福地·${LABELS[dir]}`" />
        <figcaption>{{ LABELS[dir] }}</figcaption>
      </figure>
    </div>
  </section>
</template>

<style scoped>
.cave-directions {
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow-1);
}
.cave-directions__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 12px;
  margin-bottom: 8px;
}
/* 罗盘画布：文字一律落在图下纸面，不盖图（方案 §二「素笺装裱」红线）。 */
.cave-directions__compass {
  margin: 0 0 12px;
}
.cave-directions__compass figcaption {
  padding-top: 4px;
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 2px;
  text-align: center;
}
.cave-directions__head h3 {
  margin: 0;
  color: var(--gold-bright);
  font-family: var(--font-title);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 2px;
}
.cave-directions__head p {
  margin: 0;
  color: var(--ink-faint);
  font-size: 12px;
}
.cave-directions__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.cave-directions__grid--five {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.cave-directions__cell--center {
  border: 1px solid color-mix(in srgb, var(--gold) 50%, var(--edge-faint));
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--gold) 14%, transparent);
}
@media (max-width: 720px) {
  .cave-directions__grid,
  .cave-directions__grid--five {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.cave-directions__cell {
  position: relative;
  display: block;
  margin: 0;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border-radius: 8px;
  background: var(--paper2);
}
.cave-directions__cell :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.cave-directions__cell :deep(.scene-image.is-loaded img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 52%;
  opacity: 1;
}
.cave-directions__cell::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    transparent 55%,
    color-mix(in srgb, var(--ink) 55%, transparent)
  );
}
.cave-directions__cell figcaption {
  position: absolute;
  bottom: 6px;
  left: 8px;
  z-index: 1;
  padding: 1px 8px;
  border-left: 2px solid var(--gold-bright);
  color: #fff;
  background: color-mix(in srgb, var(--ink) 34%, transparent);
  font-family: var(--font-title);
  font-size: 13px;
  letter-spacing: 2px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);
}
</style>
