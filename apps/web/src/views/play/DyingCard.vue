<script setup lang="ts">
/** 垂死卡（原 PlayView 内联）：最后一次选择，命令仍走 core。 */
import SceneImage from '../../components/SceneImage.vue';
import { useGame } from '../../stores/game';

defineProps<{ deathReason: string }>();

const game = useGame();
</script>

<template>
  <section class="panel dying-card">
    <div class="scene-backdrop" aria-hidden="true">
      <SceneImage asset-key="dying" alt="油尽灯枯" eager />
    </div>
    <div class="scene-content">
      <span class="eyebrow">油尽灯枯</span>
      <h2>最后一息</h2>
      <p>{{ deathReason || '道消身殒，此生已至尽头。' }}</p>
      <p class="note">你还有一次选择：强撑得返，或就此闭目。</p>
      <div class="prompt-actions">
        <button
          class="btn"
          @click="game.dispatch('world-action', { name: 'do_die', args: ['stand'] })"
        >
          最后一搏
        </button>
        <button
          class="btn ghost"
          @click="game.dispatch('world-action', { name: 'do_die', args: ['close'] })"
        >
          闭目
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dying-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  text-align: center;
  max-width: 620px;
  margin: 60px auto;
  padding: 48px 30px;
}
.dying-card h2 {
  font-size: 30px;
  letter-spacing: 8px;
  margin: 8px 0 18px;
}
.scene-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.44;
  pointer-events: none;
}
.scene-backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--panel-surface) 58%, transparent),
    color-mix(in srgb, var(--panel-surface) 84%, transparent)
  );
}
.scene-backdrop :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.scene-backdrop :deep(img) {
  object-position: center;
}
.scene-content {
  position: relative;
  z-index: 2;
}
.prompt-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 22px;
  justify-content: center;
}
</style>
